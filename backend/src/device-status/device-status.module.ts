import {
  Controller,
  Get,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  Query,
} from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PositionsWsService } from '../realtime/positions-ws.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RedisService } from '../redis/redis.service.js';

export type HeartbeatStatus = 'ONLINE' | 'STALE' | 'OFFLINE' | 'NEVER_CONNECTED';

export function computeHeartbeatState(params: {
  lastHeartbeatAt: Date | null;
  expectedIntervalSec: number;
  nowMs?: number;
}): { status: HeartbeatStatus; missedHeartbeats: number; ageSec: number | null } {
  const nowMs = params.nowMs ?? Date.now();
  const interval = Math.max(10, params.expectedIntervalSec);
  if (!params.lastHeartbeatAt) {
    return { status: 'NEVER_CONNECTED', missedHeartbeats: 0, ageSec: null };
  }
  const ageSec = Math.max(0, Math.round((nowMs - params.lastHeartbeatAt.getTime()) / 1000));
  const missedHeartbeats = Math.floor(ageSec / interval);
  if (ageSec <= interval) {
    return { status: 'ONLINE', missedHeartbeats: 0, ageSec };
  }
  if (missedHeartbeats <= 2 && ageSec <= 3600) {
    return { status: 'STALE', missedHeartbeats, ageSec };
  }
  return { status: 'OFFLINE', missedHeartbeats, ageSec };
}

