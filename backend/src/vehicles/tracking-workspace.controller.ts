import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { Public, Roles } from '../auth/jwt-auth.guard.js';
import { getJwtSecret } from '../auth/jwt-auth.middleware.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { parsePagination } from '../common/validation.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { analyzePlaybackPoints, haversineKm, type PlaybackPoint } from '../trips/trips.module.js';
import { ViewModeService } from './view-mode.service.js';
import { resolveAuditUserId } from './workspace-sub.controllers.js';

export const DEFAULT_RAIL_WIDGETS = [
  'summary',
  'actionStrip',
  'network',
  'security',
  'location',
  'objectInfo',
  'alert',
  'fuel',
  'deviceInfo',
  'todayActivity',
  'deviceParams',
  'fuelConsumption',
  'speed',
  'temperature',
  'nearBy',
  'documents',
  'driverActivity',
  'tpms',
  'ble',
] as const;

export const CUSTOMER_SIMPLE_RAIL_WIDGETS = new Set([
  'summary',
  'location',
  'fuel',
  'todayActivity',
  'alert',
]);

export const ALL_TOOLTIP_WIDGET_FIELDS = [
  'status',
  'driverInfo',
  'workHour',
  'odometer',
  'liveNavigation',
  'networkParam',
  'securityState',
  'locationAddress',
  'geofence',
  'objectInfo',
  'alert',
  'fuel',
  'gpsDeviceInfo',
  'todayActivity',
  'gpsDeviceParams',
  'fuelConsumption',
  'speed',
  'temperature',
  'nearby',
  'documents',
  'driver',
  'streetView',
  'odometerLevel',
  'passengerDetails',
  'reminder',
  'cng',
] as const;

export const MAX_TOOLTIP_WIDGETS = 12;

export const DEFAULT_TOOLTIP_WIDGETS = [
  'status',
  'speed',
  'driverInfo',
  'locationAddress',
  'geofence',
  'fuel',
];

export const DEFAULT_TREE_COLUMNS = {
  showCheckbox: true,
  showStatusDot: true,
  showTimestamp: true,
  showSpeed: true,
  showIconStrip: true,
  showAddress: true,
  showDriver: true,
  showActions: true,
};

function maskTail(val?: string | null): string | null {
  if (!val || val === 'UNASSIGNED') return null;
  const trimmed = val.trim();
  return trimmed.length > 6 ? `••••${trimmed.slice(-4)}` : '••••';
}

