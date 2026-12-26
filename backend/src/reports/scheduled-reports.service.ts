import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { ReportsService } from './reports.service.js';

const DOWNLOADS_ROOT = resolve(import.meta.dirname, '../../downloads');

function computeNextRunLabel(cron: string): string {
  const parts = cron.trim().split(/\s+/);
  if (parts.length < 5) return 'Custom cron';
  const [min, hour, dom, , dow] = parts;
  const hh = hour.padStart(2, '0');
  const mm = min.padStart(2, '0');
  if (dom !== '*') return `Monthly day ${dom} at ${hh}:${mm} UTC`;
  if (dow !== '*') return `Weekly (${dow}) at ${hh}:${mm} UTC`;
  return `Daily at ${hh}:${mm} UTC`;
}

function buildBrandedHtml(title: string, periodLabel: string, rowCount: number, attachmentName: string, previewRows: string[]): string {
  return `
  <div style="font-family:Inter,Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="background:#0B1E3B;color:#ffffff;padding:20px 24px">
      <div style="font-size:18px;font-weight:700">FleetPulse</div>
      <div style="font-size:12px;color:#93c5fd">Scheduled Enterprise Telematics Report</div>
    </div>
    <div style="padding:20px 24px;background:#ffffff;color:#0f172a;font-size:13px">
      <h2 style="margin:0 0 8px;font-size:16px">${title}</h2>
      <p style="margin:0 0 12px;color:#475569">Period: ${periodLabel} · Total Rows: <strong>${rowCount}</strong></p>
      <p style="margin:0 0 8px;font-weight:600">Preview:</p>
      <pre style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px;font-size:11px;overflow:auto">${previewRows.join('\n') || 'No rows'}</pre>
      <p style="margin:12px 0 0;color:#475569">Attachment: <strong>${attachmentName}</strong></p>
    </div>
  </div>`.trim();
}

@Injectable()
export class ScheduledReportsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScheduledReportsService.name);
  private queue: Queue<{ tenantId: string; scheduleId: string }> | null = null;
  private worker: Worker<{ tenantId: string; scheduleId: string }> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly reports: ReportsService,
    private readonly notifications: NotificationsService,
  ) {
    if (!existsSync(DOWNLOADS_ROOT)) {
      mkdirSync(DOWNLOADS_ROOT, { recursive: true });
    }
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || !this.redis.isAvailable()) return;
    try {
      const connection = this.redis.getConnectionOptions();
      this.queue = new Queue('fleetpulse-scheduled-reports', { connection });
      this.worker = new Worker(
        'fleetpulse-scheduled-reports',
        async (job) => {
          await this.executeSchedule(job.data.tenantId, job.data.scheduleId);
        },
        { connection, concurrency: 2 },
      );
      this.worker.on('error', (err) =>
        this.logger.warn(`Scheduled report worker error: ${err.message}`),
      );
    } catch (err) {
      this.logger.warn(
        `Scheduled report queue disabled: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
  }

  async listWithNextRun(tenantId: string) {
    const list = await this.prisma.scheduledReport.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return list.map((s) => ({
      ...s,
      nextRunLabel: computeNextRunLabel(s.cron),
    }));
  }

  async enqueueRepeatable(tenantId: string, scheduleId: string, cron: string) {
    if (!this.queue) return;
    try {
      await this.queue.upsertJobScheduler(
        `sched_${scheduleId}`,
        { pattern: cron },
        { name: 'run-report', data: { tenantId, scheduleId } },
      );
    } catch (err) {
      this.logger.warn(`Could not register repeatable cron ${cron}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async executeSchedule(tenantId: string, scheduleId: string) {
    const schedule = await this.prisma.scheduledReport.findFirst({
      where: { id: scheduleId, tenantId, deletedAt: null },
    });
    if (!schedule) {
      throw new NotFoundException('Scheduled report not found.');
    }

    const fmt =
      schedule.format === 'pdf' || schedule.format === 'xlsx'
        ? schedule.format
        : 'csv';
    const [report, exported] = await Promise.all([
      this.reports.generateReport(tenantId, schedule.category, schedule.reportType, {}),
      this.reports.exportReport(tenantId, schedule.category, schedule.reportType, fmt, {}),
    ]);

    const stamp = Date.now();
    const attachmentName = `scheduled-${schedule.reportType}-${stamp}.${fmt}`;
    const fullPath = join(DOWNLOADS_ROOT, attachmentName);
    writeFileSync(fullPath, exported.buffer);

    const previewLines = report.rows
      .slice(0, 5)
      .map((r) => report.columns.slice(0, 4).map((c) => String(r[c.key] ?? '')).join(' | '));
    const html = buildBrandedHtml(
      report.title,
      'Last 7 Days',
      report.rows.length,
      attachmentName,
      previewLines,
    );

    const recipients = schedule.recipients.length > 0 ? schedule.recipients : ['ops@fleetpulse.com.au'];
    const deliveries = [];
    for (const emailTo of recipients) {
      const res = await this.notifications.sendMultiChannel(tenantId, {
        channels: ['EMAIL'],
        emailTo,
        subject: `[FleetPulse Report] ${schedule.name}`,
        message: html,
        template: 'SCHEDULED_REPORT',
      });
      deliveries.push(...res);
    }

    const updated = await this.prisma.scheduledReport.update({
      where: { id: schedule.id },
      data: { lastRunAt: new Date() },
    });

    return {
      scheduleId: updated.id,
      name: updated.name,
      attachmentName,
      attachmentPath: `downloads/${attachmentName}`,
      attachmentBytes: exported.buffer.length,
      rowCount: report.rows.length,
      recipients,
      deliveries,
      lastRunAt: updated.lastRunAt,
    };
  }

  async deleteSchedule(tenantId: string, id: string) {
    const res = await this.prisma.scheduledReport.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
    if (res.count === 0) throw new NotFoundException('Scheduled report not found.');
    return { deleted: true, id };
  }
}
