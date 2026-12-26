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
        if (positions.length === 0) continue;

        const receivedAt = new Date();
        // Batch communication heartbeat update across all polled devices (avoids N+1 writes).
        const seenDeviceIds = Array.from(new Set(positions.map((p) => p.deviceId)));
        await this.prisma.gpsDevice.updateMany({
          where: { id: { in: seenDeviceIds }, tenantId: tenant.id },
          data: { lastCommunicationAt: receivedAt, isOnline: true },
        });

        const vehicleIds = Array.from(
          new Set(positions.map((p) => p.vehicleId).filter((v): v is string => Boolean(v))),
        );
        const vehicleRows = vehicleIds.length
          ? await this.prisma.vehicle.findMany({
              where: { id: { in: vehicleIds }, tenantId: tenant.id, deletedAt: null },
              select: { id: true, registrationNumber: true, lastPositionAt: true },
            })
          : [];
        const vehicleMap = new Map(vehicleRows.map((v) => [v.id, v]));

        const positionsToCreate: Array<{
          tenantId: string;
          gpsDeviceId: string;
          vehicleId: string;
          latitude: number;
          longitude: number;
          altitude: number;
          speedKmh: number;
          course: number;
          ignition: boolean;
          valid: boolean;
          fixTime: Date;
        }> = [];

        for (const pos of positions) {
          if (!pos.vehicleId) continue;
          const existingVehicle = vehicleMap.get(pos.vehicleId);
          if (!existingVehicle) continue;

          const fixDate = new Date(pos.fixTime);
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

          positionsToCreate.push({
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

        if (positionsToCreate.length > 0) {
          await this.prisma.position.createMany({ data: positionsToCreate });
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