@Injectable()
export class DeviceStatusService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeviceStatusService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly wsService: PositionsWsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_STATUS_JOB === 'true') {
      return;
    }
    this.timer = setInterval(() => {
      void this.refreshAllTenants();
    }, 60_000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async refreshAllTenants(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const tenants = await this.prisma.tenant.findMany({ where: { isActive: true }, select: { id: true } });
      for (const t of tenants) {
        await this.refreshTenant(t.id);
      }
    } catch (err) {
      this.logger.warn(`DeviceStatus refresh error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.running = false;
    }
  }

  async refreshTenant(tenantId: string): Promise<{ updated: number; transitions: number }> {
    const devices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: {
        heartbeat: true,
        vehicle: { select: { lastPositionAt: true, registrationNumber: true } },
      },
    });
    const nowMs = Date.now();
    let updated = 0;
    let transitions = 0;

    for (const d of devices) {
      const expected = d.heartbeat?.expectedIntervalSec ?? 180;
      const lastHb = d.lastCommunicationAt ?? d.heartbeat?.lastHeartbeatAt ?? null;
      const computed = computeHeartbeatState({ lastHeartbeatAt: lastHb, expectedIntervalSec: expected, nowMs });

      if (!d.heartbeat || d.heartbeat.status !== computed.status || d.heartbeat.missedHeartbeats !== computed.missedHeartbeats) {
        const previousStatus = d.heartbeat?.status ?? 'NEVER_CONNECTED';
        await this.prisma.deviceHeartbeat.upsert({
          where: { deviceId: d.id },
          update: {
            lastHeartbeatAt: lastHb,
            lastValidPositionAt: d.vehicle?.lastPositionAt ?? null,
            missedHeartbeats: computed.missedHeartbeats,
            tcpConnected: computed.status === 'ONLINE',
            status: computed.status,
          },
          create: {
            tenantId,
            deviceId: d.id,
            expectedIntervalSec: expected,
            lastHeartbeatAt: lastHb,
            lastValidPositionAt: d.vehicle?.lastPositionAt ?? null,
            missedHeartbeats: computed.missedHeartbeats,
            tcpConnected: computed.status === 'ONLINE',
            status: computed.status,
          },
        });
        updated += 1;

        if (d.heartbeat && previousStatus !== computed.status) {
          transitions += 1;
          await this.wsService.publishDeviceStatus({
            tenantId,
            deviceId: d.id,
            imei: d.imei,
            registrationNumber: d.vehicle?.registrationNumber ?? null,
            previousStatus,
            status: computed.status,
            missedHeartbeats: computed.missedHeartbeats,
            timestamp: new Date(nowMs).toISOString(),
          });
        }
      }
    }

    const summary = await this.buildSummaryFromDb(tenantId);
    if (this.redis.isAvailable()) {
      await this.redis.setJson(`fleetpulse:device-status:${tenantId}`, summary, 90);
    }
    return { updated, transitions };
  }

  private async buildSummaryFromDb(tenantId: string) {
    const groups = await this.prisma.deviceHeartbeat.groupBy({
      by: ['status'],
      where: { tenantId },
      _count: { _all: true },
    });
    const counts: Record<HeartbeatStatus, number> = {
      ONLINE: 0,
      STALE: 0,
      OFFLINE: 0,
      NEVER_CONNECTED: 0,
    };
    let total = 0;
    for (const g of groups) {
      if (g.status in counts) {
        counts[g.status as HeartbeatStatus] = g._count._all;
      }
      total += g._count._all;
    }
    return { tenantId, total, ...counts, cached: false, updatedAt: new Date().toISOString() };
  }

  async getSummary(tenantId: string) {
    if (this.redis.isAvailable()) {
      const cached = await this.redis.getJson<Record<string, unknown>>(`fleetpulse:device-status:${tenantId}`);
      if (cached) return { ...cached, cached: true };
    }
    const fresh = await this.buildSummaryFromDb(tenantId);
    if (this.redis.isAvailable()) {
      await this.redis.setJson(`fleetpulse:device-status:${tenantId}`, fresh, 90);
    }
    return fresh;
  }

  async listDevices(
    tenantId: string,
    query: { status?: string; search?: string; page?: string; pageSize?: string },
  ) {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(200, Math.max(10, Number(query.pageSize ?? 50)));
    const where = {
      tenantId,
      ...(query.status ? { status: query.status.toUpperCase() } : {}),
      ...(query.search
        ? {
            device: {
              OR: [
                { imei: { contains: query.search, mode: 'insensitive' as const } },
                { model: { contains: query.search, mode: 'insensitive' as const } },
              ],
            },
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.deviceHeartbeat.count({ where }),
      this.prisma.deviceHeartbeat.findMany({
        where,
        include: {
          device: {
            select: {
              id: true,
              imei: true,
              model: true,
              protocol: true,
              isFaulty: true,
              vehicle: { select: { registrationNumber: true, name: true, branchName: true } },
              simCards: { where: { deletedAt: null }, take: 1, select: { iccid: true, carrier: true, status: true } },
            },
          },
        },
        orderBy: [{ status: 'asc' }, { lastHeartbeatAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const nowMs = Date.now();
    return {
      page,
      pageSize,
      total,
      items: rows.map((r) => ({
        deviceId: r.deviceId,
        imei: r.device.imei,
        model: r.device.model ?? 'Unknown',
        protocol: r.device.protocol,
        registrationNumber: r.device.vehicle?.registrationNumber ?? 'UNASSIGNED',
        branchName: r.device.vehicle?.branchName ?? '—',
        status: r.status,
        expectedIntervalSec: r.expectedIntervalSec,
        lastHeartbeatAt: r.lastHeartbeatAt?.toISOString() ?? null,
        lastHeartbeatAgeSec: r.lastHeartbeatAt
          ? Math.max(0, Math.round((nowMs - r.lastHeartbeatAt.getTime()) / 1000))
          : null,
        lastValidPositionAt: r.lastValidPositionAt?.toISOString() ?? null,
        missedHeartbeats: r.missedHeartbeats,
        batteryPct: r.batteryPct,
        tcpConnected: r.tcpConnected,
        isFaulty: r.device.isFaulty,
        sim: r.device.simCards[0] ?? null,
      })),
    };
  }
}

@Controller('api/device-status')
export class DeviceStatusController {
  constructor(private readonly service: DeviceStatusService) {}

  @Get('summary')
  summary(@TenantId() tenantId: string) {
    return this.service.getSummary(tenantId);
  }

  @Get('devices')
  devices(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.listDevices(tenantId, { status, search, page, pageSize });
  }

  @Post('refresh')
  refresh(@TenantId() tenantId: string) {
    return this.service.refreshTenant(tenantId);
  }
}

@Module({
  imports: [RealtimeModule],
  controllers: [DeviceStatusController],
  providers: [DeviceStatusService],
  exports: [DeviceStatusService],
})
export class DeviceStatusModule {}
