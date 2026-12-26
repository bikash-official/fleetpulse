import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

export interface PositionAlertJob {
  tenantId: string;
  vehicleId: string;
  speedKmh: number;
  ignition: boolean;
  voltage?: number;
  /** Optional deterministic BullMQ jobId for idempotent outbox retries. */
  jobId?: string;
}

@Injectable()
export class AlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AlertsService.name);
  private queue: Queue<PositionAlertJob> | null = null;
  private worker: Worker<PositionAlertJob> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || !this.redis.isAvailable()) {
      return;
    }
    try {
      const connection = this.redis.getConnectionOptions();
      this.queue = new Queue<PositionAlertJob>('fleetpulse-alerts', { connection });
      this.worker = new Worker<PositionAlertJob>(
        'fleetpulse-alerts',
        async (job) => {
          await this.evaluatePosition(job.data);
        },
        { connection, concurrency: 4 },
      );
      this.worker.on('error', (err) => this.logger.warn(`Alert worker error: ${err.message}`));
    } catch (err) {
      this.logger.warn(
        `BullMQ alerts queue disabled: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
  }

  async enqueuePositionEvaluation(job: PositionAlertJob): Promise<void> {
    if (this.queue) {
      if (job.jobId && typeof this.queue.getJob === 'function') {
        const existing = await this.queue.getJob(job.jobId);
        if (existing) {
          const state = await existing.getState();
          // Retained failed/completed BullMQ jobs ignore duplicate custom jobId adds;
          // remove a terminal job before re-enqueueing so explicit replays execute.
          if (state === 'failed' || state === 'completed') {
            await existing.remove();
          } else {
            return; // Job is already queued or active
          }
        }
      }
      await this.queue.add('evaluate', job, {
        ...(job.jobId ? { jobId: job.jobId } : {}),
        removeOnComplete: 50,
        removeOnFail: 20,
      });
    } else {
      await this.evaluatePosition(job);
    }
  }

  async evaluatePosition(data: PositionAlertJob): Promise<number> {
    const rules = await this.prisma.alertRule.findMany({
      where: { tenantId: data.tenantId, isEnabled: true, deletedAt: null },
    });
    let created = 0;
    for (const rule of rules) {
      let triggered = false;
      let msg = '';
      if (rule.ruleType === 'OVERSPEED' && rule.thresholdValue != null && data.speedKmh > rule.thresholdValue) {
        triggered = true;
        msg = `Speed ${data.speedKmh.toFixed(0)} km/h exceeded limit ${rule.thresholdValue} km/h.`;
      } else if (
        rule.ruleType === 'BATTERY_LOW' &&
        rule.thresholdValue != null &&
        data.voltage != null &&
        data.voltage > 0 &&
        data.voltage < rule.thresholdValue
      ) {
        triggered = true;
        msg = `Battery voltage ${data.voltage.toFixed(1)}V dropped below ${rule.thresholdValue}V.`;
      } else if (rule.ruleType === 'TOW' && !data.ignition && data.speedKmh > (rule.thresholdValue ?? 5)) {
        triggered = true;
        msg = `Vehicle moving at ${data.speedKmh.toFixed(0)} km/h while ignition is OFF.`;
      }

      if (triggered) {
        // 5-minute cooldown deduplication per (tenant, vehicle, rule) to prevent poll floods.
        const cooldownSince = new Date(Date.now() - 5 * 60_000);
        const recent = await this.prisma.alert.findFirst({
          where: {
            tenantId: data.tenantId,
            vehicleId: data.vehicleId,
            ruleId: rule.id,
            occurredAt: { gte: cooldownSince },
            deletedAt: null,
          },
          select: { id: true },
        });
        if (recent) continue;

        const code = `ALT-RT-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex')}`;
        const priority = rule.ruleType === 'OVERSPEED' || rule.ruleType === 'TOW' ? 'HIGH' : 'MEDIUM';
        const alert = await this.prisma.alert.create({
          data: {
            tenantId: data.tenantId,
            code,
            vehicleId: data.vehicleId,
            ruleId: rule.id,
            type: rule.ruleType,
            severity: priority === 'HIGH' ? 'CRITICAL' : 'WARNING',
            priority,
            message: msg,
          },
        });
        const channels = (Array.isArray(rule.channels) ? (rule.channels as string[]) : ['EMAIL']).filter(
          (c): c is 'EMAIL' | 'SMS' | 'PUSH' => c === 'EMAIL' || c === 'SMS' || c === 'PUSH',
        );
        if (channels.length > 0) {
          try {
            const results = await this.notifications.sendMultiChannel(data.tenantId, {
              channels,
              subject: `FleetPulse ${priority} Alert: ${rule.ruleType}`,
              message: msg,
              template: rule.ruleType,
            });
            await this.prisma.alertDelivery.createMany({
              data: results.map((r) => ({
                tenantId: data.tenantId,
                alertId: alert.id,
                channel: r.channel,
                status: r.status,
                recipient: r.recipient,
                errorMessage: r.mode === 'mock' ? `Delivered via local mock adapter (${r.provider})` : null,
              })),
            });
          } catch (err) {
            const errMsg = err instanceof Error ? err.message : String(err);
            await this.prisma.alertDelivery.createMany({
              data: channels.map((ch) => ({
                tenantId: data.tenantId,
                alertId: alert.id,
                channel: ch,
                status: 'FAILED',
                recipient: 'unresolved',
                errorMessage: errMsg,
              })),
            });
          }
        }
        created += 1;
      }
    }
    return created;
  }

  async listAlerts(tenantId: string, priority?: string, ack?: string) {
    return this.prisma.alert.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(priority ? { priority: priority.toUpperCase() } : {}),
        ...(ack === 'true'
          ? { isAcknowledged: true }
          : ack === 'false'
            ? { isAcknowledged: false }
            : {}),
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true, branchName: true } },
        rule: { select: { name: true, code: true } },
        deliveries: { select: { channel: true, status: true, at: true }, take: 3 },
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
  }

  async getCounts(tenantId: string) {
    const groups = await this.prisma.alert.groupBy({
      by: ['priority'],
      where: { tenantId, deletedAt: null, isAcknowledged: false },
      _count: { _all: true },
    });
    const counts = { HIGH: 0, MEDIUM: 0, LOW: 0 };
    for (const g of groups) {
      if (g.priority === 'HIGH') counts.HIGH = g._count._all;
      else if (g.priority === 'MEDIUM') counts.MEDIUM = g._count._all;
      else counts.LOW = g._count._all;
    }
    return {
      tenantId,
      high: counts.HIGH,
      medium: counts.MEDIUM,
      low: counts.LOW,
      unacknowledgedTotal: counts.HIGH + counts.MEDIUM + counts.LOW,
    };
  }

  async acknowledgeAlert(tenantId: string, id: string, ackBy: string) {
    const existing = await this.prisma.alert.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Alert not found.');
    return this.prisma.alert.update({
      where: { id: existing.id },
      data: {
        isAcknowledged: true,
        ackAt: new Date(),
        ackBy: ackBy || 'operator@fleetpulse.com.au',
      },
    });
  }

  async listRules(tenantId: string) {
    return this.prisma.alertRule.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { code: 'asc' },
    });
  }

  async createRule(
    tenantId: string,
    dto: {
      name: string;
      ruleType: string;
      thresholdValue?: number;
      thresholdUnit?: string;
      channels?: string[];
    },
  ) {
    if (!dto.name?.trim() || !dto.ruleType?.trim()) {
      throw new BadRequestException('Rule name and ruleType are required.');
    }
    const code = `RULE-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const channels = dto.channels ?? ['EMAIL'];
    return this.prisma.alertRule.create({
      data: {
        tenantId,
        code,
        name: dto.name.trim(),
        ruleType: dto.ruleType.toUpperCase(),
        thresholdValue: dto.thresholdValue ?? null,
        thresholdUnit: dto.thresholdUnit ?? null,
        channels,
        notifyEmail: channels.includes('EMAIL'),
        notifySms: channels.includes('SMS'),
        isEnabled: true,
      },
    });
  }

  async updateRule(
    tenantId: string,
    id: string,
    dto: {
      name?: string;
      thresholdValue?: number;
      channels?: string[];
      isEnabled?: boolean;
    },
  ) {
    const existing = await this.prisma.alertRule.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Alert rule not found.');
    return this.prisma.alertRule.update({
      where: { id: existing.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.thresholdValue !== undefined ? { thresholdValue: dto.thresholdValue } : {}),
        ...(dto.channels !== undefined
          ? {
              channels: dto.channels,
              notifyEmail: dto.channels.includes('EMAIL'),
              notifySms: dto.channels.includes('SMS'),
            }
          : {}),
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
      },
    });
  }

  async deleteRule(tenantId: string, id: string) {
    await this.prisma.alertRule.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isEnabled: false },
    });
    return { deleted: true, id };
  }
}
