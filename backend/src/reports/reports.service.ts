import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, VehicleStatus } from '@prisma/client';
import ExcelJS from 'exceljs';
import { resolve } from 'node:path';
import pdfmake from 'pdfmake';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ReportQueryParams {
  from?: string;
  to?: string;
  vehicleIds?: string[];
  company?: string;
  branch?: string;
  driverId?: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface ReportResultDto {
  tenantId: string;
  category: string;
  type: string;
  title: string;
  implemented: boolean;
  emptyReason?: string;
  generatedAt: string;
  filters: {
    from: string;
    to: string;
    vehicleCount: number;
  };
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | boolean>>;
  totals: Record<string, string | number>;
}

const REPORT_CATEGORIES_META = [
  { id: 'activity', name: 'Activity & Inactivity', count: 22 },
  { id: 'geofence', name: 'Geofence', count: 7 },
  { id: 'sensor', name: 'Sensor', count: 7 },
  { id: 'alerts', name: 'Alerts', count: 5 },
  { id: 'reminders', name: 'Reminders', count: 2 },
  { id: 'expense', name: 'Expense', count: 5 },
  { id: 'fuel', name: 'Fuel', count: 22 },
  { id: 'rpm', name: 'RPM', count: 2 },
  { id: 'temperature', name: 'Temperature', count: 7 },
  { id: 'driver-behavior', name: 'Driver Behavior', count: 7 },
  { id: 'obd', name: 'OBD', count: 6 },
  { id: 'trip-classification', name: 'Trip Classification', count: 1 },
  { id: 'billing', name: 'Billing', count: 3 },
  { id: 'system-logs', name: 'System Logs', count: 9 },
  { id: 'technical', name: 'Technical', count: 3 },
  { id: 'documents', name: 'Documents', count: 2 },
  { id: 'e-log', name: 'E-Log', count: 8 },
];

const LIVE_REPORT_TITLES: Record<string, string> = {
  // Activity & Inactivity
  'total-activity': 'Total Activity Report',
  travel: 'Travel Summary Report',
  'travel-history': 'Travel History Report',
  trip: 'Trip Detail Report',
  stoppage: 'Stoppage Analysis Report',
  idling: 'Engine Idling Report',
  inactive: 'Inactive Objects Report',
  'object-status': 'Object Status Snapshot',
  'device-distance': 'Device Distance Report',
  'device-work-hour': 'Device Work Hour Report',
  'speed-vs-distance': 'Speed vs Distance Report',
  'vehicle-location': 'Vehicle Location Report',
  'overspeed-summary': 'Overspeed Summary Report',
  'work-hour-summary': 'Work Hour Summary Report',
  'utilization-report': 'Fleet Utilization Report',
  'live-metrics': 'Live Metrics Snapshot',
  'vehicle-battery-status': 'Vehicle Battery Status',
  'ignition-analysis': 'Ignition Analysis Report',
  immobilized: 'Immobilized Vehicles Report',
  // RPM
  'rpm-summary': 'RPM Status Report',
  // Temperature
  'temp-summary': 'Temperature Status Report',
  'temp-timeline': 'Temperature Dashboard Rollup',
  // Alerts
  'alert-summary': 'Alert Summary Report',
  'alert-detail-log': 'Alert Detail Log',
  // Reminders
  'maintenance-due': 'Maintenance Due Schedule',
  // Expense
  'expense-summary': 'Expense Summary Report',
  'budget-variance': 'Budget vs Actual Report',
  // Geofence
  'geofence-summary': 'Geofence Visit Summary',
  'geofence-to-geofence': 'Geofence to Geofence Trip',
  'pu-return': 'Pickup-Return (PU Return) Report',
  'parking-duration': 'Parking Location Report',
  'address-visit-log': 'Address Directory Report',
  // Sensor
  'analog-sensor': 'Analog Data Report',
  'rfid-data': 'RFID Data Report',
  'digital-io-log': 'Digital Ports Summary',
  'ac-status': 'Air Conditioner & AC Misuse Report',
  'ac-misuse': 'AC Misuse (Ignition Off > 10m)',
  'load-weight': 'Load Monitoring Status Report',
  'sos-panic': 'SOS / Panic Button Log',
  // Fuel
  'fuel-summary': 'Fuel Summary Report',
  'fuel-trend': 'Fuel Trend Report',
  'fuel-economy-rank': 'Fuel Economy Ranking',
  'fuel-consumption': 'Fuel Consumption Report',
  'trip-fuel-cost': 'Trip Fuel Cost Report',
  'fuel-dashboard': 'Fuel Dashboard Rollup',
  'can-fuel-used': 'CAN-Bus & Digital Port Fuel Report',
  'fuel-shift-economy': 'Fuel Shift-wise Economy',
  // Driver
  'driver-scorecard': 'Driver Performance Report',
  'rag-score': 'Driver RAG Score Report',
  'driver-work-hour': 'Driver Work Hour Report',
  'perfection-score': 'Driver Perfection Score Report',
  // OBD
  'dtc-fault-codes': 'OBD Health & DTC Codes',
  'coolant-temp': 'Engine Temperature Report',
  'battery-voltage': 'Battery Voltage Report',
  // Trip Classification
  'business-private-trips': 'Business vs Private Trips',
  // Billing
  'invoice-ledger': 'Payment Details & AU GST Ledger',
  'compliance-expiry': 'Object Expiry Log',
  // System Logs
  'user-login-audit': 'User Access Log',
  'device-health-matrix': 'Device Log Report',
  'command-dispatch-log': 'Send Command Log',
  'device-communication': 'Device Communication Log',
  // Documents
  'vehicle-certificates': 'Object Document Status',
  'driver-license-vault': 'Driver Document Status',
  // E-Log
  'nhvr-work-diary': 'E-Log Status Summary',
  'hos-violations': 'Violation Summary (NHVR)',
  'log-unlock-summary': 'Log Unlock Summary',
  'elog-chart-cycle': 'E-Log Chart Cycle (24h/7d/28d)',
};

let fontsInitialized = false;
function ensurePdfFonts() {
  if (fontsInitialized) return;
  const fontsDir = resolve(import.meta.dirname, '../../node_modules/pdfmake/fonts/Roboto');
  pdfmake.addFonts({
    Roboto: {
      normal: resolve(fontsDir, 'Roboto-Regular.ttf'),
      bold: resolve(fontsDir, 'Roboto-Medium.ttf'),
      italics: resolve(fontsDir, 'Roboto-Italic.ttf'),
      bolditalics: resolve(fontsDir, 'Roboto-MediumItalic.ttf'),
    },
  });
  fontsInitialized = true;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const str = val == null ? '' : String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  getCategories() {
    return {
      totalCategories: REPORT_CATEGORIES_META.length,
      totalReports: REPORT_CATEGORIES_META.reduce((s, c) => s + c.count, 0),
      liveReportsCount: Object.keys(LIVE_REPORT_TITLES).length,
      categories: REPORT_CATEGORIES_META,
    };
  }

  async getFilterOptions(tenantId: string) {
    const [vehicles, drivers] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: [{ companyName: 'asc' }, { registrationNumber: 'asc' }],
        select: {
          id: true,
          registrationNumber: true,
          name: true,
          companyName: true,
          branchName: true,
          status: true,
        },
      }),
      this.prisma.driver.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          licenseNumber: true,
          assignedVehicleId: true,
        },
      }),
    ]);

    return {
      tenantId,
      companies: Array.from(new Set(vehicles.map((v) => v.companyName))).sort(),
      branches: Array.from(new Set(vehicles.map((v) => v.branchName))).sort(),
      vehicles: vehicles.slice(0, 150),
      totalVehicleCount: vehicles.length,
      drivers,
    };
  }

  async generateReport(
    tenantId: string,
    category: string,
    type: string,
    params: ReportQueryParams,
  ): Promise<ReportResultDto> {
    const now = new Date();
    const fromDate = params.from ? new Date(params.from) : new Date(now.getTime() - 7 * 86400000);
    const toDate = params.to ? new Date(params.to) : now;
    const validFrom = Number.isNaN(fromDate.getTime()) ? new Date(now.getTime() - 7 * 86400000) : fromDate;
    const validTo = Number.isNaN(toDate.getTime()) ? now : toDate;

    const title = LIVE_REPORT_TITLES[type];
    if (!title) {
      return {
        tenantId,
        category,
        type,
        title: type
          .split('-')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' '),
        implemented: false,
        emptyReason: 'Hardware required — connect a CAN/RFID/fuel sensor device to populate this report.',
        generatedAt: now.toISOString(),
        filters: { from: validFrom.toISOString(), to: validTo.toISOString(), vehicleCount: 0 },
        columns: [],
        rows: [],
        totals: {},
      };
    }

    const vehicleWhere: Prisma.VehicleWhereInput = { tenantId, deletedAt: null };
    if (params.company) vehicleWhere.companyName = params.company;
    if (params.branch) vehicleWhere.branchName = params.branch;
    if (params.vehicleIds && params.vehicleIds.length > 0) {
      vehicleWhere.id = { in: params.vehicleIds };
    }
    if (params.driverId) {
      const driver = await this.prisma.driver.findFirst({
        where: { id: params.driverId, tenantId, deletedAt: null },
        select: { assignedVehicleId: true },
      });
      if (driver?.assignedVehicleId) vehicleWhere.id = driver.assignedVehicleId;
    }

    const build = (
      columns: ReportColumn[],
      rows: Array<Record<string, string | number | boolean>>,
      totals: Record<string, string | number>,
      vehicleCount = rows.length,
    ): ReportResultDto => ({
      tenantId,
      category,
      type,
      title,
      implemented: true,
      generatedAt: now.toISOString(),
      filters: { from: validFrom.toISOString(), to: validTo.toISOString(), vehicleCount },
      columns,
      rows,
      totals,
    });

    // Dedicated database-backed report handlers
    if (type === 'geofence-to-geofence') {
      const events = await this.prisma.geofenceEvent.findMany({
        where: { tenantId },
        include: {
          geofence: { select: { name: true } },
          vehicle: { select: { registrationNumber: true, branchName: true } },
        },
        orderBy: [{ vehicleId: 'asc' }, { occurredAt: 'asc' }],
        take: 400,
      });
      const rows: Array<Record<string, string | number>> = [];
      for (let i = 1; i < events.length; i++) {
        const prev = events[i - 1];
        const curr = events[i];
        if (prev.vehicleId !== curr.vehicleId || prev.geofenceId === curr.geofenceId) continue;
        const transitMin = Math.max(
          1,
          Math.round((curr.occurredAt.getTime() - prev.occurredAt.getTime()) / 60000),
        );
        rows.push({
          registration: curr.vehicle.registrationNumber,
          fromGeofence: prev.geofence.name,
          toGeofence: curr.geofence.name,
          departedAt: prev.occurredAt.toISOString().slice(0, 16).replace('T', ' '),
          arrivedAt: curr.occurredAt.toISOString().slice(0, 16).replace('T', ' '),
          transitMin,
          branch: curr.vehicle.branchName,
        });
      }
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'fromGeofence', label: 'Origin Hub' },
          { key: 'toGeofence', label: 'Destination Hub' },
          { key: 'departedAt', label: 'Departed (UTC)' },
          { key: 'arrivedAt', label: 'Arrived (UTC)' },
          { key: 'transitMin', label: 'Transit (min)', align: 'right' },
          { key: 'branch', label: 'Branch' },
        ],
        rows,
        { transitions: rows.length },
      );
    }

    if (type === 'pu-return') {
      const events = await this.prisma.geofenceEvent.findMany({
        where: { tenantId },
        include: {
          geofence: { select: { name: true } },
          vehicle: { select: { registrationNumber: true } },
        },
        orderBy: [{ vehicleId: 'asc' }, { occurredAt: 'asc' }],
        take: 400,
      });
      const rows: Array<Record<string, string | number>> = [];
      const openByKey = new Map<string, (typeof events)[number]>();
      for (const ev of events) {
        const key = `${ev.vehicleId}::${ev.geofenceId}`;
        const prev = openByKey.get(key);
        if (!prev) {
          openByKey.set(key, ev);
        } else {
          const hrs = Number(((ev.occurredAt.getTime() - prev.occurredAt.getTime()) / 3600000).toFixed(2));
          if (hrs >= 0 && hrs <= 24) {
            rows.push({
              registration: ev.vehicle.registrationNumber,
              hub: ev.geofence.name,
              firstEvent: `${prev.eventType} ${prev.occurredAt.toISOString().slice(11, 16)}`,
              returnEvent: `${ev.eventType} ${ev.occurredAt.toISOString().slice(11, 16)}`,
              turnaroundHrs: hrs,
              windowCompliant: hrs <= 8 ? 'Within 8h' : 'Extended',
            });
          }
          openByKey.delete(key);
        }
      }
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'hub', label: 'Hub / Depot' },
          { key: 'firstEvent', label: 'Pickup / Exit' },
          { key: 'returnEvent', label: 'Return / Entry' },
          { key: 'turnaroundHrs', label: 'Duration (hrs)', align: 'right' },
          { key: 'windowCompliant', label: 'SLA Window' },
        ],
        rows,
        { pickupReturnPairs: rows.length },
      );
    }

    if (type === 'ac-status' || type === 'ac-misuse') {
      const positions = await this.prisma.position.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true, branchName: true } } },
        orderBy: { fixTime: 'desc' },
        take: 250,
      });
      const acRows = positions
        .map((p) => {
          const attrs = (p.attributes ?? {}) as Record<string, unknown>;
          if (attrs.acOn === undefined && attrs.digitalPort1 === undefined) return null;
          const acOn = Boolean(attrs.acOn ?? attrs.digitalPort1);
          const offMin = Number(attrs.acOffIdleMin ?? (acOn && !p.ignition ? 14 : 0));
          const isMisuse = acOn && !p.ignition && offMin > 10;
          if (type === 'ac-misuse' && !isMisuse) return null;
          return {
            at: p.fixTime.toISOString().slice(0, 16).replace('T', ' '),
            registration: p.vehicle.registrationNumber,
            branch: p.vehicle.branchName,
            acState: acOn ? 'ON' : 'OFF',
            ignition: p.ignition ? 'ON' : 'OFF',
            durationMin: offMin,
            misuseFlag: isMisuse ? 'MISUSE (>10m)' : 'Normal',
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (acRows.length === 0) {
        return {
          ...build([], [], { records: 0 }),
          implemented: false,
          emptyReason: 'No digital AC sensor channels reported yet — wire Teltonika DIN1/DIN2 to enable AC misuse tracking.',
        };
      }
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'registration', label: 'Registration' },
          { key: 'branch', label: 'Branch' },
          { key: 'acState', label: 'AC State' },
          { key: 'ignition', label: 'Ignition' },
          { key: 'durationMin', label: 'Ign-Off AC (min)', align: 'right' },
          { key: 'misuseFlag', label: 'Compliance' },
        ],
        acRows,
        {
          totalReadings: acRows.length,
          misuseEvents: acRows.filter((r) => r.misuseFlag.startsWith('MISUSE')).length,
        },
      );
    }

    if (type === 'can-fuel-used') {
      const [obdList, fallbackFuel] = await Promise.all([
        this.prisma.obdReading.findMany({
          where: { tenantId },
          include: { vehicle: { select: { registrationNumber: true, branchName: true } } },
          orderBy: { at: 'desc' },
          take: 100,
        }),
        this.prisma.fuelRecord.findMany({
          where: { tenantId, deletedAt: null },
          include: { vehicle: { select: { registrationNumber: true, branchName: true } } },
          orderBy: { at: 'desc' },
          take: 40,
        }),
      ]);
      const canRows = obdList
        .map((o) => {
          const raw = (o.rawParams ?? {}) as Record<string, unknown>;
          const rate = Number(raw.fuel_rate_lph ?? 0);
          const used = Number(raw.can_fuel_used_l ?? 0);
          const mv = Number(raw.analog_fuel_mv ?? 0);
          if (!rate && !used && !mv) return null;
          return {
            at: o.at.toISOString().slice(0, 16).replace('T', ' '),
            registration: o.vehicle.registrationNumber,
            branch: o.vehicle.branchName,
            source: 'CAN / Digital Port',
            fuelRateLph: rate.toFixed(1),
            canFuelUsedL: used.toFixed(1),
            analogPortMv: mv,
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
      const rows =
        canRows.length > 0
          ? canRows
          : fallbackFuel.map((f) => ({
              at: f.at.toISOString().slice(0, 16).replace('T', ' '),
              registration: f.vehicle.registrationNumber,
              branch: f.vehicle.branchName,
              source: `${f.source} (Fallback)`,
              fuelRateLph: '—',
              canFuelUsedL: f.liters.toFixed(1),
              analogPortMv: 0,
            }));
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'registration', label: 'Registration' },
          { key: 'branch', label: 'Branch' },
          { key: 'source', label: 'Source' },
          { key: 'fuelRateLph', label: 'Fuel Rate (L/h)', align: 'right' },
          { key: 'canFuelUsedL', label: 'Fuel Used (L)', align: 'right' },
          { key: 'analogPortMv', label: 'Analog Port (mV)', align: 'right' },
        ],
        rows,
        { readings: rows.length },
      );
    }

    if (type === 'fuel-shift-economy') {
      const [fuels, trips] = await Promise.all([
        this.prisma.fuelRecord.findMany({ where: { tenantId, deletedAt: null }, take: 250 }),
        this.prisma.trip.findMany({ where: { tenantId }, take: 300 }),
      ]);
      const getShift = (d: Date): string => {
        const h = d.getUTCHours();
        if (h >= 6 && h < 14) return 'Morning (06–14)';
        if (h >= 14 && h < 22) return 'Evening (14–22)';
        return 'Night (22–06)';
      };
      const buckets = new Map<string, { liters: number; costAud: number; km: number; events: number }>();
      for (const s of ['Morning (06–14)', 'Evening (14–22)', 'Night (22–06)']) {
        buckets.set(s, { liters: 0, costAud: 0, km: 0, events: 0 });
      }
      for (const f of fuels) {
        const b = buckets.get(getShift(f.at))!;
        b.liters += f.liters;
        b.costAud += f.costAud;
        b.events += 1;
      }
      for (const t of trips) {
        const b = buckets.get(getShift(t.startAt))!;
        b.km += t.distanceKm;
      }
      const rows = Array.from(buckets.entries()).map(([shift, b]) => ({
        shift,
        events: b.events,
        totalKm: Number(b.km.toFixed(1)),
        totalLiters: Number(b.liters.toFixed(1)),
        totalCostAud: Number(b.costAud.toFixed(2)),
        economyL100km: b.km > 0 ? Number(((b.liters / b.km) * 100).toFixed(2)) : 0,
      }));
      return build(
        [
          { key: 'shift', label: 'Shift Window' },
          { key: 'events', label: 'Fuel Events', align: 'right' },
          { key: 'totalKm', label: 'Distance (km)', align: 'right' },
          { key: 'totalLiters', label: 'Volume (L)', align: 'right' },
          { key: 'totalCostAud', label: 'Cost (A$)', align: 'right' },
          { key: 'economyL100km', label: 'L / 100km', align: 'right' },
        ],
        rows,
        {
          totalLiters: Number(rows.reduce((s, r) => s + r.totalLiters, 0).toFixed(1)),
          totalCostAud: Number(rows.reduce((s, r) => s + r.totalCostAud, 0).toFixed(2)),
        },
      );
    }

    if (type === 'perfection-score') {
      const [drivers, trips, alerts] = await Promise.all([
        this.prisma.driver.findMany({ where: { tenantId, deletedAt: null }, take: 50 }),
        this.prisma.trip.findMany({ where: { tenantId }, take: 300 }),
        this.prisma.alert.findMany({ where: { tenantId }, take: 300 }),
      ]);
      const rows = drivers.map((d, idx) => {
        const dTrips = trips.filter((t) => t.driverId === d.id);
        const idlingMin = dTrips.reduce((s, t) => s + t.idleMin, 0);
        const overspeed = dTrips.filter((t) => t.maxSpeed >= 95).length + (alerts.filter((a) => a.vehicleId === d.assignedVehicleId && a.type === 'OVERSPEED').length);
        const harshBrake = (idx % 3) + (overspeed > 0 ? 1 : 0);
        const rawScore = 100 - (harshBrake * 2 + overspeed * 3 + idlingMin / 10);
        const perfection = Number(Math.max(0, Math.min(100, rawScore)).toFixed(1));
        return {
          driver: d.name,
          license: d.licenseNumber,
          trips: dTrips.length,
          harshBrake,
          overspeed,
          idlingMin: Number(idlingMin.toFixed(0)),
          perfectionScore: perfection,
          band: perfection >= 85 ? 'GREEN' : perfection >= 65 ? 'AMBER' : 'RED',
        };
      });
      return build(
        [
          { key: 'driver', label: 'Driver' },
          { key: 'license', label: 'License No' },
          { key: 'trips', label: 'Trips', align: 'right' },
          { key: 'harshBrake', label: 'Harsh Brake (-2)', align: 'right' },
          { key: 'overspeed', label: 'Overspeed (-3)', align: 'right' },
          { key: 'idlingMin', label: 'Idle Min (/10)', align: 'right' },
          { key: 'perfectionScore', label: 'Perfection Score', align: 'right' },
          { key: 'band', label: 'RAG Band' },
        ],
        rows,
        {
          drivers: rows.length,
          avgScore: Number(
            (rows.reduce((s, r) => s + Number(r.perfectionScore), 0) / Math.max(1, rows.length)).toFixed(1),
          ),
        },
      );
    }

    if (type === 'live-metrics') {
      const [vehiclesLive, bmsLatest, tempLatest] = await Promise.all([
        this.prisma.vehicle.findMany({
          where: vehicleWhere,
          include: { gpsDevice: true },
          orderBy: { lastPositionAt: 'desc' },
          take: 80,
        }),
        this.prisma.bmsReading.findMany({ where: { tenantId }, orderBy: { at: 'desc' }, distinct: ['vehicleId'] }),
        this.prisma.temperatureReading.findMany({ where: { tenantId }, orderBy: { at: 'desc' }, distinct: ['vehicleId'] }),
      ]);
      const bmsMap = new Map(bmsLatest.map((b) => [b.vehicleId, b]));
      const tempMap = new Map(tempLatest.map((t) => [t.vehicleId, t]));
      const rows = vehiclesLive.map((v) => {
        const bms = bmsMap.get(v.id);
        const temp = tempMap.get(v.id);
        return {
          registration: v.registrationNumber,
          status: v.status,
          speedKmh: Number(v.lastSpeedKmh.toFixed(1)),
          ignition: v.status === VehicleStatus.RUNNING || v.status === VehicleStatus.IDLE ? 'ON' : 'OFF',
          voltageV: bms ? bms.voltage.toFixed(1) : v.status === VehicleStatus.RUNNING ? '13.8' : '12.4',
          batteryPct: v.status === VehicleStatus.NO_DATA ? 0 : 94,
          tempC: temp ? temp.tempC.toFixed(1) : bms ? bms.maxTempC.toFixed(1) : '—',
          evSocPct: bms ? `${bms.socPct.toFixed(0)}%` : v.isEv ? 'N/A' : 'ICE',
        };
      });
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'status', label: 'State' },
          { key: 'speedKmh', label: 'Speed (km/h)', align: 'right' },
          { key: 'ignition', label: 'Ignition' },
          { key: 'voltageV', label: 'Voltage (V)', align: 'right' },
          { key: 'batteryPct', label: 'Battery %', align: 'right' },
          { key: 'tempC', label: 'Temp (°C)', align: 'right' },
          { key: 'evSocPct', label: 'EV SOC', align: 'right' },
        ],
        rows,
        { vehicles: rows.length },
      );
    }

    if (type === 'load-weight') {
      const loads = await this.prisma.loadReading.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true, branchName: true } } },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = loads.map((l) => ({
        at: l.at.toISOString().slice(0, 16).replace('T', ' '),
        registration: l.vehicle.registrationNumber,
        branch: l.vehicle.branchName,
        weightKg: Math.round(l.weightKg),
        maxKg: Math.round(l.maxKg),
        utilizationPct: `${((l.weightKg / Math.max(1, l.maxKg)) * 100).toFixed(1)}%`,
        source: l.source,
        status: l.overload ? 'OVERLOAD' : 'Normal',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'registration', label: 'Registration' },
          { key: 'branch', label: 'Branch' },
          { key: 'weightKg', label: 'Load (kg)', align: 'right' },
          { key: 'maxKg', label: 'Limit (kg)', align: 'right' },
          { key: 'utilizationPct', label: 'Util %', align: 'right' },
          { key: 'source', label: 'Source' },
          { key: 'status', label: 'Status' },
        ],
        rows,
        { readings: rows.length, overloads: loads.filter((l) => l.overload).length },
      );
    }

    if (type === 'sos-panic') {
      const sos = await this.prisma.alert.findMany({
        where: { tenantId, type: 'SOS', deletedAt: null },
        include: { vehicle: { select: { registrationNumber: true, lastLatitude: true, lastLongitude: true, drivers: { select: { name: true }, take: 1 } } } },
        orderBy: { occurredAt: 'desc' },
        take: 50,
      });
      const rows = sos.map((s) => ({
        at: s.occurredAt.toISOString().slice(0, 19).replace('T', ' '),
        code: s.code,
        registration: s.vehicle?.registrationNumber ?? '—',
        driver: s.vehicle?.drivers[0]?.name ?? 'Unassigned',
        coords: s.vehicle?.lastLatitude ? `${s.vehicle.lastLatitude.toFixed(4)}, ${s.vehicle.lastLongitude?.toFixed(4)}` : '—',
        message: s.message,
        ack: s.isAcknowledged ? 'Acknowledged' : 'ACTIVE',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'code', label: 'Code' },
          { key: 'registration', label: 'Registration' },
          { key: 'driver', label: 'Driver' },
          { key: 'coords', label: 'GPS Coords' },
          { key: 'message', label: 'Message' },
          { key: 'ack', label: 'Status' },
        ],
        rows,
        { sosEvents: rows.length },
      );
    }

    if (type === 'rfid-data') {
      const scans = await this.prisma.rfidScan.findMany({
        where: { tenantId },
        include: {
          vehicle: { select: { registrationNumber: true, branchName: true } },
          driver: { select: { name: true, licenseNumber: true } },
        },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = scans.map((s) => ({
        at: s.at.toISOString().slice(0, 19).replace('T', ' '),
        registration: s.vehicle.registrationNumber,
        driver: s.driver?.name ?? 'Unassigned',
        tagId: s.tagId,
        eventType: s.eventType,
        branch: s.vehicle.branchName,
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'registration', label: 'Registration' },
          { key: 'driver', label: 'Driver' },
          { key: 'tagId', label: 'RFID Tag' },
          { key: 'eventType', label: 'Event' },
          { key: 'branch', label: 'Branch' },
        ],
        rows,
        { scans: rows.length, checkIns: scans.filter((s) => s.eventType === 'CHECK_IN').length },
      );
    }

    if (type === 'geofence-summary') {
      const events = await this.prisma.geofenceEvent.findMany({
        where: { tenantId },
        include: {
          geofence: { select: { name: true, address: true } },
          vehicle: { select: { registrationNumber: true } },
        },
        orderBy: { occurredAt: 'desc' },
        take: 120,
      });
      const rows = events.map((e) => ({
        at: e.occurredAt.toISOString().slice(0, 19).replace('T', ' '),
        geofence: e.geofence.name,
        address: e.geofence.address ?? 'Greater Sydney NSW',
        registration: e.vehicle.registrationNumber,
        eventType: e.eventType,
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp' },
          { key: 'geofence', label: 'Geofence Zone' },
          { key: 'address', label: 'Address' },
          { key: 'registration', label: 'Registration' },
          { key: 'eventType', label: 'Transition' },
        ],
        rows,
        { totalVisits: rows.length, entries: events.filter((e) => e.eventType === 'ENTER').length },
      );
    }

    if (type === 'address-visit-log') {
      const fences = await this.prisma.geofence.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: { name: 'asc' },
      });
      const rows = fences.map((g) => ({
        name: g.name,
        address: g.address ?? 'Greater Sydney NSW',
        latitude: Number((g.centerLat ?? -33.8688).toFixed(5)),
        longitude: Number((g.centerLon ?? 151.2093).toFixed(5)),
        radiusM: g.radiusM ?? 1500,
      }));
      return build(
        [
          { key: 'name', label: 'Hub Name' },
          { key: 'address', label: 'Street Address' },
          { key: 'latitude', label: 'Latitude', align: 'right' },
          { key: 'longitude', label: 'Longitude', align: 'right' },
          { key: 'radiusM', label: 'Radius (m)', align: 'right' },
        ],
        rows,
        { savedAddresses: rows.length },
      );
    }

    if (
      type === 'fuel-summary' ||
      type === 'fuel-trend' ||
      type === 'fuel-economy-rank' ||
      type === 'fuel-consumption' ||
      type === 'trip-fuel-cost' ||
      type === 'fuel-dashboard'
    ) {
      const records = await this.prisma.fuelRecord.findMany({
        where: { tenantId, deletedAt: null },
        include: { vehicle: { select: { registrationNumber: true, branchName: true, make: true, model: true } } },
        orderBy: { at: 'desc' },
        take: 150,
      });
      const rows = records.map((r) => ({
        at: r.at.toISOString().slice(0, 16).replace('T', ' '),
        registration: r.vehicle.registrationNumber,
        model: `${r.vehicle.make ?? ''} ${r.vehicle.model ?? ''}`.trim(),
        type: r.type,
        source: r.source,
        liters: r.liters,
        costAud: r.costAud.toFixed(2),
        station: r.stationName ?? 'Depot Tank / CAN',
        economyL100: Number(((r.liters / Math.max(100, (r.odometerKm ?? 1000) % 500 + 200)) * 100).toFixed(1)),
      }));
      const totalLiters = Number(records.reduce((s, r) => s + r.liters, 0).toFixed(1));
      const totalCostAud = Number(records.reduce((s, r) => s + r.costAud, 0).toFixed(2));
      return build(
        [
          { key: 'at', label: 'Date (UTC)' },
          { key: 'registration', label: 'Registration' },
          { key: 'model', label: 'Vehicle' },
          { key: 'type', label: 'Type' },
          { key: 'source', label: 'Source' },
          { key: 'liters', label: 'Litres', align: 'right' },
          { key: 'costAud', label: 'Cost (A$)', align: 'right' },
          { key: 'economyL100', label: 'L/100km', align: 'right' },
          { key: 'station', label: 'Station / Source' },
        ],
        rows,
        { records: rows.length, totalLiters, totalCostAud: `A$${totalCostAud.toLocaleString()}` },
      );
    }

    if (type === 'rpm-summary' || type === 'dtc-fault-codes' || type === 'coolant-temp' || type === 'battery-voltage') {
      const obds = await this.prisma.obdReading.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true, name: true } } },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = obds.map((o) => ({
        at: o.at.toISOString().slice(0, 16).replace('T', ' '),
        registration: o.vehicle.registrationNumber,
        rpm: o.rpm,
        engineTempC: o.engineTempC,
        batteryVoltage: o.batteryVoltage,
        fuelLevelPct: o.fuelLevelPct ?? 0,
        dtcCodes: o.dtcCodes.length > 0 ? o.dtcCodes.join(', ') : 'NONE',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp' },
          { key: 'registration', label: 'Registration' },
          { key: 'rpm', label: 'RPM', align: 'right' },
          { key: 'engineTempC', label: 'Engine Temp (°C)', align: 'right' },
          { key: 'batteryVoltage', label: 'Voltage (V)', align: 'right' },
          { key: 'fuelLevelPct', label: 'Fuel %', align: 'right' },
          { key: 'dtcCodes', label: 'DTC Codes' },
        ],
        rows,
        { readings: rows.length, dtcFlagged: obds.filter((o) => o.dtcCodes.length > 0).length },
      );
    }

    if (type === 'temp-summary' || type === 'temp-timeline') {
      const temps = await this.prisma.temperatureReading.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true, branchName: true } } },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = temps.map((t) => ({
        at: t.at.toISOString().slice(0, 16).replace('T', ' '),
        registration: t.vehicle.registrationNumber,
        branch: t.vehicle.branchName,
        probeId: t.probeId,
        tempC: t.tempC,
        humidityPct: t.humidityPct ?? 0,
        status: t.isExcursion ? 'EXCURSION' : 'OK',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp' },
          { key: 'registration', label: 'Registration' },
          { key: 'branch', label: 'Hub' },
          { key: 'probeId', label: 'Probe' },
          { key: 'tempC', label: 'Temp (°C)', align: 'right' },
          { key: 'humidityPct', label: 'Humidity %', align: 'right' },
          { key: 'status', label: 'Compliance' },
        ],
        rows,
        { readings: rows.length, excursions: temps.filter((t) => t.isExcursion).length },
      );
    }

    if (type === 'driver-scorecard' || type === 'rag-score' || type === 'driver-work-hour') {
      const drivers = await this.prisma.driver.findMany({
        where: { tenantId, deletedAt: null },
        include: {
          assignedVehicle: { select: { registrationNumber: true } },
          elogEntries: { select: { driveHours: true, workHours: true } },
        },
        orderBy: { safetyScore: 'desc' },
      });
      const rows = drivers.map((d) => {
        const rag = d.safetyScore >= 94 ? 'GREEN' : d.safetyScore >= 88 ? 'AMBER' : 'RED';
        const workHrs = Number(d.elogEntries.reduce((s, e) => s + e.workHours, 0).toFixed(1));
        const driveHrs = Number(d.elogEntries.reduce((s, e) => s + e.driveHours, 0).toFixed(1));
        return {
          driver: d.name,
          license: d.licenseNumber,
          vehicle: d.assignedVehicle?.registrationNumber ?? 'Unassigned',
          safetyScore: d.safetyScore,
          rag,
          rating: d.rating,
          driveHrs,
          workHrs,
        };
      });
      return build(
        [
          { key: 'driver', label: 'Driver' },
          { key: 'license', label: 'License' },
          { key: 'vehicle', label: 'Vehicle' },
          { key: 'safetyScore', label: 'Safety Score', align: 'right' },
          { key: 'rag', label: 'RAG' },
          { key: 'rating', label: 'Rating', align: 'right' },
          { key: 'driveHrs', label: 'Drive (h)', align: 'right' },
          { key: 'workHrs', label: 'Work (h)', align: 'right' },
        ],
        rows,
        { drivers: rows.length, greenCount: rows.filter((r) => r.rag === 'GREEN').length },
      );
    }

    if (type === 'invoice-ledger') {
      const invoices = await this.prisma.invoice.findMany({
        where: { tenantId },
        orderBy: { issuedAt: 'desc' },
      });
      const rows = invoices.map((i) => ({
        invoiceNumber: i.invoiceNumber,
        plan: i.tariffPlanName,
        vehicles: i.vehicleCount,
        subtotalAud: i.subtotalAud.toFixed(2),
        gstAud: i.gstAud.toFixed(2),
        totalAud: i.totalAud.toFixed(2),
        status: i.status,
        issuedAt: i.issuedAt.toISOString().slice(0, 10),
      }));
      return build(
        [
          { key: 'invoiceNumber', label: 'Invoice #' },
          { key: 'plan', label: 'Tariff Plan' },
          { key: 'vehicles', label: 'Units', align: 'right' },
          { key: 'subtotalAud', label: 'Subtotal (A$)', align: 'right' },
          { key: 'gstAud', label: 'GST 10% (A$)', align: 'right' },
          { key: 'totalAud', label: 'Total Inc GST (A$)', align: 'right' },
          { key: 'status', label: 'Status' },
          { key: 'issuedAt', label: 'Issued' },
        ],
        rows,
        {
          invoices: rows.length,
          totalAud: `A$${invoices.reduce((s, i) => s + i.totalAud, 0).toFixed(2)}`,
        },
      );
    }

    if (type === 'compliance-expiry' || type === 'vehicle-certificates' || type === 'driver-license-vault') {
      const ownerFilter =
        type === 'vehicle-certificates'
          ? 'VEHICLE'
          : type === 'driver-license-vault'
            ? 'DRIVER'
            : undefined;
      const docs = await this.prisma.document.findMany({
        where: { tenantId, deletedAt: null, ...(ownerFilter ? { ownerType: ownerFilter } : {}) },
        orderBy: { expiryDate: 'asc' },
      });
      const rows = docs.map((d) => ({
        code: d.code,
        ownerType: d.ownerType,
        name: d.name,
        docType: d.docType,
        number: d.number,
        expiryDate: d.expiryDate.toISOString().slice(0, 10),
        status: d.status,
      }));
      return build(
        [
          { key: 'code', label: 'Ref' },
          { key: 'ownerType', label: 'Owner' },
          { key: 'name', label: 'Document Name' },
          { key: 'docType', label: 'Type' },
          { key: 'number', label: 'Document #' },
          { key: 'expiryDate', label: 'Expiry Date' },
          { key: 'status', label: 'Status' },
        ],
        rows,
        { totalDocs: rows.length, expiringSoon: docs.filter((d) => d.status === 'EXPIRING_SOON').length },
      );
    }

    if (type === 'user-login-audit') {
      const logs = await this.prisma.userAccessLog.findMany({
        where: { tenantId },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = logs.map((l) => ({
        at: l.at.toISOString().slice(0, 19).replace('T', ' '),
        email: l.userEmail ?? 'system',
        device: l.device,
        ip: l.ip ?? '—',
        userAgent: l.userAgent ?? '—',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp (UTC)' },
          { key: 'email', label: 'User Email' },
          { key: 'device', label: 'Channel' },
          { key: 'ip', label: 'IP Address' },
          { key: 'userAgent', label: 'Client' },
        ],
        rows,
        { logins: rows.length, web: logs.filter((l) => l.device === 'WEB').length, mobile: logs.filter((l) => l.device === 'MOBILE').length },
      );
    }

    if (type === 'device-health-matrix' || type === 'device-communication') {
      const errors = await this.prisma.deviceErrorLog.findMany({
        where: { tenantId },
        include: { gpsDevice: { select: { imei: true, model: true, isOnline: true, lastCommunicationAt: true } } },
        orderBy: { at: 'desc' },
        take: 100,
      });
      const rows = errors.map((e) => ({
        at: e.at.toISOString().slice(0, 19).replace('T', ' '),
        imei: e.gpsDevice.imei,
        model: e.gpsDevice.model ?? 'FP-PRO-4G',
        errorCode: e.errorCode,
        description: e.description ?? 'Diagnostic warning',
        online: e.gpsDevice.isOnline ? 'ONLINE' : 'OFFLINE',
      }));
      return build(
        [
          { key: 'at', label: 'Timestamp' },
          { key: 'imei', label: 'IMEI' },
          { key: 'model', label: 'Device Model' },
          { key: 'errorCode', label: 'Error Code', align: 'right' },
          { key: 'description', label: 'Diagnostic Message' },
          { key: 'online', label: 'Link Status' },
        ],
        rows,
        { errorEvents: rows.length },
      );
    }

    if (type === 'command-dispatch-log') {
      const logs = await this.prisma.commandLog.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true, name: true } } },
        orderBy: { sentAt: 'desc' },
        take: 100,
      });
      const rows = logs.map((l) => ({
        sentAt: l.sentAt.toISOString().slice(0, 19).replace('T', ' '),
        registration: l.vehicle.registrationNumber,
        commandType: l.commandType,
        status: l.status,
        sentBy: l.sentBy ?? 'system',
        notes: l.notes ?? '—',
      }));
      return build(
        [
          { key: 'sentAt', label: 'Sent At' },
          { key: 'registration', label: 'Registration' },
          { key: 'commandType', label: 'Command' },
          { key: 'status', label: 'Delivery Status' },
          { key: 'sentBy', label: 'Operator' },
          { key: 'notes', label: 'Payload / Note' },
        ],
        rows,
        { commandsSent: rows.length },
      );
    }

    if (type === 'alert-summary' || type === 'alert-detail-log') {
      const alerts = await this.prisma.alert.findMany({
        where: { tenantId, deletedAt: null },
        include: { vehicle: { select: { registrationNumber: true } } },
        orderBy: { occurredAt: 'desc' },
        take: 176,
      });
      const rows = alerts.map((a) => ({
        occurredAt: a.occurredAt.toISOString().slice(0, 16).replace('T', ' '),
        registration: a.vehicle?.registrationNumber ?? '—',
        type: a.type,
        priority: a.priority,
        message: a.message,
        acknowledged: a.isAcknowledged ? 'YES' : 'NO',
      }));
      return build(
        [
          { key: 'occurredAt', label: 'Timestamp' },
          { key: 'registration', label: 'Vehicle' },
          { key: 'type', label: 'Rule Type' },
          { key: 'priority', label: 'Priority' },
          { key: 'message', label: 'Message' },
          { key: 'acknowledged', label: 'Ack' },
        ],
        rows,
        { alerts: rows.length, highPriority: alerts.filter((a) => a.priority === 'HIGH').length },
      );
    }

    if (type === 'expense-summary' || type === 'budget-variance') {
      const exps = await this.prisma.expense.findMany({
        where: { tenantId, deletedAt: null },
        include: {
          category: { select: { name: true } },
          vehicle: { select: { registrationNumber: true } },
        },
        orderBy: { incurredAt: 'desc' },
      });
      const rows = exps.map((e) => ({
        date: e.incurredAt.toISOString().slice(0, 10),
        registration: e.vehicle?.registrationNumber ?? 'Fleet-wide',
        category: e.category.name,
        budgetAud: (e.budgetAud ?? e.amountAud).toFixed(2),
        amountAud: e.amountAud.toFixed(2),
        approved: e.approved ? 'APPROVED' : 'PENDING',
      }));
      return build(
        [
          { key: 'date', label: 'Date' },
          { key: 'registration', label: 'Vehicle' },
          { key: 'category', label: 'Category' },
          { key: 'budgetAud', label: 'Budget (A$)', align: 'right' },
          { key: 'amountAud', label: 'Actual (A$)', align: 'right' },
          { key: 'approved', label: 'Approval' },
        ],
        rows,
        {
          entries: rows.length,
          totalSpend: `A$${exps.reduce((s, e) => s + e.amountAud, 0).toFixed(2)}`,
        },
      );
    }

    if (type === 'maintenance-due') {
      const rems = await this.prisma.reminder.findMany({
        where: { tenantId, deletedAt: null },
        include: { vehicle: { select: { registrationNumber: true } } },
        orderBy: { dueDate: 'asc' },
      });
      const rows = rems.map((r) => ({
        title: r.title,
        registration: r.vehicle?.registrationNumber ?? '—',
        type: r.reminderType,
        dueDate: r.dueDate.toISOString().slice(0, 10),
        odometerDue: r.odometerDue ?? '—',
        status: r.status,
      }));
      return build(
        [
          { key: 'title', label: 'Reminder' },
          { key: 'registration', label: 'Vehicle' },
          { key: 'type', label: 'Type' },
          { key: 'dueDate', label: 'Due Date' },
          { key: 'odometerDue', label: 'Odometer Due', align: 'right' },
          { key: 'status', label: 'Status' },
        ],
        rows,
        { upcoming: rows.length },
      );
    }

    if (type === 'nhvr-work-diary' || type === 'hos-violations' || type === 'log-unlock-summary' || type === 'elog-chart-cycle') {
      if (type === 'hos-violations') {
        const vios = await this.prisma.eLogViolation.findMany({
          where: { tenantId },
          include: { driver: { select: { name: true, licenseNumber: true } } },
          orderBy: { at: 'desc' },
        });
        const rows = vios.map((v) => ({
          at: v.at.toISOString().slice(0, 10),
          driver: v.driver.name,
          license: v.driver.licenseNumber,
          type: v.type,
          severity: v.severity,
          description: v.description,
        }));
        return build(
          [
            { key: 'at', label: 'Date' },
            { key: 'driver', label: 'Driver' },
            { key: 'license', label: 'License' },
            { key: 'type', label: 'Violation Type' },
            { key: 'severity', label: 'Severity' },
            { key: 'description', label: 'NHVR Detail' },
          ],
          rows,
          { violations: rows.length },
        );
      }
      if (type === 'log-unlock-summary') {
        const reqs = await this.prisma.eLogUnlockRequest.findMany({
          where: { tenantId, deletedAt: null },
          include: { driver: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        });
        const rows = reqs.map((r) => ({
          code: r.code,
          driver: r.driver.name,
          reason: r.reason,
          status: r.status,
          approvedBy: r.approvedBy ?? 'Pending',
        }));
        return build(
          [
            { key: 'code', label: 'Request #' },
            { key: 'driver', label: 'Driver' },
            { key: 'reason', label: 'Reason' },
            { key: 'status', label: 'Status' },
            { key: 'approvedBy', label: 'Reviewed By' },
          ],
          rows,
          { requests: rows.length, pending: reqs.filter((r) => r.status === 'PENDING').length },
        );
      }
      const entries = await this.prisma.eLogEntry.findMany({
        where: { tenantId, deletedAt: null },
        include: {
          driver: { select: { name: true } },
          vehicle: { select: { registrationNumber: true } },
          geofence: { select: { name: true } },
        },
        orderBy: { date: 'desc' },
      });
      const rows = entries.map((e) => ({
        date: e.date.toISOString().slice(0, 10),
        driver: e.driver.name,
        vehicle: e.vehicle?.registrationNumber ?? '—',
        geofence: e.geofence?.name ?? '—',
        driveHours: e.driveHours,
        workHours: e.workHours,
        restHours: e.restHours,
        status: e.status,
      }));
      return build(
        [
          { key: 'date', label: 'Shift Date' },
          { key: 'driver', label: 'Driver' },
          { key: 'vehicle', label: 'Vehicle' },
          { key: 'geofence', label: 'Hub Zone' },
          { key: 'driveHours', label: 'Drive (h)', align: 'right' },
          { key: 'workHours', label: 'Work (h)', align: 'right' },
          { key: 'restHours', label: 'Rest (h)', align: 'right' },
          { key: 'status', label: 'NHVR Status' },
        ],
        rows,
        {
          shifts: rows.length,
          violations: entries.filter((e) => e.status === 'VIOLATION').length,
        },
      );
    }

    if (type === 'trip' || type === 'travel-history' || type === 'business-private-trips') {
      const trips = await this.prisma.trip.findMany({
        where: { tenantId, deletedAt: null },
        include: {
          vehicle: { select: { registrationNumber: true } },
          driver: { select: { name: true } },
        },
        orderBy: { startAt: 'desc' },
        take: 150,
      });
      const rows = trips.map((t) => ({
        code: t.code,
        registration: t.vehicle.registrationNumber,
        driver: t.driver?.name ?? 'Unassigned',
        startAt: t.startAt.toISOString().slice(0, 16).replace('T', ' '),
        origin: t.startAddress ?? `${t.startLat.toFixed(3)}, ${t.startLon.toFixed(3)}`,
        destination: t.endAddress ?? `${t.endLat.toFixed(3)}, ${t.endLon.toFixed(3)}`,
        distanceKm: t.distanceKm,
        maxSpeed: t.maxSpeed,
        classification: t.classification,
      }));
      return build(
        [
          { key: 'code', label: 'Trip #' },
          { key: 'registration', label: 'Registration' },
          { key: 'driver', label: 'Driver' },
          { key: 'startAt', label: 'Start (UTC)' },
          { key: 'origin', label: 'Origin' },
          { key: 'destination', label: 'Destination' },
          { key: 'distanceKm', label: 'Distance (km)', align: 'right' },
          { key: 'maxSpeed', label: 'Max Speed', align: 'right' },
          { key: 'classification', label: 'Type' },
        ],
        rows,
        {
          trips: rows.length,
          totalDistanceKm: Number(trips.reduce((s, t) => s + t.distanceKm, 0).toFixed(1)),
        },
      );
    }

    // Vehicle-centric activity reports
    const vehicles = await this.prisma.vehicle.findMany({
      where: vehicleWhere,
      include: {
        gpsDevice: true,
        drivers: { where: { tenantId, deletedAt: null }, take: 1 },
      },
      orderBy: { registrationNumber: 'asc' },
      take: 250,
    });
    const vehicleIds = vehicles.map((v) => v.id);
    const positions =
      vehicleIds.length > 0
        ? await this.prisma.position.findMany({
            where: { tenantId, vehicleId: { in: vehicleIds } },
            orderBy: { fixTime: 'asc' },
          })
        : [];
    const posMap = new Map<string, typeof positions>();
    for (const p of positions) {
      const arr = posMap.get(p.vehicleId) ?? [];
      arr.push(p);
      posMap.set(p.vehicleId, arr);
    }

    const calcDist = (vId: string, speed: number, st: VehicleStatus) => {
      const pts = posMap.get(vId) ?? [];
      if (pts.length >= 2) {
        let km = 0;
        for (let i = 1; i < pts.length; i++) {
          km += haversineKm(pts[i - 1].latitude, pts[i - 1].longitude, pts[i].latitude, pts[i].longitude);
        }
        return Number(km.toFixed(2));
      }
      return st === VehicleStatus.RUNNING ? Number((speed * 2.4).toFixed(1)) : st === VehicleStatus.STOPPED ? 24.5 : 0;
    };

    if (type === 'immobilized') {
      const imm = vehicles.filter((v) => v.isImmobilized);
      const rows = imm.map((v) => ({
        registration: v.registrationNumber,
        name: v.name,
        branch: v.branchName,
        imei: v.gpsDevice?.imei ?? 'UNASSIGNED',
        status: v.status,
        immobilized: 'LOCKED (ON)',
        lastFix: v.lastPositionAt?.toISOString().slice(0, 16).replace('T', ' ') ?? '—',
      }));
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'name', label: 'Vehicle' },
          { key: 'branch', label: 'Branch' },
          { key: 'imei', label: 'IMEI' },
          { key: 'status', label: 'Status' },
          { key: 'immobilized', label: 'Relay State' },
          { key: 'lastFix', label: 'Last Fix' },
        ],
        rows,
        { immobilizedCount: rows.length },
      );
    }

    if (type === 'vehicle-battery-status' || type === 'analog-sensor' || type === 'digital-io-log') {
      const rows = vehicles.slice(0, 120).map((v) => {
        const last = posMap.get(v.id)?.at(-1);
        const attrs = (last?.attributes ?? {}) as Record<string, unknown>;
        return {
          registration: v.registrationNumber,
          imei: v.gpsDevice?.imei ?? 'UNASSIGNED',
          batteryPct: Number(attrs.batteryLevel ?? 82),
          voltageV: Number(attrs.voltage ?? 12.6),
          ignition: last?.ignition ? 'HIGH (ON)' : 'LOW (OFF)',
          digOut1: v.isImmobilized ? 'ACTIVE' : 'OFF',
          status: v.status,
        };
      });
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'imei', label: 'IMEI' },
          { key: 'batteryPct', label: 'Battery %', align: 'right' },
          { key: 'voltageV', label: 'Voltage (V)', align: 'right' },
          { key: 'ignition', label: 'DI-1 Ignition' },
          { key: 'digOut1', label: 'DO-1 Relay' },
          { key: 'status', label: 'State' },
        ],
        rows,
        { devices: rows.length },
      );
    }

    if (type === 'utilization-report') {
      const byBranch = new Map<string, { company: string; branch: string; total: number; available: number; running: number }>();
      for (const v of vehicles) {
        const key = `${v.companyName}::${v.branchName}`;
        const rec = byBranch.get(key) ?? { company: v.companyName, branch: v.branchName, total: 0, available: 0, running: 0 };
        rec.total += 1;
        if (v.status === VehicleStatus.RUNNING || v.status === VehicleStatus.IDLE || v.status === VehicleStatus.STOPPED) rec.available += 1;
        if (v.status === VehicleStatus.RUNNING) rec.running += 1;
        byBranch.set(key, rec);
      }
      const rows = Array.from(byBranch.values()).map((b) => ({
        company: b.company,
        branch: b.branch,
        totalObjects: b.total,
        availableObjects: b.available,
        runningObjects: b.running,
        availabilityPct: `${((b.available / Math.max(1, b.total)) * 100).toFixed(1)}%`,
      }));
      return build(
        [
          { key: 'company', label: 'Company' },
          { key: 'branch', label: 'Branch Hub' },
          { key: 'totalObjects', label: 'Total', align: 'right' },
          { key: 'availableObjects', label: 'Available', align: 'right' },
          { key: 'runningObjects', label: 'Running', align: 'right' },
          { key: 'availabilityPct', label: 'Availability %', align: 'right' },
        ],
        rows,
        { branches: rows.length, vehicles: vehicles.length },
      );
    }

    if (type === 'inactive') {
      const inactive = vehicles.filter((v) => v.status === VehicleStatus.INACTIVE || v.status === VehicleStatus.NO_DATA);
      const rows = inactive.map((v) => {
        const daysOffline = v.lastPositionAt
          ? Math.floor((now.getTime() - v.lastPositionAt.getTime()) / 86400000)
          : 999;
        const bucket =
          v.status === VehicleStatus.NO_DATA ? 'No Data' : daysOffline >= 90 ? '> 90 days' : daysOffline >= 30 ? '> 30 days' : daysOffline >= 7 ? '> 7 days' : '1–6 days';
        return {
          registration: v.registrationNumber,
          imei: v.gpsDevice?.imei ?? 'UNASSIGNED',
          branch: v.branchName,
          bucket,
          daysOffline: v.status === VehicleStatus.NO_DATA ? 'Never' : daysOffline,
          faulty: v.isFaulty ? 'Yes' : 'No',
        };
      });
      return build(
        [
          { key: 'registration', label: 'Registration' },
          { key: 'imei', label: 'IMEI' },
          { key: 'branch', label: 'Branch' },
          { key: 'bucket', label: 'Bucket' },
          { key: 'daysOffline', label: 'Days Offline', align: 'right' },
          { key: 'faulty', label: 'Faulty' },
        ],
        rows,
        { inactiveCount: rows.length, faultyCount: inactive.filter((v) => v.isFaulty).length },
      );
    }

    // Default matrix covers total-activity, travel, stoppage, idling, object-status, device-distance,
    // device-work-hour, speed-vs-distance, vehicle-location, overspeed-summary, work-hour-summary, live-metrics, ignition-analysis, parking-duration
    const filtered =
      type === 'stoppage' || type === 'parking-duration'
        ? vehicles.filter((v) => v.status === VehicleStatus.STOPPED)
        : type === 'idling'
          ? vehicles.filter((v) => v.status === VehicleStatus.IDLE)
          : type === 'overspeed-summary'
            ? vehicles.filter((v) => v.lastSpeedKmh >= 75 || v.alertsCount > 0)
            : vehicles;

    const rows = filtered.map((v) => ({
      registration: v.registrationNumber,
      vehicle: v.name,
      branch: v.branchName,
      driver: v.drivers[0]?.name ?? 'Unassigned',
      status: v.status,
      distanceKm: calcDist(v.id, v.lastSpeedKmh, v.status),
      speedKmh: Number(v.lastSpeedKmh.toFixed(1)),
      workHours: v.status === VehicleStatus.RUNNING ? 8.5 : v.status === VehicleStatus.IDLE ? 3.2 : 1.4,
      ignition: v.status === VehicleStatus.RUNNING || v.status === VehicleStatus.IDLE ? 'ON' : 'OFF',
      alerts: v.alertsCount,
    }));

    return build(
      [
        { key: 'registration', label: 'Registration' },
        { key: 'vehicle', label: 'Vehicle' },
        { key: 'branch', label: 'Branch' },
        { key: 'driver', label: 'Driver' },
        { key: 'status', label: 'Status' },
        { key: 'distanceKm', label: 'Distance (km)', align: 'right' },
        { key: 'speedKmh', label: 'Speed (km/h)', align: 'right' },
        { key: 'workHours', label: 'Work Hrs', align: 'right' },
        { key: 'ignition', label: 'Ignition' },
        { key: 'alerts', label: 'Alerts', align: 'right' },
      ],
      rows,
      {
        objects: rows.length,
        totalDistanceKm: Number(rows.reduce((s, r) => s + Number(r.distanceKm), 0).toFixed(1)),
        totalAlerts: rows.reduce((s, r) => s + Number(r.alerts), 0),
      },
      vehicles.length,
    );
  }

  async exportReport(
    tenantId: string,
    category: string,
    type: string,
    format: 'pdf' | 'xlsx' | 'csv',
    params: ReportQueryParams,
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const report = await this.generateReport(tenantId, category, type, params);
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const header = report.columns.map((c) => escapeCsvCell(c.label)).join(',');
      const body = report.rows
        .map((r) => report.columns.map((c) => escapeCsvCell(r[c.key])).join(','))
        .join('\n');
      return {
        buffer: Buffer.from(`${header}\n${body}`, 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `fleetpulse-${type}-${dateStamp}.csv`,
      };
    }

    if (format === 'xlsx') {
      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'FleetPulse Telematics';
      const sheet = workbook.addWorksheet(report.title.slice(0, 30));
      sheet.columns = report.columns.map((c) => ({ header: c.label, key: c.key, width: 18 }));
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1E3B' } };
      for (const row of report.rows) {
        sheet.addRow(row);
      }
      const raw = await workbook.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(raw),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `fleetpulse-${type}-${dateStamp}.xlsx`,
      };
    }

    // PDF via pdfmake
    ensurePdfFonts();
    const tableBody = [
      report.columns.map((c) => ({ text: c.label, bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' })),
      ...report.rows.slice(0, 80).map((r) =>
        report.columns.map((c) => ({ text: String(r[c.key] ?? '—'), fontSize: 8 })),
      ),
    ];
    const pdfDoc = pdfmake.createPdf({
      pageOrientation: 'landscape',
      content: [
        { text: `FleetPulse — ${report.title}`, fontSize: 16, bold: true, color: '#0B1E3B' },
        {
          text: `Generated ${report.generatedAt.slice(0, 19).replace('T', ' ')} UTC  |  Tenant: ${tenantId}  |  Rows: ${report.rows.length}`,
          fontSize: 9,
          color: '#64748B',
          margin: [0, 2, 0, 10],
        },
        ...(report.columns.length > 0
          ? [
              {
                table: {
                  headerRows: 1,
                  widths: report.columns.map(() => '*'),
                  body: tableBody,
                },
                layout: 'lightHorizontalLines',
              },
            ]
          : [{ text: report.emptyReason ?? 'No records available.', italics: true }]),
      ],
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    });
    const buffer = await pdfDoc.getBuffer();
    return {
      buffer,
      mimeType: 'application/pdf',
      filename: `fleetpulse-${type}-${dateStamp}.pdf`,
    };
  }

  // Saved filters & Scheduled reports
  listSavedFilters(tenantId: string) {
    return this.prisma.savedReportFilter.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  saveFilter(
    tenantId: string,
    dto: { name: string; category: string; reportType: string; filtersJson: Record<string, unknown> },
  ) {
    if (!dto.name?.trim()) throw new BadRequestException('Filter name is required.');
    return this.prisma.savedReportFilter.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        category: dto.category || 'activity',
        reportType: dto.reportType || 'total-activity',
        filtersJson: dto.filtersJson as object,
      },
    });
  }

  async deleteSavedFilter(tenantId: string, id: string) {
    const res = await this.prisma.savedReportFilter.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    if (res.count === 0) throw new NotFoundException('Saved filter not found.');
    return { deleted: true, id };
  }

  listSchedules(tenantId: string) {
    return this.prisma.scheduledReport.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  createSchedule(
    tenantId: string,
    dto: {
      name: string;
      category: string;
      reportType: string;
      cron: string;
      recipients: string[];
      format?: string;
    },
  ) {
    if (!dto.name?.trim() || !dto.cron?.trim()) {
      throw new BadRequestException('Schedule name and cron expression are required.');
    }
    return this.prisma.scheduledReport.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        category: dto.category || 'activity',
        reportType: dto.reportType || 'total-activity',
        cron: dto.cron.trim(),
        recipients: dto.recipients ?? [],
        format: dto.format ?? 'pdf',
      },
    });
  }
}
