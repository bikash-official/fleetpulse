import {
  forwardRef,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { GatewayService } from '../gateway/gateway.module.js';
import type { GatewayService as GatewayServiceType } from '../gateway/gateway.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';

/**
 * Polls the upstream Traccar 6.18.1 bridge and routes every position through
 * GatewayService.persistNormalizedPacket() so native and bridged packets share
 * one canonical path (reliability guard, DB-level telemetry_outbox dedupeKey
 * `deviceId:ts:lat:lon`, geofence transitions, BullMQ alerts, and /ws/positions).
 */
@Injectable()
export class PositionPollerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PositionPollerService.name);
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private engineUnavailableReason: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly telemetryEngine: TelemetryEngineService,
    @Inject(forwardRef(() => GatewayService))
    private readonly gateway: Pick<GatewayServiceType, 'persistNormalizedPacket'>,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_POLLER === 'true') {
      return;
    }
    this.timer = setInterval(() => {
      void this.pollOnce();
    }, 5000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async pollOnce(): Promise<{ routed: number; dropped: number }> {
    if (this.polling) return { routed: 0, dropped: 0 };
    this.polling = true;
    let routed = 0;
    let dropped = 0;

    try {
      const health = await this.telemetryEngine.checkHealth();
      if (!health.online || !health.authReady) {
        if (this.engineUnavailableReason !== health.status) {
          this.logger.log(
            `Upstream telemetry bridge not ready (${health.status}) — live poller idling quietly.`,
          );
          this.engineUnavailableReason = health.status;
        }
        return { routed: 0, dropped: 0 };
      }
      this.engineUnavailableReason = null;

      const tenants = await this.prisma.tenant.findMany({
        where: { isActive: true },
        select: { id: true },
      });

      for (const tenant of tenants) {
        const positions = await this.telemetryEngine.getLivePositions(tenant.id);
        if (positions.length === 0) continue;

        const receivedAt = new Date();
        for (const pos of positions) {
          if (!pos.vehicleId) {
            dropped += 1;
            continue;
          }
          const fixDate = new Date(pos.fixTime);
          if (Number.isNaN(fixDate.getTime())) {
            dropped += 1;
            continue;
          }

          const outcome = await this.gateway.persistNormalizedPacket({
            protocol: 'traccar-bridge',
            protocolVersion: 'TRACCAR_6.18.1',
            deviceImei: pos.imei,
            packetType: 'POSITION',
            deviceTimestamp: fixDate,
            serverReceivedAt: receivedAt,
            latitude: pos.latitude,
            longitude: pos.longitude,
            altitudeM: pos.altitude,
            speedKmh: pos.speedKmh,
            heading: pos.course,
            ignition: pos.ignition,
            gpsValid: true,
            attributes: {
              source: 'TRACCAR_BRIDGE',
              upstreamSource: pos.source,
            },
            packetId: `${pos.deviceId}:${fixDate.getTime()}:${pos.latitude.toFixed(5)}:${pos.longitude.toFixed(5)}`,
          });

          if (outcome.accepted) routed += 1;
          else dropped += 1;
        }
      }
      return { routed, dropped };
    } catch (err) {
      this.logger.warn(
        `Position poller cycle error: ${err instanceof Error ? err.message : String(err)}`,
      );
      return { routed, dropped };
    } finally {
      this.polling = false;
    }
  }
}
