import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { VehicleStatus } from '@prisma/client';
import { AlertsService } from '../alerts/alerts.service.js';
import { PacketReliabilityGuard } from '../gateway/telemetry-reliability.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';
import { PositionsWsService } from './positions-ws.service.js';

@Injectable()
export class PositionPollerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PositionPollerService.name);
  private readonly reliability = new PacketReliabilityGuard();
  private timer: NodeJS.Timeout | null = null;
  private polling = false;
  private engineOfflineLogged = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly telemetryEngine: TelemetryEngineService,
    private readonly alertsService: AlertsService,
    private readonly wsService: PositionsWsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_POLLER === 'true') {
      return;
    }
    // Poll upstream telemetry engine every 5s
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

  private async pollOnce(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const health = await this.telemetryEngine.checkHealth();
      if (!health.online) {
        if (!this.engineOfflineLogged) {
          this.logger.log('Upstream telemetry engine offline — live poller idling quietly.');
          this.engineOfflineLogged = true;
        }
        return;
      }
      this.engineOfflineLogged = false;

      const tenants = await this.prisma.tenant.findMany({
        where: { isActive: true },
        select: { id: true },
      });

      for (const tenant of tenants) {
        const positions = await this.telemetryEngine.getLivePositions(tenant.id);
        for (const pos of positions) {
          const receivedAt = new Date();
          // Always record device communication heartbeat separately from GNSS validity.
          await this.prisma.gpsDevice.updateMany({
            where: { id: pos.deviceId, tenantId: tenant.id },
            data: { lastCommunicationAt: receivedAt, isOnline: true },
          });

          if (!pos.vehicleId) continue;

          const fixDate = new Date(pos.fixTime);
          const existingVehicle = await this.prisma.vehicle.findFirst({
            where: { id: pos.vehicleId, tenantId: tenant.id, deletedAt: null },
            select: { id: true, registrationNumber: true, lastPositionAt: true },
          });
          if (!existingVehicle) continue;

          const outcome = this.reliability.evaluate(
            {
              protocol: 'upstream-poller',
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
              attributes: { source: pos.source },
            },
            existingVehicle.lastPositionAt,
            receivedAt.getTime(),
          );

          if (!outcome.accepted) {
            if (outcome.reason !== 'DUPLICATE') {
              this.logger.warn(
                `Poller dropped invalid position for ${pos.imei}: ${outcome.reason}`,
              );
            }
            continue;
          }

          const status: VehicleStatus =
            pos.speedKmh > 3
              ? VehicleStatus.RUNNING
              : pos.ignition
                ? VehicleStatus.IDLE
                : VehicleStatus.STOPPED;

          // Store every validated historical position, but only advance live vehicle state
          // when fixTime is newer than or equal to the last recorded live timestamp.
          await this.prisma.position.create({
            data: {
              tenantId: tenant.id,
              gpsDeviceId: pos.deviceId,
              vehicleId: pos.vehicleId,
              latitude: pos.latitude,
              longitude: pos.longitude,
              altitude: pos.altitude,
              speedKmh: pos.speedKmh,
              course: pos.course,
              ignition: pos.ignition,
              valid: true,
              fixTime: fixDate,
            },
          });

          if (outcome.isOutOfOrder) {
            continue;
          }

          await this.prisma.vehicle.updateMany({
            where: { id: pos.vehicleId, tenantId: tenant.id },
            data: {
              lastLatitude: pos.latitude,
              lastLongitude: pos.longitude,
              lastSpeedKmh: pos.speedKmh,
              lastHeading: pos.course,
              lastPositionAt: fixDate,
              status,
            },
          });

          await this.alertsService.enqueuePositionEvaluation({
            tenantId: tenant.id,
            vehicleId: pos.vehicleId,
            speedKmh: pos.speedKmh,
            ignition: pos.ignition,
          });

          await this.wsService.publishUpdate({
            tenantId: tenant.id,
            vehicleId: pos.vehicleId,
            registrationNumber: existingVehicle.registrationNumber,
            latitude: pos.latitude,
            longitude: pos.longitude,
            speedKmh: pos.speedKmh,
            heading: pos.course,
            status,
            timestamp: receivedAt.toISOString(),
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `Position poller cycle error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.polling = false;
    }
  }
}
