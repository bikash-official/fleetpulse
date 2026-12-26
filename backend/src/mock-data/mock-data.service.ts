import { Injectable, Logger } from '@nestjs/common';
import { VehicleStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';

interface SydneySeedVehicle {
  registrationNumber: string;
  name: string;
  imei: string;
  companyName: string;
  branchName: string;
  make: string;
  model: string;
  status: VehicleStatus;
  isImmobilized: boolean;
  isFaulty: boolean;
  alertsCount: number;
  latitude: number;
  longitude: number;
  speedKmh: number;
  heading: number;
  inactiveDaysAgo?: number;
}

const SYDNEY_MOCK_FLEET: SydneySeedVehicle[] = [
  {
    registrationNumber: 'NSW-FP101',
    name: 'Metro Express Van 01',
    imei: '864210051000101',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Sydney Metro Hub',
    make: 'Mercedes-Benz',
    model: 'Sprinter 314 CDI',
    status: VehicleStatus.RUNNING,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 3,
    latitude: -33.8688,
    longitude: 151.2093,
    speedKmh: 54,
    heading: 125,
  },
  {
    registrationNumber: 'NSW-FP102',
    name: 'Western Freight Rigid 02',
    imei: '864210051000102',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Western Sydney Depot',
    make: 'Isuzu',
    model: 'NQR 87-190',
    status: VehicleStatus.RUNNING,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 5,
    latitude: -33.815,
    longitude: 151.0011,
    speedKmh: 68,
    heading: 82,
  },
  {
    registrationNumber: 'NSW-FP103',
    name: 'Harbour Bridge Courier 03',
    imei: '864210051000103',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Sydney Metro Hub',
    make: 'Ford',
    model: 'Transit Custom',
    status: VehicleStatus.RUNNING,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 2,
    latitude: -33.8402,
    longitude: 151.207,
    speedKmh: 46,
    heading: 195,
  },
  {
    registrationNumber: 'NSW-FP104',
    name: 'Airport Cold Cargo 04',
    imei: '864210051000104',
    companyName: 'Harbour City Cold Chain',
    branchName: 'Airport Freight Terminal',
    make: 'Hino',
    model: '500 Series FC',
    status: VehicleStatus.RUNNING,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 4,
    latitude: -33.9399,
    longitude: 151.1753,
    speedKmh: 62,
    heading: 310,
  },
  {
    registrationNumber: 'NSW-FP105',
    name: 'Alexandria Dock Ute 05',
    imei: '864210051000105',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Sydney Metro Hub',
    make: 'Toyota',
    model: 'HiLux SR5',
    status: VehicleStatus.IDLE,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 1,
    latitude: -33.9086,
    longitude: 151.1965,
    speedKmh: 0,
    heading: 40,
  },
  {
    registrationNumber: 'NSW-FP106',
    name: 'North Shore Refrigerated 06',
    imei: '864210051000106',
    companyName: 'Harbour City Cold Chain',
    branchName: 'North Shore Operations',
    make: 'Fuso',
    model: 'Canter 515',
    status: VehicleStatus.IDLE,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 2,
    latitude: -33.7969,
    longitude: 151.1831,
    speedKmh: 0,
    heading: 220,
  },
  {
    registrationNumber: 'NSW-FP107',
    name: 'Eastern Suburbs Van 07',
    imei: '864210051000107',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Sydney Metro Hub',
    make: 'Volkswagen',
    model: 'Crafter 35',
    status: VehicleStatus.STOPPED,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 0,
    latitude: -33.8915,
    longitude: 151.2477,
    speedKmh: 0,
    heading: 90,
  },
  {
    registrationNumber: 'NSW-FP108',
    name: 'Ryde Heavy Prime Mover 08',
    imei: '864210051000108',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Western Sydney Depot',
    make: 'Volvo',
    model: 'FH16',
    status: VehicleStatus.STOPPED,
    isImmobilized: true,
    isFaulty: false,
    alertsCount: 6,
    latitude: -33.8148,
    longitude: 151.1017,
    speedKmh: 0,
    heading: 15,
  },
  {
    registrationNumber: 'NSW-FP109',
    name: 'Bankstown Reserve Truck 09',
    imei: '864210051000109',
    companyName: 'FleetPulse Logistics Pty Ltd',
    branchName: 'Western Sydney Depot',
    make: 'Isuzu',
    model: 'FRR 110-260',
    status: VehicleStatus.INACTIVE,
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 3,
    latitude: -33.9173,
    longitude: 151.0352,
    speedKmh: 0,
    heading: 270,
    inactiveDaysAgo: 18,
  },
  {
    registrationNumber: 'NSW-FP110',
    name: 'Port Botany Container Rig 10',
    imei: '864210051000110',
    companyName: 'Harbour City Cold Chain',
    branchName: 'Airport Freight Terminal',
    make: 'Scania',
    model: 'R500',
    status: VehicleStatus.INACTIVE,
    isImmobilized: true,
    isFaulty: true,
    alertsCount: 9,
    latitude: -33.9721,
    longitude: 151.2195,
    speedKmh: 0,
    heading: 180,
    inactiveDaysAgo: 96,
  },
];

@Injectable()
export class MockDataService {
  private readonly logger = new Logger(MockDataService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly telemetryEngine: TelemetryEngineService,
  ) {}

  /**
   * Seeds 10 simulated Sydney fleet vehicles into PostgreSQL (scoped strictly to tenantId)
   * and pushes corresponding devices and FleetPulse Location Protocol GPS packets into the local telemetry engine.
   */
  async seedSydneyFleet(tenantId: string) {
    await this.prisma.tenant.upsert({
      where: { id: tenantId },
      update: { isActive: true },
      create: {
        id: tenantId,
        name: 'FleetPulse Sydney Operations',
        slug: tenantId.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      },
    });

    const nowMs = Date.now();
    let engineDevicesSynced = 0;
    let osmAndPacketsSent = 0;
    const seededVehicles: Array<{
      id: string;
      registrationNumber: string;
      imei: string;
      status: VehicleStatus;
      latitude: number;
      longitude: number;
    }> = [];

    for (const item of SYDNEY_MOCK_FLEET) {
      const lastFixDate = item.inactiveDaysAgo
        ? new Date(nowMs - item.inactiveDaysAgo * 24 * 60 * 60 * 1000)
        : new Date(nowMs);

      const engineDevice = await this.telemetryEngine.ensureDevice(
        `${item.registrationNumber} - ${item.name}`,
        item.imei,
      );
      if (engineDevice) {
        engineDevicesSynced += 1;
      }

      const packetAccepted = await this.telemetryEngine.injectLocationPacket({
        uniqueId: item.imei,
        latitude: item.latitude,
        longitude: item.longitude,
        speedKmh: item.speedKmh,
        bearing: item.heading,
        timestampMs: lastFixDate.getTime(),
        ignition:
          item.status === VehicleStatus.RUNNING ||
          item.status === VehicleStatus.IDLE,
        batteryLevel: item.isFaulty ? 12 : 94,
      });
      if (packetAccepted) {
        osmAndPacketsSent += 1;
      }

      const vehicle = await this.prisma.vehicle.upsert({
        where: {
          tenantId_registrationNumber: {
            tenantId,
            registrationNumber: item.registrationNumber,
          },
        },
        update: {
          name: item.name,
          companyName: item.companyName,
          branchName: item.branchName,
          make: item.make,
          model: item.model,
          status: item.status,
          isImmobilized: item.isImmobilized,
          isFaulty: item.isFaulty,
          alertsCount: item.alertsCount,
          lastSpeedKmh: item.speedKmh,
          lastHeading: item.heading,
          lastLatitude: item.latitude,
          lastLongitude: item.longitude,
          lastPositionAt: lastFixDate,
        },
        create: {
          tenantId,
          registrationNumber: item.registrationNumber,
          name: item.name,
          companyName: item.companyName,
          branchName: item.branchName,
          make: item.make,
          model: item.model,
          status: item.status,
          isImmobilized: item.isImmobilized,
          isFaulty: item.isFaulty,
          alertsCount: item.alertsCount,
          lastSpeedKmh: item.speedKmh,
          lastHeading: item.heading,
          lastLatitude: item.latitude,
          lastLongitude: item.longitude,
          lastPositionAt: lastFixDate,
        },
      });

      const gpsDevice = await this.prisma.gpsDevice.upsert({
        where: {
          tenantId_imei: {
            tenantId,
            imei: item.imei,
          },
        },
        update: {
          vehicleId: vehicle.id,
          traccarDeviceId: engineDevice?.id ?? undefined,
          model: 'FP-OBD-4G',
          isOnline: item.status !== VehicleStatus.INACTIVE,
          isFaulty: item.isFaulty,
          lastCommunicationAt: lastFixDate,
        },
        create: {
          tenantId,
          vehicleId: vehicle.id,
          imei: item.imei,
          traccarDeviceId: engineDevice?.id ?? null,
          protocol: 'fp-http',
          model: 'FP-OBD-4G',
          isOnline: item.status !== VehicleStatus.INACTIVE,
          isFaulty: item.isFaulty,
          lastCommunicationAt: lastFixDate,
        },
      });

      // Add a short 4-point breadcrumb trail if this vehicle has no historical points yet
      const existingPoints = await this.prisma.position.count({
        where: { tenantId, vehicleId: vehicle.id },
      });

      if (existingPoints === 0) {
        const headingRad = (item.heading * Math.PI) / 180;
        const pointsToInsert = [3, 2, 1, 0].map((step) => {
          const offset =
            item.status === VehicleStatus.RUNNING ? step * 0.0025 : 0;
          return {
            tenantId,
            gpsDeviceId: gpsDevice.id,
            vehicleId: vehicle.id,
            latitude: Number(
              (item.latitude - Math.cos(headingRad) * offset).toFixed(6),
            ),
            longitude: Number(
              (item.longitude - Math.sin(headingRad) * offset).toFixed(6),
            ),
            altitude: 24,
            speedKmh: item.speedKmh,
            course: item.heading,
            ignition:
              item.status === VehicleStatus.RUNNING ||
              item.status === VehicleStatus.IDLE,
            valid: true,
            attributes: {
              batteryLevel: item.isFaulty ? 12 : 94,
              immobilized: item.isImmobilized,
            },
            fixTime: new Date(lastFixDate.getTime() - step * 5 * 60 * 1000),
          };
        });

        await this.prisma.position.createMany({ data: pointsToInsert });
      }

      seededVehicles.push({
        id: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        imei: gpsDevice.imei,
        status: vehicle.status,
        latitude: item.latitude,
        longitude: item.longitude,
      });
    }

    this.logger.log(
      `Seeded ${seededVehicles.length} Sydney vehicles for tenant ${tenantId} (engineDevices=${engineDevicesSynced}, osmAndPackets=${osmAndPacketsSent}).`,
    );

    return {
      tenantId,
      seededCount: seededVehicles.length,
      engineDevicesSynced,
      osmAndPacketsSent,
      vehicles: seededVehicles,
    };
  }

  /**
   * Advances RUNNING vehicles for tenantId slightly along their Sydney routes so live map
   * polling and telemetry engine ingestion can be observed without physical hardware.
   */
  async simulateMovementTick(tenantId: string) {
    const runningVehicles = await this.prisma.vehicle.findMany({
      where: {
        tenantId,
        status: VehicleStatus.RUNNING,
      },
      include: { gpsDevice: true },
    });

    const updated: Array<{
      id: string;
      registrationNumber: string;
      latitude: number;
      longitude: number;
      speedKmh: number;
      heading: number;
    }> = [];

    for (const vehicle of runningVehicles) {
      if (vehicle.lastLatitude == null || vehicle.lastLongitude == null) {
        continue;
      }

      const nextHeading = (vehicle.lastHeading + (Math.random() * 14 - 7) + 360) % 360;
      const headingRad = (nextHeading * Math.PI) / 180;
      const stepDeg = 0.0018;
      // Keep coordinates safely inside Greater Sydney metropolitan bounds
      const rawLat = vehicle.lastLatitude + Math.cos(headingRad) * stepDeg;
      const rawLon = vehicle.lastLongitude + Math.sin(headingRad) * stepDeg;
      const nextLat = Math.max(-34.08, Math.min(-33.72, Number(rawLat.toFixed(6))));
      const nextLon = Math.max(150.92, Math.min(151.28, Number(rawLon.toFixed(6))));
      const nextSpeed = Math.round(35 + Math.random() * 40);
      const fixTime = new Date();

      await this.prisma.vehicle.updateMany({
        where: { id: vehicle.id, tenantId },
        data: {
          lastLatitude: nextLat,
          lastLongitude: nextLon,
          lastSpeedKmh: nextSpeed,
          lastHeading: Number(nextHeading.toFixed(1)),
          lastPositionAt: fixTime,
        },
      });

      if (vehicle.gpsDevice) {
        await this.prisma.position.create({
          data: {
            tenantId,
            gpsDeviceId: vehicle.gpsDevice.id,
            vehicleId: vehicle.id,
            latitude: nextLat,
            longitude: nextLon,
            altitude: 25,
            speedKmh: nextSpeed,
            course: Number(nextHeading.toFixed(1)),
            ignition: true,
            valid: true,
            fixTime,
          },
        });

        await this.prisma.gpsDevice.updateMany({
          where: { id: vehicle.gpsDevice.id, tenantId },
          data: { lastCommunicationAt: fixTime, isOnline: true },
        });

        await this.telemetryEngine.injectLocationPacket({
          uniqueId: vehicle.gpsDevice.imei,
          latitude: nextLat,
          longitude: nextLon,
          speedKmh: nextSpeed,
          bearing: nextHeading,
          timestampMs: fixTime.getTime(),
          ignition: true,
        });
      }

      updated.push({
        id: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        latitude: nextLat,
        longitude: nextLon,
        speedKmh: nextSpeed,
        heading: Number(nextHeading.toFixed(1)),
      });
    }

    return {
      tenantId,
      movedCount: updated.length,
      timestamp: new Date().toISOString(),
      vehicles: updated,
    };
  }
}
