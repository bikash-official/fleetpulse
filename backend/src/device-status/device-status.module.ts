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
import { randomUUID } from 'node:crypto';
import { maskImei } from '../common/imei.js';
import { maskIccid } from '../common/secret-box.js';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PositionsWsService } from '../realtime/positions-ws.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RedisService } from '../redis/redis.service.js';
import {
  evaluateCanonicalDeviceStatus,
  resolveConnectionLifecycleState,
  type CommunicationStatus,
  type DeviceProfile,
} from './canonical-device-status.js';

export type HeartbeatStatus = CommunicationStatus;

export function computeHeartbeatState(params: {
  lastHeartbeatAt: Date | null;
  expectedIntervalSec: number;
  deviceProfile?: DeviceProfile;
  nowMs?: number;
}) {
  const res = evaluateCanonicalDeviceStatus({
    lastHeartbeatAt: params.lastHeartbeatAt,
    lastValidPositionAt: null,
    expectedIntervalSec: params.expectedIntervalSec,
    deviceProfile: params.deviceProfile,
    nowMs: params.nowMs,
  });
  return {
    status: res.communication,
    missedHeartbeats: res.missedHeartbeats,
    ageSec: res.commAgeSec,
  };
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

  async refreshAllTenants(): Promise<{ skippedByLock?: boolean }> {
    if (this.running) return { skippedByLock: true };
    const lockKey = 'fleetpulse:lock:device-status-refresh';
    const lockToken = randomUUID();
    const locked = await this.redis.acquireLock(lockKey, lockToken, 55);
    if (!locked) {
      return { skippedByLock: true };
    }

    this.running = true;
    try {
      const tenants = await this.prisma.tenant.findMany({ where: { isActive: true }, select: { id: true } });
      for (const t of tenants) {
        await this.refreshTenant(t.id);
      }
      return {};
    } catch (err) {
      this.logger.warn(`DeviceStatus refresh error: ${err instanceof Error ? err.message : String(err)}`);
      return {};
    } finally {
      this.running = false;
      await this.redis.releaseLock(lockKey, lockToken);
    }
  }

  async refreshTenant(tenantId: string): Promise<{ updated: number; transitions: number }> {
    const devices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: {
        heartbeat: true,
        deviceModel: {
          select: {
            heartbeatIntervalSec: true,
            defaultReportingIntervalSec: true,
            offlineThresholdSec: true,
            gpsStaleThresholdSec: true,
          },
        },
        vehicle: { select: { lastPositionAt: true, registrationNumber: true } },
      },
    });
    const nowMs = Date.now();
    let updated = 0;
    let transitions = 0;

    for (const d of devices) {
      const profile = (d.heartbeat?.deviceProfile as DeviceProfile | undefined) ?? 'CONTINUOUS';
      const expected =
        d.deviceModel?.heartbeatIntervalSec ??
        d.heartbeat?.expectedIntervalSec ??
        (profile === 'SLEEPING_ASSET' ? 43_200 : 180);
      const reporting = d.deviceModel?.defaultReportingIntervalSec ?? d.heartbeat?.reportingIntervalSec ?? 60;
      const gpsStale = d.deviceModel?.gpsStaleThresholdSec ?? d.heartbeat?.gpsStaleThresholdSec ?? 300;
      const offlineThreshold = d.deviceModel?.offlineThresholdSec ?? null;
      const lastHb = d.lastCommunicationAt ?? d.heartbeat?.lastHeartbeatAt ?? null;
      const lastPos = d.vehicle?.lastPositionAt ?? d.heartbeat?.lastValidPositionAt ?? null;

      const canonical = evaluateCanonicalDeviceStatus({
        lastHeartbeatAt: lastHb,
        lastValidPositionAt: lastPos,
        expectedIntervalSec: expected,
        reportingIntervalSec: reporting,
        offlineThresholdSec: offlineThreshold,
        gpsStaleThresholdSec: gpsStale,
        deviceProfile: profile,
        batteryPct: d.heartbeat?.batteryPct ?? null,
        gsmSignal: d.heartbeat?.gsmSignal ?? null,
        nowMs,
      });

      const nextConnectionState = resolveConnectionLifecycleState({
        hasModelAndProtocol: Boolean(d.protocol && (d.modelId || d.model)),
        tcpConnected: Boolean(d.heartbeat?.tcpConnected && canonical.communication === 'ONLINE'),
        registeredAt: d.heartbeat?.registeredAt ?? null,
        authenticatedAt: d.heartbeat?.authenticatedAt ?? null,
        lastPacketAt: d.heartbeat?.lastPacketAt ?? lastHb,
        lastGpsFixAt: d.heartbeat?.lastGpsFixAt ?? lastPos,
        lastError: d.heartbeat?.lastError ?? null,
        communication: canonical.communication,
        gps: canonical.gps,
      });

      const changed =
        !d.heartbeat ||
        d.heartbeat.communicationStatus !== canonical.communication ||
        d.heartbeat.connectionState !== nextConnectionState ||
        d.heartbeat.gpsStatus !== canonical.gps ||
        d.heartbeat.powerStatus !== canonical.power ||
        d.heartbeat.cellularStatus !== canonical.cellular ||
        d.heartbeat.missedHeartbeats !== canonical.missedHeartbeats;

      if (changed) {
        const previousStatus = d.heartbeat?.communicationStatus ?? 'NEVER_CONNECTED';
        await this.prisma.deviceHeartbeat.upsert({
          where: { deviceId: d.id },
          update: {
            lastHeartbeatAt: lastHb,
            lastValidPositionAt: lastPos,
            expectedIntervalSec: expected,
            reportingIntervalSec: reporting,
            gpsStaleThresholdSec: gpsStale,
            missedHeartbeats: canonical.missedHeartbeats,
            tcpConnected: Boolean(d.heartbeat?.tcpConnected && canonical.communication === 'ONLINE'),
            status: canonical.communication,
            connectionState: nextConnectionState,
            communicationStatus: canonical.communication,
            gpsStatus: canonical.gps,
            powerStatus: canonical.power,
            cellularStatus: canonical.cellular,
          },
          create: {
            tenantId,
            deviceId: d.id,
            expectedIntervalSec: expected,
            reportingIntervalSec: reporting,
            gpsStaleThresholdSec: gpsStale,
            deviceProfile: profile,
            lastHeartbeatAt: lastHb,
            lastValidPositionAt: lastPos,
            missedHeartbeats: canonical.missedHeartbeats,
            tcpConnected: false,
            status: canonical.communication,
            connectionState: nextConnectionState,
            communicationStatus: canonical.communication,
            gpsStatus: canonical.gps,
            powerStatus: canonical.power,
            cellularStatus: canonical.cellular,
          },
        });
        if (canonical.communication === 'OFFLINE' && d.isOnline) {
          await this.prisma.gpsDevice.update({
            where: { id: d.id },
            data: { isOnline: false },
          });
        }
        updated += 1;

        if (d.heartbeat && previousStatus !== canonical.communication) {
          transitions += 1;
          await this.wsService.publishDeviceStatus({
            tenantId,
            deviceId: d.id,
            imei: maskImei(d.imei),
            registrationNumber: d.vehicle?.registrationNumber ?? null,
            previousStatus,
            status: canonical.communication,
            missedHeartbeats: canonical.missedHeartbeats,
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
      by: ['communicationStatus'],
      where: { tenantId },
      _count: { _all: true },
    });
    const counts: Record<CommunicationStatus, number> = {
      ONLINE: 0,
      STALE: 0,
      OFFLINE: 0,
      NEVER_CONNECTED: 0,
    };
    let total = 0;
    for (const g of groups) {
      if (g.communicationStatus in counts) {
        counts[g.communicationStatus as CommunicationStatus] = g._count._all;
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
      ...(query.status ? { communicationStatus: query.status.toUpperCase() } : {}),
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
              simCards: {
                where: { deletedAt: null },
                take: 1,
                select: { iccid: true, carrier: true, status: true, dataSource: true },
              },
            },
          },
        },
        orderBy: [{ communicationStatus: 'asc' }, { lastHeartbeatAt: 'desc' }],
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
        imei: maskImei(r.device.imei),
        imeiMasked: maskImei(r.device.imei),
        model: r.device.model ?? 'Unknown',
        protocol: r.device.protocol,
        registrationNumber: r.device.vehicle?.registrationNumber ?? 'UNASSIGNED',
        branchName: r.device.vehicle?.branchName ?? '—',
        status: r.communicationStatus,
        connectionState: r.connectionState,
        dimensions: {
          communication: r.communicationStatus,
          gps: r.gpsStatus,
          power: r.powerStatus,
          cellular: r.cellularStatus,
        },
        tcpConnected: r.tcpConnected,
        registeredAt: r.registeredAt?.toISOString() ?? null,
        authenticatedAt: r.authenticatedAt?.toISOString() ?? null,
        lastPacketAt: r.lastPacketAt?.toISOString() ?? null,
        lastGpsFixAt: r.lastGpsFixAt?.toISOString() ?? null,
        lastLatitude: r.lastLatitude,
        lastLongitude: r.lastLongitude,
        lastSpeedKmh: r.lastSpeedKmh,
        lastIgnition: r.lastIgnition,
        gsmSignal: r.gsmSignal,
        lastError: r.lastError,
        lastErrorAt: r.lastErrorAt?.toISOString() ?? null,
        deviceProfile: r.deviceProfile,
        expectedIntervalSec: r.expectedIntervalSec,
        reportingIntervalSec: r.reportingIntervalSec,
        lastHeartbeatAt: r.lastHeartbeatAt?.toISOString() ?? null,
        lastHeartbeatAgeSec: r.lastHeartbeatAt
          ? Math.max(0, Math.round((nowMs - r.lastHeartbeatAt.getTime()) / 1000))
          : null,
        lastValidPositionAt: r.lastValidPositionAt?.toISOString() ?? null,
        missedHeartbeats: r.missedHeartbeats,
        batteryPct: r.batteryPct,
        isFaulty: r.device.isFaulty,
        dataSource: r.dataSource,
        sim: r.device.simCards[0]
          ? {
              ...r.device.simCards[0],
              iccid: maskIccid(r.device.simCards[0].iccid),
            }
          : null,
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