function readNum(attrs: Record<string, unknown>, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = attrs[k];
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function readStr(attrs: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = attrs[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function readBool(attrs: Record<string, unknown>, ...keys: string[]): boolean | null {
  for (const k of keys) {
    const v = attrs[k];
    if (typeof v === 'boolean') return v;
    if (v === 1 || v === '1' || v === 'true') return true;
    if (v === 0 || v === '0' || v === 'false') return false;
  }
  return null;
}

function signSharePayload(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getJwtSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyShareToken(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new UnauthorizedException('Invalid tracking share link.');
  }
  const [body, sig] = parts;
  const expected = createHmac('sha256', getJwtSecret()).update(body).digest();
  const actual = Buffer.from(sig, 'base64url');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new UnauthorizedException('Tracking share link signature is invalid.');
  }
  const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
  const exp = Number(parsed.exp ?? 0);
  if (!Number.isFinite(exp) || Date.now() > exp) {
    throw new UnauthorizedException('Tracking share link has expired.');
  }
  return parsed;
}

function buildStatusBar(metrics: Awaited<ReturnType<DashboardService['getFleetMetrics']>>) {
  const total = metrics.totalVehicles;
  const pct = (n: number) => (total > 0 ? Number(((n / total) * 100).toFixed(1)) : 0);
  return {
    tenantId: metrics.tenantId,
    updatedAt: metrics.updatedAt,
    availabilityPercentage: metrics.availabilityPercentage,
    total,
    cards: [
      { key: 'RUNNING', label: 'Running', count: metrics.running, pct: pct(metrics.running), color: '#22c55e' },
      { key: 'IDLE', label: 'Idle', count: metrics.idle, pct: pct(metrics.idle), color: '#f59e0b' },
      { key: 'STOPPED', label: 'Stopped', count: metrics.stopped, pct: pct(metrics.stopped), color: '#ef4444' },
      { key: 'INACTIVE', label: 'Inactive', count: metrics.inactive, pct: pct(metrics.inactive), color: '#64748b' },
      { key: 'NO_DATA', label: 'NoData', count: metrics.noData, pct: pct(metrics.noData), color: '#94a3b8' },
      { key: 'ALL', label: 'Total', count: total, pct: 100, color: '#0B1E3B' },
    ],
    immobilizedOn: metrics.immobilizedOn,
    faultyDevices: metrics.faultyDevices,
    alertsCount: metrics.alertsCount,
    inactiveBreakdown: metrics.inactiveBreakdown,
  };
}

@Controller('api/tracking')
export class TrackingWorkspaceController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboard: DashboardService,
    private readonly viewMode: ViewModeService,
  ) {}

  @Get('status-bar')
  async statusBar(@TenantId() tenantId: string) {
    const metrics = await this.dashboard.getFleetMetrics(tenantId);
    return buildStatusBar(metrics);
  }

  @Get('tree')
  async tree(
    @TenantId() tenantId: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    const all = await this.dashboard.getTrackingVehicles(tenantId, search);
    const filtered =
      status && status.toUpperCase() !== 'ALL'
        ? all.filter((v) => v.status === status.toUpperCase())
        : all;

    const cMap = new Map<
      string,
      Map<string, Map<string, typeof filtered>>
    >();
    for (const v of filtered) {
      let bMap = cMap.get(v.companyName);
      if (!bMap) {
        bMap = new Map();
        cMap.set(v.companyName, bMap);
      }
      let gMap = bMap.get(v.branchName);
      if (!gMap) {
        gMap = new Map();
        bMap.set(v.branchName, gMap);
      }
      const gName = v.vehicleGroup || 'General Fleet';
      const arr = gMap.get(gName) ?? [];
      arr.push(v);
      gMap.set(gName, arr);
    }

    const companies = Array.from(cMap.entries()).map(([companyName, bMap]) => {
      const branches = Array.from(bMap.entries()).map(([branchName, gMap]) => {
        const groups = Array.from(gMap.entries()).map(([groupName, vehicles]) => ({
          groupName,
          count: vehicles.length,
          vehicles: vehicles.map((v) => ({
            id: v.id,
            registrationNumber: v.registrationNumber,
            name: v.name,
            status: v.status,
            speedKmh: v.speedKmh,
            heading: v.heading,
            latitude: v.latitude,
            longitude: v.longitude,
            lastPositionAt: v.lastPositionAt,
            lastCommunicationAt: v.lastCommunicationAt,
            isOnline: v.isOnline,
            isImmobilized: v.isImmobilized,
            isFaulty: v.isFaulty,
            ignition: v.status === 'RUNNING' || v.status === 'IDLE' ? true : v.status === 'NO_DATA' ? null : false,
            doorOpen: null as boolean | null,
            voltageV: v.externalBatteryVoltage,
            engineState: v.status === 'RUNNING' ? 'ON' : v.status === 'IDLE' ? 'IDLE' : v.status === 'NO_DATA' ? null : 'OFF',
            address: `${v.branchName}, Sydney NSW`,
            assignedDriverName: v.assignedDriverName,
            imeiMasked: maskTail(v.imei),
            simMasked: v.simMasked,
          })),
        }));
        return {
          branchName,
          count: groups.reduce((s, g) => s + g.count, 0),
          groups,
        };
      });
      return {
        companyName,
        count: branches.reduce((s, b) => s + b.count, 0),
        branches,
      };
    });

    return {
      tenantId,
      total: filtered.length,
      companies,
    };
  }

  @Get('vehicles/:id/rail')
  async vehicleRail(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        gpsDevice: {
          include: {
            heartbeat: true,
            simCards: {
              where: { deletedAt: null },
              select: { id: true, iccid: true, phoneNumber: true, carrier: true, apn: true, status: true, dataUsedMb: true, dataLimitMb: true },
              take: 1,
            },
            errorLogs: { orderBy: { at: 'desc' }, take: 5 },
          },
        },
        drivers: { where: { deletedAt: null }, take: 3 },
        driverAssignments: { include: { driver: { select: { name: true, phone: true } } }, orderBy: { assignedAt: 'desc' }, take: 10 },
        sensorBindings: { include: { sensorCatalog: true } },
        fuelRecords: { where: { deletedAt: null, voidedAt: null }, orderBy: { at: 'desc' }, take: 25 },
        alerts: { where: { deletedAt: null }, orderBy: { occurredAt: 'desc' }, take: 20 },
        trips: { where: { deletedAt: null }, orderBy: { startAt: 'desc' }, take: 20 },
        positions: { orderBy: { fixTime: 'desc' }, take: 25 },
        commandLogs: { orderBy: { sentAt: 'desc' }, take: 20 },
        obdReadings: { orderBy: { at: 'desc' }, take: 5 },
        bmsReadings: { orderBy: { at: 'desc' }, take: 3 },
        temperatureReadings: { orderBy: { at: 'desc' }, take: 10 },
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const [documents, geofences, tyres, modeInfo] = await Promise.all([
      this.prisma.document.findMany({
        where: {
          tenantId,
          deletedAt: null,
          OR: [{ vehicleId: vehicle.id }, { ownerType: 'VEHICLE', ownerId: vehicle.id }],
        },
        orderBy: { expiryDate: 'asc' },
      }),
      this.prisma.geofence.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true, name: true, type: true, color: true, coordinates: true },
        take: 25,
      }),
      this.prisma.asset.findMany({
        where: { tenantId, type: 'TYRE', assignedToVehicleId: vehicle.id },
        select: { id: true, serialNumber: true, status: true, lastLocation: true },
      }),
      this.viewMode.getEffectiveMode(tenantId, user),
    ]);

    const latestPos = vehicle.positions[0] ?? null;
    const attrs = (latestPos?.attributes ?? {}) as Record<string, unknown>;
    const simCard = vehicle.gpsDevice?.simCards?.[0] ?? null;
    const latestObd = vehicle.obdReadings[0] ?? null;
    const latestBms = vehicle.bmsReadings[0] ?? null;
    const latestTrip = vehicle.trips[0] ?? null;
    const driver = vehicle.drivers[0] ?? null;

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayTrips = vehicle.trips.filter((t) => t.startAt.toISOString().slice(0, 10) === todayStr);
    const todayDistanceKm = Number(todayTrips.reduce((s, t) => s + t.distanceKm, 0).toFixed(1));
    const lastTs = vehicle.lastPositionAt?.getTime() ?? null;
    const staleMin = lastTs ? Math.round((Date.now() - lastTs) / 60_000) : null;
    const dataFreshness =
      latestPos?.dataSource === 'SIMULATED'
        ? 'SIMULATED'
        : vehicle.status === 'NO_DATA' || !lastTs
          ? 'NO_DATA'
          : (staleMin ?? 9999) <= 15
            ? 'LIVE'
            : 'LAST_KNOWN';

    // Fuel aggregations strictly from persisted FuelRecord rows + sensor bindings
    const hasFuelBinding =
      vehicle.sensorBindings.some((b) => b.sensorCatalog.category === 'FUEL_EMISSIONS' && b.active) ||
      vehicle.fuelRecords.length > 0;
    const refillL = vehicle.fuelRecords
      .filter((r) => r.type === 'REFILL')
      .reduce((s, r) => s + r.liters, 0);
    const drainL = vehicle.fuelRecords
      .filter((r) => r.type === 'DRAIN' || r.type === 'THEFT')
      .reduce((s, r) => s + r.liters, 0);
    const fuelLevelPct = readNum(attrs, 'fuelPct', 'fuelLevelPct');
    const fuelLevelL = readNum(attrs, 'fuelLiters', 'fuelLevel');

    // BLE tags (only from sensor bindings tagged BLE — never fabricated)
    const bleBindings = vehicle.sensorBindings
      .filter((b) => b.connectionType === 'BLE' && b.active)
      .map((b) => ({
        id: b.id,
        name: b.sensorCatalog.name,
        code: b.sensorCatalog.code,
        unit: b.unit ?? b.sensorCatalog.defaultUnit,
        status: 'CONFIGURED_NO_LIVE_READING',
      }));

    // Speed stats from real positions/trips
    const speedValues = vehicle.positions.map((p) => p.speedKmh).filter((s) => Number.isFinite(s) && s >= 0);
    const avgSpeed = speedValues.length > 0 ? Number((speedValues.reduce((a, b) => a + b, 0) / speedValues.length).toFixed(1)) : 0;
    const maxSpeed = speedValues.length > 0 ? Number(Math.max(...speedValues).toFixed(1)) : 0;

    // Simple bounding-box geofence containment check against persisted fences
    const lat = vehicle.lastLatitude;
    const lon = vehicle.lastLongitude;
    let activeGeofence: string | null = null;
    if (lat != null && lon != null) {
      for (const gf of geofences) {
        const coords = Array.isArray(gf.coordinates) ? (gf.coordinates as Array<[number, number]>) : [];
        if (coords.length < 3) continue;
        const lons = coords.map((c) => c[0]);
        const lats = coords.map((c) => c[1]);
        if (lon >= Math.min(...lons) && lon <= Math.max(...lons) && lat >= Math.min(...lats) && lat <= Math.max(...lats)) {
          activeGeofence = gf.name;
          break;
        }
      }
    }

    const totalConsumedL = vehicle.fuelRecords
      .filter((r) => r.type === 'CONSUMPTION' || r.type === 'REFILL')
      .reduce((s, r) => s + r.liters, 0);

    return {
      vehicleId: vehicle.id,
      tenantId,
      viewMode: modeInfo.mode,
      dataFreshness,
      lastPositionAt: vehicle.lastPositionAt?.toISOString() ?? null,
      staleMinutes: staleMin,
      summary: {
        id: vehicle.id,
        name: vehicle.name,
        plate: vehicle.registrationNumber,
        make: vehicle.make,
        model: vehicle.model,
        status: vehicle.status,
        speedKmh: vehicle.lastSpeedKmh,
        heading: vehicle.lastHeading,
        durationLabel: latestPos ? `${staleMin ?? 0}m since fix` : 'No telemetry',
        currentTripKm: latestTrip ? Number(latestTrip.distanceKm.toFixed(1)) : 0,
        odometerKm: Math.round(vehicle.odometerKm),
        driverName: driver?.name ?? null,
        driverPhone: driver?.phone ?? null,
        isEv: vehicle.isEv,
        isImmobilized: vehicle.isImmobilized,
      },
      network: {
        gsmStrength: readNum(attrs, 'rssi', 'gsmSignal') ?? null,
        cellId: readStr(attrs, 'cellId', 'lac') ?? null,
        networkMode: readStr(attrs, 'networkMode') ?? null,
        operator: simCard?.carrier ?? readStr(attrs, 'operator') ?? null,
        networkType: readStr(attrs, 'networkType') ?? null,
      },
      security: {
        immobilized: vehicle.isImmobilized,
        doorOpen: readBool(attrs, 'door', 'doorOpen'),
        bootOpen: readBool(attrs, 'boot', 'bootOpen'),
        buzzerOn: readBool(attrs, 'buzzer'),
        indoorDoorOpen: readBool(attrs, 'indoorDoor'),
        deviceOnline: Boolean(vehicle.gpsDevice?.isOnline),
        speedKmh: vehicle.lastSpeedKmh,
        lastCommand: vehicle.commandLogs[0]
          ? {
              ...vehicle.commandLogs[0],
              lifecycleStage: vehicle.commandLogs[0].engineDispatched ? 'DELIVERED_TO_ENGINE' : 'ACCEPTED_LOCAL_QUEUE',
            }
          : null,
        history: vehicle.commandLogs.map((cl) => ({
          id: cl.id,
          commandType: cl.commandType,
          status: cl.status,
          lifecycleStage: cl.engineDispatched ? 'DELIVERED_TO_ENGINE' : 'ACCEPTED_LOCAL_QUEUE',
          engineDispatched: cl.engineDispatched,
          sentBy: cl.sentBy,
          sentAt: cl.sentAt.toISOString(),
          notes: cl.notes,
        })),
      },
      location: {
        address: `${vehicle.branchName}, Sydney NSW`,
        latitude: lat,
        longitude: lon,
        geofenceInside: Boolean(activeGeofence),
        geofenceName: activeGeofence,
        lastFixTime: vehicle.lastPositionAt?.toISOString() ?? null,
        accuracyM: readNum(attrs, 'accuracy', 'hdop'),
        stale: dataFreshness !== 'LIVE',
      },
      objectInfo: {
        vin: vehicle.vin,
        engineNumber: vehicle.engineNumber,
        plate: vehicle.registrationNumber,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        category: vehicle.vehicleCategory,
        purchaseDate: vehicle.purchaseDate?.toISOString().slice(0, 10) ?? null,
        purchaseAmount: vehicle.purchaseAmount !== null ? Number(vehicle.purchaseAmount) : null,
        passengerSeats: vehicle.passengerSeats,
        weightCapacityKg: vehicle.weightCapacityKg,
        fuelType: vehicle.fuelType,
        permitType: vehicle.permitType,
        companyName: vehicle.companyName,
        branchName: vehicle.branchName,
        vehicleGroup: vehicle.vehicleGroup,
      },
      alerts: {
        total: vehicle.alertsCount,
        recent: vehicle.alerts.slice(0, 6).map((a) => ({
          id: a.id,
          title: a.message,
          severity: a.severity,
          type: a.type,
          occurredAt: a.occurredAt.toISOString(),
        })),
      },
      fuel: {
        supported: hasFuelBinding,
        tankCapacityL: vehicle.tankCapacityL,
        levelPct: fuelLevelPct,
        levelL: fuelLevelL,
        refillL: Number(refillL.toFixed(1)),
        drainL: Number(drainL.toFixed(1)),
        consumptionL: totalConsumedL > 0 ? Number(totalConsumedL.toFixed(1)) : null,
        idlingWasteLph: Number(vehicle.fuelIdlingConsumptionLph),
        recordsCount: vehicle.fuelRecords.length,
      },
      deviceInfo: {
        deviceCount: vehicle.gpsDevice ? 1 : 0,
        model: vehicle.gpsDevice?.model ?? null,
        protocol: vehicle.gpsDevice?.protocol ?? null,
        serialNumber: vehicle.gpsDevice?.serialNumber ?? null,
        connected: Boolean(vehicle.gpsDevice?.isOnline),
        heartbeatStatus: vehicle.gpsDevice?.heartbeat?.status ?? 'NEVER_CONNECTED',
        lastPacketAgeSec: vehicle.gpsDevice?.lastCommunicationAt
          ? Math.max(0, Math.round((Date.now() - vehicle.gpsDevice.lastCommunicationAt.getTime()) / 1000))
          : null,
        imeiMasked: maskTail(vehicle.gpsDevice?.imei),
        simMasked: maskTail(simCard?.phoneNumber ?? simCard?.iccid),
        apn: simCard?.apn ?? null,
        installationDate: vehicle.installationDate?.toISOString().slice(0, 10) ?? null,
        warrantyYears: vehicle.gpsWarrantyYears,
      },
      todayActivity: {
        runningMin: todayTrips.length > 0 ? Math.round(todayDistanceKm * 1.4) : 0,
        idleMin: todayTrips.reduce((s, t) => s + (t.idleMin ?? 0), 0),
        stopMin: null as number | null,
        inactiveMin: null as number | null,
        workHours: vehicle.engineHourHrs,
        lastStopAt: latestTrip?.endAt?.toISOString() ?? null,
        lastStopAddress: latestTrip?.endAddress ?? null,
      },
      deviceParams: {
        internalBatteryV: readNum(attrs, 'batteryVoltage', 'intBatteryV'),
        internalBatteryPct: readNum(attrs, 'batteryLevel', 'battPct'),
        satellites: readNum(attrs, 'satellites', 'sat'),
        externalPowerV: vehicle.externalBatteryVoltage ?? latestObd?.batteryVoltage ?? readNum(attrs, 'externalVoltage', 'extPowerV'),
        movement: readBool(attrs, 'motion', 'movement') ?? (vehicle.lastSpeedKmh > 2 ? true : latestPos ? false : null),
        angle: vehicle.lastHeading,
        sleepMode: readStr(attrs, 'sleepMode'),
        altitudeM: latestPos?.altitude ?? null,
        hdop: readNum(attrs, 'hdop'),
        pdop: readNum(attrs, 'pdop'),
        rpm: latestObd?.rpm ?? readNum(attrs, 'rpm'),
        bmsSocPct: latestBms?.socPct ?? null,
        bmsSohPct: latestBms?.sohPct ?? null,
        bmsCellVoltDiffMv: latestBms?.cellVoltDiffMv ?? null,
      },
      fuelConsumption: {
        distanceKm: todayDistanceKm,
        durationMin: latestTrip ? Math.round(((latestTrip.endAt?.getTime() ?? Date.now()) - latestTrip.startAt.getTime()) / 60_000) : null,
        wasteLph: Number(vehicle.fuelIdlingConsumptionLph),
        co2KgEstimate: totalConsumedL > 0 ? Number((totalConsumedL * 2.68).toFixed(1)) : null,
      },
      speed: {
        currentKmh: vehicle.lastSpeedKmh,
        avgKmh: avgSpeed,
        maxKmh: maxSpeed,
      },
      temperature: {
        probes: vehicle.temperatureReadings.map((t) => ({
          id: t.id,
          probeId: t.probeId,
          tempC: t.tempC,
          maxC: t.thresholdMaxC,
          isExcursion: t.isExcursion,
          at: t.at.toISOString(),
        })),
      },
      nearBy: geofences.slice(0, 5).map((g) => ({ id: g.id, name: g.name, type: g.type })),
      documents: documents.map((d) => ({
        id: d.id,
        name: d.name,
        docType: d.docType,
        number: d.number,
        expiryDate: d.expiryDate.toISOString().slice(0, 10),
        status: d.status,
      })),
      driverActivity: {
        totalDrivers: vehicle.drivers.length,
        currentDriver: driver ? { name: driver.name, phone: driver.phone, licenseNumber: driver.licenseNumber } : null,
        logs: vehicle.driverAssignments.slice(0, 8).map((a) => ({
          id: a.id,
          driverName: a.driver.name,
          assignedAt: a.assignedAt.toISOString().slice(0, 10),
          unassignedAt: a.unassignedAt?.toISOString().slice(0, 10) ?? null,
        })),
      },
      tpms: tyres.map((t) => {
        let meta: { position?: string; pressurePsi?: number | null; temperatureC?: number | null; batteryV?: number | null } = {};
        try {
          if (t.lastLocation) meta = JSON.parse(t.lastLocation) as typeof meta;
        } catch {
          meta = { position: t.lastLocation ?? 'UNKNOWN' };
        }
        return {
          id: t.id,
          serialNumber: t.serialNumber,
          position: meta.position ?? 'UNKNOWN',
          pressurePsi: meta.pressurePsi ?? null,
          temperatureC: meta.temperatureC ?? null,
          batteryV: meta.batteryV ?? null,
          status: t.status,
        };
      }),
      ble: bleBindings,
    };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER')
  @Get('trips/summary')
  async tripsSummary(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleIdRaw?: string,
  ) {
    const vehicleId = (vehicleIdRaw ?? '').trim();
    if (!vehicleId) throw new BadRequestException('vehicleId is required.');

    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, name: true, registrationNumber: true, vehicleType: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const rows = await this.prisma.position.findMany({
      where: { tenantId, vehicleId, valid: true },
      orderBy: { fixTime: 'asc' },
      take: 10000,
      select: { latitude: true, longitude: true, speedKmh: true, fixTime: true },
    });

    type DayBucket = {
      date: string;
      totalDistance: number;
      tripCount: number;
      firstMs: number;
      lastMs: number;
      pointCount: number;
      prevLat: number;
      prevLng: number;
      prevMs: number;
      inTrip: boolean;
      stopStartMs: number | null;
    };

    const byDate = new Map<string, DayBucket>();
    for (const r of rows) {
      if (
        !Number.isFinite(r.latitude) ||
        !Number.isFinite(r.longitude) ||
        Math.abs(r.latitude) > 90 ||
        Math.abs(r.longitude) > 180 ||
        (r.latitude === 0 && r.longitude === 0)
      ) {
        continue;
      }
      const dateKey = r.fixTime.toISOString().slice(0, 10);
      const ms = r.fixTime.getTime();
      const moving = r.speedKmh > 1;
      let bucket = byDate.get(dateKey);
      if (!bucket) {
        bucket = {
          date: dateKey,
          totalDistance: 0,
          tripCount: moving ? 1 : 0,
          firstMs: ms,
          lastMs: ms,
          pointCount: 1,
          prevLat: r.latitude,
          prevLng: r.longitude,
          prevMs: ms,
          inTrip: moving,
          stopStartMs: moving ? null : ms,
        };
        byDate.set(dateKey, bucket);
        continue;
      }

      const dtSec = Math.max(0, (ms - bucket.prevMs) / 1000);
      const stepKm = haversineKm(bucket.prevLat, bucket.prevLng, r.latitude, r.longitude);
      if (stepKm <= 50 && dtSec <= 3600 * 6) {
        bucket.totalDistance += stepKm;
      }

      if (moving) {
        const longGap = dtSec > 15 * 60;
        const longStop = bucket.stopStartMs !== null && ms - bucket.stopStartMs > 5 * 60_000;
        if (!bucket.inTrip && (bucket.tripCount === 0 || longGap || longStop)) {
          bucket.tripCount += 1;
        }
        bucket.inTrip = true;
        bucket.stopStartMs = null;
      } else {
        if (bucket.stopStartMs === null) bucket.stopStartMs = ms;
        if (ms - bucket.stopStartMs > 5 * 60_000) bucket.inTrip = false;
      }

      bucket.lastMs = ms;
      bucket.pointCount += 1;
      bucket.prevLat = r.latitude;
      bucket.prevLng = r.longitude;
      bucket.prevMs = ms;
    }

    const dates = Array.from(byDate.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((b) => ({
        date: b.date,
        totalDistance: Number(b.totalDistance.toFixed(1)),
        tripCount: Math.max(1, b.tripCount),
        duration: Math.max(0, Math.round((b.lastMs - b.firstMs) / 1000)),
        pointCount: b.pointCount,
      }));

    return {
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      plate: vehicle.registrationNumber,
      vehicleType: vehicle.vehicleType ?? 'UNKNOWN',
      dates,
    };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER')
  @Get('trips')
  async trips(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleIdRaw?: string,
    @Query('date') dateRaw?: string,
  ) {
    const vehicleId = (vehicleIdRaw ?? '').trim();
    const date = (dateRaw ?? '').trim();
    if (!vehicleId) throw new BadRequestException('vehicleId is required.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new BadRequestException('date must be in YYYY-MM-DD format.');
    }
    const start = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime()) || start.toISOString().slice(0, 10) !== date) {
      throw new BadRequestException('Invalid calendar date.');
    }
    const end = new Date(`${date}T23:59:59.999Z`);

    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, name: true, registrationNumber: true, vehicleType: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const rows = await this.prisma.position.findMany({
      where: {
        tenantId,
        vehicleId,
        valid: true,
        fixTime: { gte: start, lte: end },
      },
      orderBy: { fixTime: 'asc' },
      take: 5000,
      select: {
        latitude: true,
        longitude: true,
        speedKmh: true,
        course: true,
        fixTime: true,
      },
    });

    const points = rows
      .filter(
        (r) =>
          Number.isFinite(r.latitude) &&
          Number.isFinite(r.longitude) &&
          Math.abs(r.latitude) <= 90 &&
          Math.abs(r.longitude) <= 180 &&
          !(r.latitude === 0 && r.longitude === 0),
      )
      .map((r) => ({
        lat: r.latitude,
        lng: r.longitude,
        timestamp: r.fixTime.toISOString(),
        speed: Number((Number.isFinite(r.speedKmh) ? r.speedKmh : 0).toFixed(1)),
        heading: Number((Number.isFinite(r.course) ? ((r.course % 360) + 360) % 360 : 0).toFixed(1)),
      }));

    let totalDistance = 0;
    let maxSpeed = 0;
    for (let i = 0; i < points.length; i++) {
      if (points[i].speed > maxSpeed) maxSpeed = points[i].speed;
      if (i === 0) continue;
      const stepKm = haversineKm(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
      if (stepKm <= 50) totalDistance += stepKm;
    }

    const duration =
      points.length >= 2
        ? Math.max(
            0,
            Math.round(
              (new Date(points[points.length - 1].timestamp).getTime() -
                new Date(points[0].timestamp).getTime()) /
                1000,
            ),
          )
        : 0;
    const avgSpeed =
      duration > 0 ? Number((totalDistance / (duration / 3600)).toFixed(1)) : 0;

    return {
      vehicleId: vehicle.id,
      vehicleName: vehicle.name,
      plate: vehicle.registrationNumber,
      vehicleType: vehicle.vehicleType ?? 'UNKNOWN',
      date,
      points,
      totalDistance: Number(totalDistance.toFixed(1)),
      duration,
      avgSpeed,
      maxSpeed: Number(maxSpeed.toFixed(1)),
    };
  }

  @Get('vehicles/:id/playback')
  async playback(
    @TenantId() tenantId: string,
    @Param('id') vehicleId: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('speedLimitKmh') speedLimitRaw?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true, name: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const to = toRaw ? new Date(toRaw) : new Date();
    const from = fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 7 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw new BadRequestException('Invalid playback date range.');
    }
    const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 1000, 5000);
    const [total, positions] = await Promise.all([
      this.prisma.position.count({ where: { tenantId, vehicleId, fixTime: { gte: from, lte: to } } }),
      this.prisma.position.findMany({
        where: { tenantId, vehicleId, fixTime: { gte: from, lte: to } },
        orderBy: { fixTime: 'asc' },
        skip,
        take: pageSize,
      }),
    ]);

    const mapped: PlaybackPoint[] = positions.map((p) => ({
      id: p.id,
      lat: p.latitude,
      lon: p.longitude,
      speedKmh: p.speedKmh,
      course: p.course,
      altitude: p.altitude,
      ignition: p.ignition,
      valid: p.valid,
      fixTime: p.fixTime.toISOString(),
      dataSource: p.dataSource,
      attributes: p.attributes,
    }));

    return {
      tenantId,
      vehicle,
      page,
      pageSize,
      total,
      range: { from: from.toISOString(), to: to.toISOString() },
      ...analyzePlaybackPoints(mapped, Number(speedLimitRaw ?? 100) || 100, 30),
    };
  }

  @Get('vehicles/:id/trail')
  async trail(
    @TenantId() tenantId: string,
    @Param('id') vehicleId: string,
    @Query('limit') limitRaw?: string,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const take = Math.min(200, Math.max(2, Number(limitRaw ?? 40) || 40));
    const rows = await this.prisma.position.findMany({
      where: { tenantId, vehicleId, valid: true },
      orderBy: { fixTime: 'desc' },
      take,
      select: { latitude: true, longitude: true, speedKmh: true, course: true, fixTime: true },
    });
    return {
      vehicleId,
      coordinates: [...rows].reverse().map((r) => [r.longitude, r.latitude] as [number, number]),
      points: [...rows].reverse().map((r) => ({
        lat: r.latitude,
        lon: r.longitude,
        speedKmh: r.speedKmh,
        course: r.course,
        at: r.fixTime.toISOString(),
      })),
    };
  }

  @Roles('SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'DISPATCHER', 'OPERATOR')
  @Post('vehicles/:id/share-link')
  async createShareLink(
    @TenantId() tenantId: string,
    @Param('id') vehicleId: string,
    @Body()
    body: {
      expiresHours?: number;
      include?: {
        location?: boolean;
        driver?: boolean;
        eta?: boolean;
        tripHistory?: boolean;
        mobile?: boolean;
        regions?: boolean;
      };
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const hours = Math.min(168, Math.max(1, Number(body?.expiresHours ?? 24) || 24));
    const exp = Date.now() + hours * 3_600_000;
    const include = {
      location: body?.include?.location !== false,
      driver: Boolean(body?.include?.driver),
      eta: Boolean(body?.include?.eta),
      tripHistory: Boolean(body?.include?.tripHistory),
      mobile: Boolean(body?.include?.mobile),
      regions: Boolean(body?.include?.regions),
    };

    const token = signSharePayload({
      typ: 'fp_track_share',
      tenantId,
      vehicleId: vehicle.id,
      include,
      exp,
    });
    const baseOrigin = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000')
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
    const shareUrl = `${baseOrigin}/share/${encodeURIComponent(token)}`;
    const qrDataUrl = await QRCode.toDataURL(shareUrl, { width: 220, margin: 1 });

    const auditUserId = await resolveAuditUserId(this.prisma, tenantId, user?.userId);
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: auditUserId,
        userEmail: user?.email ?? 'operator',
        action: 'TRACKING_SHARE_LINK_CREATED',
        entity: 'Vehicle',
        entityId: vehicle.id,
        meta: { expiresHours: hours, include },
      },
    });

    return {
      token,
      shareUrl,
      qrDataUrl,
      expiresAt: new Date(exp).toISOString(),
      include,
    };
  }

  @Public()
  @Get('share/:token')
  async resolveShareLink(@Param('token') token: string) {
    const payload = verifyShareToken(token);
    if (payload.typ !== 'fp_track_share' || typeof payload.tenantId !== 'string' || typeof payload.vehicleId !== 'string') {
      throw new UnauthorizedException('Invalid tracking share link payload.');
    }
    const tenantId = payload.tenantId;
    const vehicleId = payload.vehicleId;
    const inc = (payload.include ?? {}) as Record<string, boolean>;

    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      include: {
        drivers: { where: { deletedAt: null }, take: 1 },
        trips: { where: { deletedAt: null }, orderBy: { startAt: 'desc' }, take: 3 },
      },
    });
    if (!vehicle) throw new NotFoundException('Shared vehicle not found.');

    return {
      plate: vehicle.registrationNumber,
      name: vehicle.name,
      status: vehicle.status,
      expiresAt: new Date(Number(payload.exp)).toISOString(),
      ...(inc.location
        ? {
            location: {
              latitude: vehicle.lastLatitude,
              longitude: vehicle.lastLongitude,
              speedKmh: vehicle.lastSpeedKmh,
              heading: vehicle.lastHeading,
              lastPositionAt: vehicle.lastPositionAt?.toISOString() ?? null,
            },
          }
        : {}),
      ...(inc.driver && vehicle.drivers[0]
        ? {
            driver: {
              name: vehicle.drivers[0].name,
              ...(inc.mobile ? { phone: vehicle.drivers[0].phone } : {}),
            },
          }
        : {}),
      ...(inc.eta ? { eta: null } : {}),
      ...(inc.regions ? { region: { company: vehicle.companyName, branch: vehicle.branchName } } : {}),
      ...(inc.tripHistory
        ? {
            trips: vehicle.trips.map((t) => ({
              code: t.code,
              startAt: t.startAt.toISOString(),
              endAt: t.endAt?.toISOString() ?? null,
              distanceKm: t.distanceKm,
            })),
          }
        : {}),
    };
  }

  @Get('preferences')
  async getPreferences(
    @TenantId() tenantId: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const dbUser = user?.userId
      ? await this.prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { preferences: true } })
      : null;
    const prefs = ((dbUser?.preferences ?? {}) as Record<string, unknown>);
    return {
      railWidgets: Array.isArray(prefs.railWidgets) ? prefs.railWidgets : [...DEFAULT_RAIL_WIDGETS],
      hiddenRailWidgets: Array.isArray(prefs.hiddenRailWidgets) ? prefs.hiddenRailWidgets : [],
      tooltipWidgets: Array.isArray(prefs.tooltipWidgets) ? prefs.tooltipWidgets : [...DEFAULT_TOOLTIP_WIDGETS],
      treeColumns: prefs.treeColumns && typeof prefs.treeColumns === 'object' ? prefs.treeColumns : DEFAULT_TREE_COLUMNS,
      maxTooltipWidgets: MAX_TOOLTIP_WIDGETS,
      allRailWidgets: [...DEFAULT_RAIL_WIDGETS],
      allTooltipFields: [...ALL_TOOLTIP_WIDGET_FIELDS],
    };
  }

  @Patch('preferences')
  async savePreferences(
    @TenantId() tenantId: string,
    @Body()
    body: {
      railWidgets?: string[];
      hiddenRailWidgets?: string[];
      tooltipWidgets?: string[];
      treeColumns?: Record<string, boolean>;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    if (Array.isArray(body.tooltipWidgets) && body.tooltipWidgets.length > MAX_TOOLTIP_WIDGETS) {
      throw new BadRequestException(
        `No space available — remove existing tooltip widgets to keep at most ${MAX_TOOLTIP_WIDGETS}.`,
      );
    }

    const dbUser = user?.userId
      ? await this.prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { id: true, preferences: true } })
      : null;

    const current = ((dbUser?.preferences ?? {}) as Record<string, unknown>);
    const nextPrefs = {
      ...current,
      ...(Array.isArray(body.railWidgets) ? { railWidgets: body.railWidgets } : {}),
      ...(Array.isArray(body.hiddenRailWidgets) ? { hiddenRailWidgets: body.hiddenRailWidgets } : {}),
      ...(Array.isArray(body.tooltipWidgets) ? { tooltipWidgets: body.tooltipWidgets } : {}),
      ...(body.treeColumns && typeof body.treeColumns === 'object' ? { treeColumns: body.treeColumns } : {}),
    };

    if (dbUser) {
      await this.prisma.user.update({
        where: { id: dbUser.id },
        data: { preferences: nextPrefs as never },
      });
    }

    return {
      saved: Boolean(dbUser),
      railWidgets: Array.isArray(nextPrefs.railWidgets) ? nextPrefs.railWidgets : [...DEFAULT_RAIL_WIDGETS],
      hiddenRailWidgets: Array.isArray(nextPrefs.hiddenRailWidgets) ? nextPrefs.hiddenRailWidgets : [],
      tooltipWidgets: Array.isArray(nextPrefs.tooltipWidgets) ? nextPrefs.tooltipWidgets : [...DEFAULT_TOOLTIP_WIDGETS],
      treeColumns: nextPrefs.treeColumns ?? DEFAULT_TREE_COLUMNS,
    };
  }
}
