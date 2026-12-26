import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import ExcelJS from 'exceljs';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import pdfmake from 'pdfmake';
import type { AuthenticatedUser } from '../common/tenant.decorator.js';
import {
  assertEnumValue,
  assertNonEmptyString,
  assertNonNegativeNumber,
  assertOptionalDate,
  assertOptionalString,
  assertPositiveNumber,
  parsePagination,
} from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CALIBRATION_STATUSES,
  FUEL_APPROVE_ROLES,
  FUEL_CALIBRATE_ROLES,
  FUEL_FORMULAS,
  FUEL_RECORD_TYPES,
  FUEL_REPORT_TYPES,
  FUEL_SENSOR_TYPES,
  FUEL_SOURCES,
  FUEL_TYPES,
  FUEL_VOID_ROLES,
  FUEL_WRITE_ROLES,
  PAYMENT_METHODS,
  SENSOR_HEALTH_STATUSES,
  type CreateFuelAdjustmentDto,
  type CreateFuelRecordDto,
  type CreateFuelSensorDto,
  type CreateFuelSensorReadingDto,
  type FuelRecordListQuery,
  type ReviewFuelAdjustmentDto,
  type UpdateFuelRecordDto,
  type VoidFuelRecordDto,
} from './fuel.dto.js';

let fuelPdfFontsReady = false;
function ensureFuelPdfFonts() {
  if (fuelPdfFontsReady) return;
  const fontsDir = resolve(import.meta.dirname, '../../node_modules/pdfmake/fonts/Roboto');
  pdfmake.addFonts({
    Roboto: {
      normal: resolve(fontsDir, 'Roboto-Regular.ttf'),
      bold: resolve(fontsDir, 'Roboto-Medium.ttf'),
      italics: resolve(fontsDir, 'Roboto-Italic.ttf'),
      bolditalics: resolve(fontsDir, 'Roboto-MediumItalic.ttf'),
    },
  });
  fuelPdfFontsReady = true;
}

@Injectable()
export class FuelService {
  constructor(private readonly prisma: PrismaService) {}

  private assertRole(user: AuthenticatedUser | undefined, allowed: string[], action: string): void {
    if (!user) {
      if (process.env.NODE_ENV === 'production') {
        throw new ForbiddenException(`Authentication required for ${action}.`);
      }
      return;
    }
    if (!allowed.includes(user.role.toUpperCase())) {
      throw new ForbiddenException(`Role "${user.role}" does not have permission for ${action}.`);
    }
  }

  private actorEmail(user?: AuthenticatedUser): string {
    return user?.email ?? 'dev-operator@fleetpulse.local';
  }

  async listLegacy(tenantId: string, vehicleId?: string, type?: string) {
    const res = await this.listRecords(tenantId, {
      vehicleId,
      type,
      page: '1',
      pageSize: '200',
    });
    return {
      tenantId,
      count: res.total,
      totalLiters: res.summary.totalLiters,
      totalCostAud: res.summary.totalCostAud,
      records: res.records,
    };
  }

  async getOptions(tenantId: string) {
    const [vehicles, drivers, sensors] = await Promise.all([
      this.prisma.vehicle.findMany({
        where: { tenantId, deletedAt: null },
        select: {
          id: true,
          registrationNumber: true,
          name: true,
          branchName: true,
          isEv: true,
          fuelType: true,
          tankCapacityL: true,
          odometerKm: true,
        },
        orderBy: { registrationNumber: 'asc' },
        take: 1000,
      }),
      this.prisma.driver.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true, name: true, licenseNumber: true },
        orderBy: { name: 'asc' },
        take: 200,
      }),
      this.prisma.fuelSensor.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true, sensorCode: true, vehicleId: true, sensorType: true, tankCapacityL: true },
        orderBy: { sensorCode: 'asc' },
      }),
    ]);
    return {
      vehicles,
      nonEvVehicles: vehicles.filter((v) => !v.isEv),
      drivers,
      sensors,
      fuelTypes: FUEL_TYPES,
      recordTypes: FUEL_RECORD_TYPES,
      sources: FUEL_SOURCES,
      paymentMethods: PAYMENT_METHODS,
      sensorTypes: FUEL_SENSOR_TYPES,
    };
  }

  async listRecords(tenantId: string, query: FuelRecordListQuery) {
    const { page, pageSize, skip } = parsePagination(query.page, query.pageSize, 25, 200);
    const fromDate = assertOptionalDate(query.from, 'from');
    const toDate = assertOptionalDate(query.to, 'to');
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);

    const includeVoided = query.includeVoided === 'true';
    const search = query.search?.trim();

    const where = {
      tenantId,
      deletedAt: null,
      ...(includeVoided ? {} : { voidedAt: null }),
      ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
      ...(query.driverId ? { driverId: query.driverId } : {}),
      ...(query.fuelType ? { fuelType: query.fuelType.toUpperCase() } : {}),
      ...(query.type ? { type: query.type.toUpperCase() } : {}),
      ...(query.source ? { source: query.source.toUpperCase() } : {}),
      ...(fromDate || toDate
        ? {
            at: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' as const } },
              { stationName: { contains: search, mode: 'insensitive' as const } },
              { notes: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { registrationNumber: { contains: search, mode: 'insensitive' as const } } },
              { driver: { name: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, records, agg] = await Promise.all([
      this.prisma.fuelRecord.count({ where }),
      this.prisma.fuelRecord.findMany({
        where,
        include: {
          vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true, isEv: true } },
          driver: { select: { id: true, name: true } },
        },
        orderBy: { at: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.fuelRecord.aggregate({
        where,
        _sum: { liters: true, costAud: true },
        _count: { _all: true },
      }),
    ]);

    const totalLiters = Number((agg._sum.liters ?? 0).toFixed(2));
    const totalCostAud = Number((agg._sum.costAud ?? 0).toFixed(2));
    const avgUnitPrice = totalLiters > 0 ? Number((totalCostAud / totalLiters).toFixed(3)) : null;

    return {
      tenantId,
      page,
      pageSize,
      total,
      summary: {
        count: agg._count._all,
        totalLiters,
        totalCostAud,
        avgUnitPrice,
      },
      records,
    };
  }

  async getRecordDetail(tenantId: string, id: string) {
    const record = await this.prisma.fuelRecord.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true, isEv: true, odometerKm: true } },
        driver: { select: { id: true, name: true, licenseNumber: true } },
        adjustments: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!record) {
      throw new NotFoundException('Fuel record not found.');
    }
    const auditHistory = await this.prisma.auditLog.findMany({
      where: { tenantId, entity: 'FuelRecord', entityId: record.id },
      orderBy: { at: 'desc' },
      take: 30,
    });
    return { record, auditHistory };
  }

  async createRecord(
    tenantId: string,
    body: CreateFuelRecordDto,
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_WRITE_ROLES, 'creating fuel records');

    const vehicleId = assertNonEmptyString(body.vehicleId, 'vehicleId', 128);
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true, isEv: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found for this tenant.');

    const driverId = assertOptionalString(body.driverId, 'driverId', 128);
    if (driverId) {
      const driver = await this.prisma.driver.findFirst({
        where: { id: driverId, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (!driver) throw new BadRequestException('Selected driver does not belong to this tenant.');
    }

    const liters = assertPositiveNumber(body.liters, 'liters', 5000);
    const type = assertEnumValue(body.type, 'type', FUEL_RECORD_TYPES, 'REFILL');
    const fuelType = assertEnumValue(body.fuelType, 'fuelType', FUEL_TYPES, 'DIESEL');
    const source = assertEnumValue(body.source, 'source', FUEL_SOURCES, 'MANUAL');
    const paymentMethodRaw = assertOptionalString(body.paymentMethod, 'paymentMethod', 40);
    const paymentMethod = paymentMethodRaw
      ? assertEnumValue(paymentMethodRaw, 'paymentMethod', PAYMENT_METHODS)
      : null;

    const rawCost = body.costAud !== undefined ? assertNonNegativeNumber(body.costAud, 'costAud', 100000) : undefined;
    const rawUnitPrice = body.unitPrice !== undefined ? assertNonNegativeNumber(body.unitPrice, 'unitPrice', 50) : undefined;

    let costAud: number;
    let unitPrice: number;
    if (rawCost === undefined && rawUnitPrice !== undefined) {
      unitPrice = rawUnitPrice;
      costAud = Number((liters * rawUnitPrice).toFixed(2));
    } else if (rawCost !== undefined && rawUnitPrice === undefined) {
      costAud = rawCost;
      unitPrice = Number((rawCost / liters).toFixed(3));
    } else if (rawCost !== undefined && rawUnitPrice !== undefined) {
      costAud = rawCost;
      unitPrice = rawUnitPrice;
    } else {
      costAud = 0;
      unitPrice = 0;
    }

    const odometerKm =
      body.odometerKm !== undefined && body.odometerKm !== null
        ? assertNonNegativeNumber(body.odometerKm, 'odometerKm', 5_000_000)
        : null;
    const at = assertOptionalDate(body.at, 'at') ?? new Date();

    // Duplicate detection within ±10 minutes for same vehicle & ±1L
    const windowStart = new Date(at.getTime() - 10 * 60_000);
    const windowEnd = new Date(at.getTime() + 10 * 60_000);
    const potentialDuplicate = await this.prisma.fuelRecord.findFirst({
      where: {
        tenantId,
        vehicleId: vehicle.id,
        voidedAt: null,
        deletedAt: null,
        at: { gte: windowStart, lte: windowEnd },
        liters: { gte: liters - 1, lte: liters + 1 },
      },
      select: { id: true, code: true, at: true, liters: true, costAud: true },
    });

    if (potentialDuplicate && !body.allowDuplicate) {
      return {
        created: false,
        duplicateDetected: true,
        warning: `Potential duplicate refuelling (${potentialDuplicate.code}, ${potentialDuplicate.liters}L) within 10 minutes. Re-submit with allowDuplicate=true to save.`,
        existingRecord: potentialDuplicate,
      };
    }

    const record = await this.prisma.fuelRecord.create({
      data: {
        tenantId,
        code: `FUEL-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: vehicle.id,
        driverId: driverId ?? null,
        liters,
        costAud,
        unitPrice,
        type,
        fuelType,
        unit: assertOptionalString(body.unit, 'unit', 16) ?? 'L',
        source,
        paymentMethod,
        odometerKm,
        stationName: assertOptionalString(body.stationName, 'stationName', 160) ?? null,
        receiptUrl: assertOptionalString(body.receiptUrl, 'receiptUrl', 500) ?? null,
        notes: assertOptionalString(body.notes, 'notes', 1000) ?? null,
        isFullTank: body.isFullTank ?? true,
        createdBy: this.actorEmail(user),
        at,
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true, isEv: true } },
        driver: { select: { id: true, name: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: type === 'REFILL' ? 'FUEL_REFILL_CREATED' : 'FUEL_RECORD_CREATED',
        entity: 'FuelRecord',
        entityId: record.id,
        meta: {
          code: record.code,
          vehicle: vehicle.registrationNumber,
          liters: record.liters,
          unitPrice: record.unitPrice,
          costAud: record.costAud,
          fuelType: record.fuelType,
          source: record.source,
          duplicateOverride: Boolean(potentialDuplicate && body.allowDuplicate),
        },
      },
    });

    return {
      created: true,
      duplicateDetected: false,
      record,
    };
  }

  async updateRecord(
    tenantId: string,
    id: string,
    body: UpdateFuelRecordDto,
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_WRITE_ROLES, 'editing fuel records');

    const existing = await this.prisma.fuelRecord.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Fuel record not found.');
    if (existing.voidedAt) {
      throw new BadRequestException('Voided fuel records cannot be edited. Create a new record instead.');
    }

    const driverId = body.driverId !== undefined ? assertOptionalString(body.driverId, 'driverId', 128) : undefined;
    if (driverId) {
      const driver = await this.prisma.driver.findFirst({
        where: { id: driverId, tenantId, deletedAt: null },
        select: { id: true },
      });
      if (!driver) throw new BadRequestException('Driver not found for this tenant.');
    }

    const nextLiters = body.liters !== undefined ? assertPositiveNumber(body.liters, 'liters', 5000) : existing.liters;
    const nextUnitPrice =
      body.unitPrice !== undefined
        ? assertNonNegativeNumber(body.unitPrice, 'unitPrice', 50)
        : body.costAud !== undefined
          ? Number((assertNonNegativeNumber(body.costAud, 'costAud', 100000) / nextLiters).toFixed(3))
          : existing.unitPrice;
    const nextCostAud =
      body.costAud !== undefined
        ? assertNonNegativeNumber(body.costAud, 'costAud', 100000)
        : body.unitPrice !== undefined
          ? Number((nextLiters * nextUnitPrice!).toFixed(2))
          : existing.costAud;

    const updated = await this.prisma.fuelRecord.update({
      where: { id: existing.id },
      data: {
        ...(driverId !== undefined ? { driverId } : {}),
        liters: nextLiters,
        costAud: nextCostAud,
        unitPrice: nextUnitPrice,
        ...(body.type ? { type: assertEnumValue(body.type, 'type', FUEL_RECORD_TYPES) } : {}),
        ...(body.fuelType ? { fuelType: assertEnumValue(body.fuelType, 'fuelType', FUEL_TYPES) } : {}),
        ...(body.source ? { source: assertEnumValue(body.source, 'source', FUEL_SOURCES) } : {}),
        ...(body.paymentMethod !== undefined
          ? {
              paymentMethod: body.paymentMethod
                ? assertEnumValue(body.paymentMethod, 'paymentMethod', PAYMENT_METHODS)
                : null,
            }
          : {}),
        ...(body.odometerKm !== undefined
          ? {
              odometerKm:
                body.odometerKm === null ? null : assertNonNegativeNumber(body.odometerKm, 'odometerKm', 5_000_000),
            }
          : {}),
        ...(body.stationName !== undefined ? { stationName: assertOptionalString(body.stationName, 'stationName', 160) ?? null } : {}),
        ...(body.receiptUrl !== undefined ? { receiptUrl: assertOptionalString(body.receiptUrl, 'receiptUrl', 500) ?? null } : {}),
        ...(body.notes !== undefined ? { notes: assertOptionalString(body.notes, 'notes', 1000) ?? null } : {}),
        ...(body.isFullTank !== undefined ? { isFullTank: Boolean(body.isFullTank) } : {}),
        updatedBy: this.actorEmail(user),
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true, isEv: true } },
        driver: { select: { id: true, name: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: 'FUEL_RECORD_UPDATED',
        entity: 'FuelRecord',
        entityId: existing.id,
        meta: {
          reason: body.reason?.trim() || 'Operator update',
          before: { liters: existing.liters, costAud: existing.costAud, unitPrice: existing.unitPrice, fuelType: existing.fuelType, type: existing.type },
          after: { liters: updated.liters, costAud: updated.costAud, unitPrice: updated.unitPrice, fuelType: updated.fuelType, type: updated.type },
        },
      },
    });

    const agg = await this.prisma.fuelRecord.aggregate({
      where: { tenantId, deletedAt: null, voidedAt: null },
      _sum: { liters: true, costAud: true },
      _count: { _all: true },
    });
    return {
      record: updated,
      recomputedTotals: {
        count: agg._count._all,
        totalLiters: Number((agg._sum.liters ?? 0).toFixed(2)),
        totalCostAud: Number((agg._sum.costAud ?? 0).toFixed(2)),
      },
    };
  }

  async voidRecord(
    tenantId: string,
    id: string,
    body: VoidFuelRecordDto,
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_VOID_ROLES, 'voiding fuel records');
    const reason = assertNonEmptyString(body.reason, 'reason', 500);

    const existing = await this.prisma.fuelRecord.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Fuel record not found.');
    if (existing.voidedAt) throw new BadRequestException('Fuel record is already voided.');

    const voided = await this.prisma.fuelRecord.update({
      where: { id: existing.id },
      data: {
        voidedAt: new Date(),
        voidedBy: this.actorEmail(user),
        voidReason: reason,
        updatedBy: this.actorEmail(user),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: 'FUEL_RECORD_VOIDED',
        entity: 'FuelRecord',
        entityId: existing.id,
        meta: { code: existing.code, liters: existing.liters, costAud: existing.costAud, reason },
      },
    });

    return { voided: true, record: voided };
  }

  latestForVehicle(tenantId: string, vehicleId: string) {
    return this.prisma.fuelRecord.findFirst({
      where: { tenantId, vehicleId, deletedAt: null, voidedAt: null },
      orderBy: { at: 'desc' },
    });
  }

  historyForVehicle(tenantId: string, vehicleId: string) {
    return this.prisma.fuelRecord.findMany({
      where: { tenantId, vehicleId, deletedAt: null, voidedAt: null },
      orderBy: { at: 'asc' },
      take: 100,
    });
  }

  async getDashboard(tenantId: string, filters: { from?: string; to?: string; vehicleId?: string }) {
    const [recordsRes, consumption, economy, alerts, pendingAdjustments] = await Promise.all([
      this.listRecords(tenantId, {
        from: filters.from,
        to: filters.to,
        vehicleId: filters.vehicleId,
        page: '1',
        pageSize: '200',
      }),
      this.getConsumption(tenantId, filters),
      this.getEconomy(tenantId, filters),
      this.getFuelAlerts(tenantId),
      this.prisma.fuelAdjustment.count({ where: { tenantId, status: 'PENDING' } }),
    ]);

    const trends = await this.getTrends(tenantId, {
      granularity: 'daily',
      from: filters.from,
      to: filters.to,
      vehicleId: filters.vehicleId,
    });

    const vehicleCostMap = new Map<string, { vehicle: string; costAud: number; liters: number }>();
    for (const r of recordsRes.records) {
      const key = r.vehicle.registrationNumber;
      const cur = vehicleCostMap.get(key) ?? { vehicle: key, costAud: 0, liters: 0 };
      cur.costAud = Number((cur.costAud + r.costAud).toFixed(2));
      cur.liters = Number((cur.liters + r.liters).toFixed(2));
      vehicleCostMap.set(key, cur);
    }
    const vehicleCostCompare = [...vehicleCostMap.values()]
      .sort((a, b) => b.costAud - a.costAud)
      .slice(0, 10);

    return {
      tenantId,
      kpis: {
        totalSpendAud: recordsRes.summary.totalCostAud,
        totalPurchasedL: recordsRes.summary.totalLiters,
        estimatedConsumptionL: consumption.summary.estimatedLiters,
        measuredSensorConsumptionL: consumption.summary.measuredSensorLiters,
        avgUnitPrice: recordsRes.summary.avgUnitPrice,
        avgEconomyKmPerL: economy.summary.avgKmPerLiter,
        avgLitersPer100Km: economy.summary.avgLitersPer100Km,
        anomalyCount: alerts.summary.total,
        pendingAdjustments,
        recordCount: recordsRes.summary.count,
      },
      recentRefills: recordsRes.records.filter((r) => r.type === 'REFILL').slice(0, 8),
      trendSeries: trends.series.slice(-14),
      vehicleCostCompare,
      formulas: FUEL_FORMULAS,
    };
  }

  async getConsumption(
    tenantId: string,
    filters: { from?: string; to?: string; vehicleId?: string; driverId?: string },
  ) {
    const fromDate = assertOptionalDate(filters.from, 'from');
    const toDate = assertOptionalDate(filters.to, 'to');
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);
    const dateFilter =
      fromDate || toDate
        ? { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) }
        : undefined;

    const [records, sensorReadings, trips] = await Promise.all([
      this.prisma.fuelRecord.findMany({
        where: {
          tenantId,
          deletedAt: null,
          voidedAt: null,
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(filters.driverId ? { driverId: filters.driverId } : {}),
          ...(dateFilter ? { at: dateFilter } : {}),
        },
        include: {
          vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true } },
          driver: { select: { id: true, name: true } },
        },
        orderBy: { at: 'asc' },
      }),
      this.prisma.fuelSensorReading.findMany({
        where: {
          tenantId,
          quality: 'VALID',
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(dateFilter ? { recordedAt: dateFilter } : {}),
        },
        orderBy: [{ vehicleId: 'asc' }, { recordedAt: 'asc' }],
      }),
      this.prisma.trip.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(dateFilter ? { startAt: dateFilter } : {}),
        },
        select: { vehicleId: true, distanceKm: true },
      }),
    ]);

    // Sum trip distance per vehicle
    const distByVehicle = new Map<string, number>();
    for (const t of trips) {
      distByVehicle.set(t.vehicleId, (distByVehicle.get(t.vehicleId) ?? 0) + (t.distanceKm ?? 0));
    }

    // Measured sensor drops per vehicle (only positive consumption drops between consecutive VALID samples)
    const sensorDropByVehicle = new Map<string, number>();
    const prevReading = new Map<string, number>();
    for (const sr of sensorReadings) {
      const vol = sr.volumeL ?? 0;
      const last = prevReading.get(sr.sensorId);
      if (last !== undefined && vol < last) {
        const drop = last - vol;
        // Ignore single-step drops > 25L without verification (handled as potential anomaly alert)
        if (drop <= 25) {
          sensorDropByVehicle.set(
            sr.vehicleId,
            Number(((sensorDropByVehicle.get(sr.vehicleId) ?? 0) + drop).toFixed(2)),
          );
        }
      }
      prevReading.set(sr.sensorId, vol);
    }

    const byVehicle = new Map<
      string,
      {
        vehicleId: string;
        registrationNumber: string;
        branchName: string;
        estimatedLiters: number;
        measuredSensorLiters: number;
        costAud: number;
        distanceKm: number;
        costPerKm: number | null;
        dataSource: 'MEASURED_SENSOR' | 'ESTIMATED_REFILL';
        anomalyFlag: boolean;
      }
    >();

    const byDriver = new Map<string, { driverId: string; driverName: string; liters: number; costAud: number; records: number }>();

    let totalEstimated = 0;
    let totalCost = 0;
    for (const r of records) {
      totalEstimated += r.liters;
      totalCost += r.costAud;

      const vEntry = byVehicle.get(r.vehicleId) ?? {
        vehicleId: r.vehicleId,
        registrationNumber: r.vehicle.registrationNumber,
        branchName: r.vehicle.branchName,
        estimatedLiters: 0,
        measuredSensorLiters: sensorDropByVehicle.get(r.vehicleId) ?? 0,
        costAud: 0,
        distanceKm: Number((distByVehicle.get(r.vehicleId) ?? 0).toFixed(1)),
        costPerKm: null,
        dataSource: sensorDropByVehicle.has(r.vehicleId) ? 'MEASURED_SENSOR' : 'ESTIMATED_REFILL',
        anomalyFlag: false,
      };
      vEntry.estimatedLiters = Number((vEntry.estimatedLiters + r.liters).toFixed(2));
      vEntry.costAud = Number((vEntry.costAud + r.costAud).toFixed(2));
      vEntry.costPerKm = vEntry.distanceKm > 0 ? Number((vEntry.costAud / vEntry.distanceKm).toFixed(3)) : null;
      vEntry.anomalyFlag =
        vEntry.measuredSensorLiters > 0 &&
        Math.abs(vEntry.estimatedLiters - vEntry.measuredSensorLiters) / Math.max(vEntry.estimatedLiters, 1) > 0.35;
      byVehicle.set(r.vehicleId, vEntry);

      const dKey = r.driver?.id ?? 'unassigned';
      const dEntry = byDriver.get(dKey) ?? {
        driverId: dKey,
        driverName: r.driver?.name ?? 'Unassigned',
        liters: 0,
        costAud: 0,
        records: 0,
      };
      dEntry.liters = Number((dEntry.liters + r.liters).toFixed(2));
      dEntry.costAud = Number((dEntry.costAud + r.costAud).toFixed(2));
      dEntry.records += 1;
      byDriver.set(dKey, dEntry);
    }

    const totalMeasured = Number(
      [...sensorDropByVehicle.values()].reduce((s, x) => s + x, 0).toFixed(2),
    );

    return {
      tenantId,
      summary: {
        estimatedLiters: Number(totalEstimated.toFixed(2)),
        measuredSensorLiters: totalMeasured,
        totalCostAud: Number(totalCost.toFixed(2)),
        vehiclesWithSensors: sensorDropByVehicle.size,
      },
      byVehicle: [...byVehicle.values()].sort((a, b) => b.estimatedLiters - a.estimatedLiters),
      byDriver: [...byDriver.values()].sort((a, b) => b.liters - a.liters),
      note: 'Estimated consumption is derived from non-voided fuel transactions. Measured sensor consumption is derived strictly from consecutive VALID hardware FuelSensorReading volume drops.',
      formulas: FUEL_FORMULAS,
    };
  }

  async listSensors(tenantId: string, vehicleId?: string) {
    const sensors = await this.prisma.fuelSensor.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(vehicleId ? { vehicleId } : {}),
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true } },
        _count: { select: { readings: true } },
      },
      orderBy: { sensorCode: 'asc' },
    });
    const summary = {
      total: sensors.length,
      healthy: sensors.filter((s) => s.healthStatus === 'HEALTHY').length,
      degraded: sensors.filter((s) => s.healthStatus === 'DEGRADED').length,
      error: sensors.filter((s) => s.healthStatus === 'ERROR' || s.healthStatus === 'OFFLINE').length,
      calibrationDue: sensors.filter((s) => s.calibrationStatus === 'DUE' || s.calibrationStatus === 'ERROR').length,
    };
    return { tenantId, summary, sensors };
  }

  async createSensor(tenantId: string, body: CreateFuelSensorDto, user?: AuthenticatedUser) {
    this.assertRole(user, FUEL_CALIBRATE_ROLES, 'registering fuel sensors');
    const vehicleId = assertNonEmptyString(body.vehicleId, 'vehicleId', 128);
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId, deletedAt: null } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const sensorCode = assertNonEmptyString(body.sensorCode, 'sensorCode', 64).toUpperCase();
    const sensorType = assertEnumValue(body.sensorType, 'sensorType', FUEL_SENSOR_TYPES, 'CAPACITIVE');
    const tankCapacityL =
      body.tankCapacityL !== undefined
        ? assertPositiveNumber(body.tankCapacityL, 'tankCapacityL', 5000)
        : (vehicle.tankCapacityL ?? 80);

    const sensor = await this.prisma.fuelSensor.create({
      data: {
        tenantId,
        vehicleId: vehicle.id,
        sensorCode,
        sensorType,
        tankCapacityL,
        unit: assertOptionalString(body.unit, 'unit', 16) ?? 'L',
        calibrationStatus: 'CALIBRATED',
        calibratedAt: new Date(),
        healthStatus: 'HEALTHY',
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: 'FUEL_SENSOR_CREATED',
        entity: 'FuelSensor',
        entityId: sensor.id,
        meta: { sensorCode, sensorType, tankCapacityL },
      },
    });
    return sensor;
  }

  async updateSensorCalibration(
    tenantId: string,
    id: string,
    body: { calibrationStatus?: string; healthStatus?: string; errorMessage?: string | null },
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_CALIBRATE_ROLES, 'calibrating fuel sensors');
    const sensor = await this.prisma.fuelSensor.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sensor) throw new NotFoundException('Fuel sensor not found.');

    const calibrationStatus = body.calibrationStatus
      ? assertEnumValue(body.calibrationStatus, 'calibrationStatus', CALIBRATION_STATUSES)
      : sensor.calibrationStatus;
    const healthStatus = body.healthStatus
      ? assertEnumValue(body.healthStatus, 'healthStatus', SENSOR_HEALTH_STATUSES)
      : sensor.healthStatus;

    const updated = await this.prisma.fuelSensor.update({
      where: { id: sensor.id },
      data: {
        calibrationStatus,
        healthStatus,
        errorMessage: body.errorMessage !== undefined ? body.errorMessage : sensor.errorMessage,
        ...(calibrationStatus === 'CALIBRATED' ? { calibratedAt: new Date() } : {}),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: 'FUEL_SENSOR_CALIBRATED',
        entity: 'FuelSensor',
        entityId: sensor.id,
        meta: {
          before: { calibrationStatus: sensor.calibrationStatus, healthStatus: sensor.healthStatus },
          after: { calibrationStatus: updated.calibrationStatus, healthStatus: updated.healthStatus },
        },
      },
    });
    return updated;
  }

  async getSensorReadings(tenantId: string, sensorId: string) {
    const sensor = await this.prisma.fuelSensor.findFirst({
      where: { id: sensorId, tenantId, deletedAt: null },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
    });
    if (!sensor) throw new NotFoundException('Fuel sensor not found.');
    const readings = await this.prisma.fuelSensorReading.findMany({
      where: { tenantId, sensorId: sensor.id },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    });
    return { sensor, readings };
  }

  async recordSensorReading(tenantId: string, body: CreateFuelSensorReadingDto) {
    const sensorId = assertNonEmptyString(body.sensorId, 'sensorId', 128);
    const sensor = await this.prisma.fuelSensor.findFirst({
      where: { id: sensorId, tenantId, deletedAt: null },
    });
    if (!sensor) throw new NotFoundException('Fuel sensor not found.');

    const levelPct = Number(body.levelPct);
    if (!Number.isFinite(levelPct)) {
      throw new BadRequestException('levelPct must be a valid number.');
    }

    const volumeL =
      body.volumeL !== undefined && Number.isFinite(Number(body.volumeL))
        ? Number(body.volumeL)
        : Number(((sensor.tankCapacityL * Math.max(0, Math.min(100, levelPct))) / 100).toFixed(2));
    const recordedAt = assertOptionalDate(body.recordedAt, 'recordedAt') ?? new Date();

    // Determine quality without ever discarding or altering raw value
    let quality: 'VALID' | 'OUTLIER' | 'ERROR' = 'VALID';
    if (levelPct < 0 || levelPct > 100) {
      quality = 'ERROR';
    } else if (sensor.lastLevelPct != null && sensor.lastLevelPct - levelPct > 20) {
      quality = 'OUTLIER';
    }

    // Immutable raw insert
    const reading = await this.prisma.fuelSensorReading.create({
      data: {
        tenantId,
        sensorId: sensor.id,
        vehicleId: sensor.vehicleId,
        levelPct,
        volumeL,
        rawValue: body.rawValue !== undefined ? Number(body.rawValue) : null,
        quality,
        source: assertEnumValue(body.source, 'source', FUEL_SOURCES, 'CAN'),
        recordedAt,
      },
    });

    await this.prisma.fuelSensor.update({
      where: { id: sensor.id },
      data: {
        lastReadingAt: recordedAt,
        lastLevelPct: levelPct,
        lastVolumeL: volumeL,
        healthStatus: quality === 'ERROR' ? 'ERROR' : quality === 'OUTLIER' ? 'DEGRADED' : 'HEALTHY',
        errorMessage:
          quality === 'ERROR'
            ? `Out-of-range reading received (${levelPct}%)`
            : quality === 'OUTLIER'
              ? `Potential rapid fuel level drop detected (${sensor.lastLevelPct}% → ${levelPct}%)`
              : null,
      },
    });

    return { reading, quality };
  }

  async listAdjustments(tenantId: string, status?: string, vehicleId?: string) {
    const adjustments = await this.prisma.fuelAdjustment.findMany({
      where: {
        tenantId,
        ...(status ? { status: status.toUpperCase() } : {}),
        ...(vehicleId ? { vehicleId } : {}),
      },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true } },
        fuelRecord: { select: { id: true, code: true, liters: true, costAud: true, at: true } },
        sensor: { select: { id: true, sensorCode: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const summary = {
      total: adjustments.length,
      pending: adjustments.filter((a) => a.status === 'PENDING').length,
      approved: adjustments.filter((a) => a.status === 'APPROVED').length,
      rejected: adjustments.filter((a) => a.status === 'REJECTED').length,
    };
    return { tenantId, summary, adjustments };
  }

  async createAdjustment(
    tenantId: string,
    body: CreateFuelAdjustmentDto,
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_WRITE_ROLES, 'creating fuel adjustments');
    const vehicleId = assertNonEmptyString(body.vehicleId, 'vehicleId', 128);
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId, deletedAt: null } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const previousReading = assertNonNegativeNumber(body.previousReading, 'previousReading', 10000);
    const correctedReading = assertNonNegativeNumber(body.correctedReading, 'correctedReading', 10000);
    const reason = assertNonEmptyString(body.reason, 'reason', 1000);
    const targetDate = assertOptionalDate(body.targetDate, 'targetDate') ?? new Date();

    if (body.fuelRecordId) {
      const rec = await this.prisma.fuelRecord.findFirst({ where: { id: body.fuelRecordId, tenantId } });
      if (!rec) throw new BadRequestException('Linked fuelRecordId does not belong to this tenant.');
    }

    // Raw FuelRecord / FuelSensorReading is NEVER overwritten by an adjustment.
    const adjustment = await this.prisma.fuelAdjustment.create({
      data: {
        tenantId,
        code: `FADJ-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: vehicle.id,
        fuelRecordId: body.fuelRecordId ?? null,
        sensorId: body.sensorId ?? null,
        targetDate,
        previousReading,
        correctedReading,
        unit: assertOptionalString(body.unit, 'unit', 16) ?? 'L',
        delta: Number((correctedReading - previousReading).toFixed(2)),
        reason,
        evidenceUrl: assertOptionalString(body.evidenceUrl, 'evidenceUrl', 500) ?? null,
        status: 'PENDING',
        requestedBy: this.actorEmail(user),
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: 'FUEL_ADJUSTMENT_REQUESTED',
        entity: 'FuelAdjustment',
        entityId: adjustment.id,
        meta: { code: adjustment.code, previousReading, correctedReading, delta: adjustment.delta, reason },
      },
    });

    return adjustment;
  }

  async reviewAdjustment(
    tenantId: string,
    id: string,
    body: ReviewFuelAdjustmentDto,
    user?: AuthenticatedUser,
  ) {
    this.assertRole(user, FUEL_APPROVE_ROLES, 'reviewing fuel adjustments');
    const decision = assertEnumValue(body.decision, 'decision', ['APPROVED', 'REJECTED'] as const);
    const existing = await this.prisma.fuelAdjustment.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Fuel adjustment not found.');
    if (existing.status !== 'PENDING') {
      throw new BadRequestException(`Adjustment is already ${existing.status}.`);
    }

    const updated = await this.prisma.fuelAdjustment.update({
      where: { id: existing.id },
      data: {
        status: decision,
        reviewedBy: this.actorEmail(user),
        reviewedAt: new Date(),
        reviewNote: assertOptionalString(body.reviewNote, 'reviewNote', 500) ?? null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
        userEmail: this.actorEmail(user),
        action: `FUEL_ADJUSTMENT_${decision}`,
        entity: 'FuelAdjustment',
        entityId: existing.id,
        meta: {
          code: existing.code,
          delta: existing.delta,
          reviewNote: updated.reviewNote,
          rawPreserved: true,
        },
      },
    });

    return updated;
  }

  async getTrends(
    tenantId: string,
    filters: { granularity?: string; from?: string; to?: string; vehicleId?: string },
  ) {
    const granularity = assertEnumValue(
      filters.granularity,
      'granularity',
      ['DAILY', 'WEEKLY', 'MONTHLY'] as const,
      'DAILY',
    );
    const fromDate = assertOptionalDate(filters.from, 'from');
    const toDate = assertOptionalDate(filters.to, 'to');
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);

    const records = await this.prisma.fuelRecord.findMany({
      where: {
        tenantId,
        deletedAt: null,
        voidedAt: null,
        ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
        ...(fromDate || toDate
          ? { at: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } }
          : {}),
      },
      orderBy: { at: 'asc' },
    });

    const buckets = new Map<string, { period: string; liters: number; costAud: number; refills: number }>();
    for (const r of records) {
      const iso = r.at.toISOString();
      let bucketKey = iso.slice(0, 10);
      if (granularity === 'MONTHLY') {
        bucketKey = iso.slice(0, 7);
      } else if (granularity === 'WEEKLY') {
        const d = new Date(r.at);
        const day = d.getUTCDay();
        d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
        bucketKey = d.toISOString().slice(0, 10);
      }
      const cur = buckets.get(bucketKey) ?? { period: bucketKey, liters: 0, costAud: 0, refills: 0 };
      cur.liters = Number((cur.liters + r.liters).toFixed(2));
      cur.costAud = Number((cur.costAud + r.costAud).toFixed(2));
      cur.refills += r.type === 'REFILL' ? 1 : 0;
      buckets.set(bucketKey, cur);
    }

    return {
      tenantId,
      granularity,
      series: [...buckets.values()].sort((a, b) => a.period.localeCompare(b.period)),
      formulas: FUEL_FORMULAS,
    };
  }

  async getEconomy(tenantId: string, filters: { from?: string; to?: string; vehicleId?: string }) {
    const fromDate = assertOptionalDate(filters.from, 'from');
    const toDate = assertOptionalDate(filters.to, 'to');
    if (toDate) toDate.setUTCHours(23, 59, 59, 999);
    const dateFilter =
      fromDate || toDate
        ? { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) }
        : undefined;

    const [records, trips] = await Promise.all([
      this.prisma.fuelRecord.findMany({
        where: {
          tenantId,
          deletedAt: null,
          voidedAt: null,
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(dateFilter ? { at: dateFilter } : {}),
        },
        include: {
          vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true } },
          driver: { select: { id: true, name: true } },
        },
        orderBy: { at: 'asc' },
      }),
      this.prisma.trip.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
          ...(dateFilter ? { startAt: dateFilter } : {}),
        },
        select: { vehicleId: true, driverId: true, distanceKm: true },
      }),
    ]);

    const tripDistByVehicle = new Map<string, number>();
    const tripDistByDriver = new Map<string, number>();
    for (const t of trips) {
      tripDistByVehicle.set(t.vehicleId, (tripDistByVehicle.get(t.vehicleId) ?? 0) + (t.distanceKm ?? 0));
      if (t.driverId) {
        tripDistByDriver.set(t.driverId, (tripDistByDriver.get(t.driverId) ?? 0) + (t.distanceKm ?? 0));
      }
    }

    const vAgg = new Map<
      string,
      {
        vehicleId: string;
        registrationNumber: string;
        branchName: string;
        totalLiters: number;
        totalCostAud: number;
        minOdo: number | null;
        maxOdo: number | null;
      }
    >();
    const dAgg = new Map<string, { driverId: string; driverName: string; totalLiters: number; totalCostAud: number }>();

    for (const r of records) {
      const entry = vAgg.get(r.vehicleId) ?? {
        vehicleId: r.vehicleId,
        registrationNumber: r.vehicle.registrationNumber,
        branchName: r.vehicle.branchName,
        totalLiters: 0,
        totalCostAud: 0,
        minOdo: null,
        maxOdo: null,
      };
      entry.totalLiters = Number((entry.totalLiters + r.liters).toFixed(2));
      entry.totalCostAud = Number((entry.totalCostAud + r.costAud).toFixed(2));
      if (r.odometerKm != null) {
        entry.minOdo = entry.minOdo === null ? r.odometerKm : Math.min(entry.minOdo, r.odometerKm);
        entry.maxOdo = entry.maxOdo === null ? r.odometerKm : Math.max(entry.maxOdo, r.odometerKm);
      }
      vAgg.set(r.vehicleId, entry);

      if (r.driver) {
        const dEntry = dAgg.get(r.driver.id) ?? {
          driverId: r.driver.id,
          driverName: r.driver.name,
          totalLiters: 0,
          totalCostAud: 0,
        };
        dEntry.totalLiters = Number((dEntry.totalLiters + r.liters).toFixed(2));
        dEntry.totalCostAud = Number((dEntry.totalCostAud + r.costAud).toFixed(2));
        dAgg.set(r.driver.id, dEntry);
      }
    }

    const vehicles = [...vAgg.values()].map((v) => {
      const odoDelta = v.minOdo !== null && v.maxOdo !== null && v.maxOdo > v.minOdo ? v.maxOdo - v.minOdo : 0;
      const tripKm = tripDistByVehicle.get(v.vehicleId) ?? 0;
      const distanceKm = odoDelta > 0 ? odoDelta : tripKm;
      const distanceSource = odoDelta > 0 ? 'ODOMETER' : tripKm > 0 ? 'TRIP_TELEMETRY' : 'MISSING';
      return {
        vehicleId: v.vehicleId,
        registrationNumber: v.registrationNumber,
        branchName: v.branchName,
        totalLiters: v.totalLiters,
        totalCostAud: v.totalCostAud,
        distanceKm: Number(distanceKm.toFixed(1)),
        distanceSource,
        kmPerLiter: distanceKm > 0 && v.totalLiters > 0 ? Number((distanceKm / v.totalLiters).toFixed(2)) : null,
        litersPer100Km: distanceKm > 0 ? Number(((v.totalLiters / distanceKm) * 100).toFixed(2)) : null,
        costPerKm: distanceKm > 0 ? Number((v.totalCostAud / distanceKm).toFixed(3)) : null,
      };
    });

    const drivers = [...dAgg.values()].map((d) => {
      const distanceKm = tripDistByDriver.get(d.driverId) ?? 0;
      return {
        ...d,
        distanceKm: Number(distanceKm.toFixed(1)),
        kmPerLiter: distanceKm > 0 && d.totalLiters > 0 ? Number((distanceKm / d.totalLiters).toFixed(2)) : null,
        litersPer100Km: distanceKm > 0 ? Number(((d.totalLiters / distanceKm) * 100).toFixed(2)) : null,
        costPerKm: distanceKm > 0 ? Number((d.totalCostAud / distanceKm).toFixed(3)) : null,
      };
    });

    const validVehicles = vehicles.filter((v) => v.kmPerLiter !== null);
    const totalDist = validVehicles.reduce((s, v) => s + v.distanceKm, 0);
    const totalLit = validVehicles.reduce((s, v) => s + v.totalLiters, 0);
    const totalCost = validVehicles.reduce((s, v) => s + v.totalCostAud, 0);

    return {
      tenantId,
      summary: {
        vehiclesEvaluated: vehicles.length,
        vehiclesWithDistance: validVehicles.length,
        missingDistanceCount: vehicles.length - validVehicles.length,
        avgKmPerLiter: totalLit > 0 && totalDist > 0 ? Number((totalDist / totalLit).toFixed(2)) : null,
        avgLitersPer100Km: totalDist > 0 ? Number(((totalLit / totalDist) * 100).toFixed(2)) : null,
        avgCostPerKm: totalDist > 0 ? Number((totalCost / totalDist).toFixed(3)) : null,
      },
      vehicles: vehicles.sort((a, b) => (b.kmPerLiter ?? -1) - (a.kmPerLiter ?? -1)),
      drivers: drivers.sort((a, b) => (b.kmPerLiter ?? -1) - (a.kmPerLiter ?? -1)),
      formulas: FUEL_FORMULAS,
    };
  }

  async getFuelAlerts(tenantId: string) {
    const [outliers, sensors, lowSensors] = await Promise.all([
      this.prisma.fuelSensorReading.findMany({
        where: { tenantId, quality: { in: ['OUTLIER', 'ERROR'] } },
        include: {
          sensor: { select: { sensorCode: true, tankCapacityL: true } },
          vehicle: { select: { registrationNumber: true, name: true, branchName: true } },
        },
        orderBy: { recordedAt: 'desc' },
        take: 40,
      }),
      this.prisma.fuelSensor.findMany({
        where: { tenantId, deletedAt: null, healthStatus: { in: ['ERROR', 'DEGRADED', 'OFFLINE'] } },
        include: { vehicle: { select: { registrationNumber: true, name: true } } },
      }),
      this.prisma.fuelSensor.findMany({
        where: { tenantId, deletedAt: null, lastLevelPct: { lt: 25 } },
        include: { vehicle: { select: { registrationNumber: true, name: true } } },
      }),
    ]);

    const items: Array<{
      id: string;
      category: string;
      severity: 'HIGH' | 'MEDIUM' | 'LOW';
      vehicle: string;
      sensorCode: string;
      message: string;
      disclaimer: string;
      at: string;
    }> = [];

    for (const o of outliers) {
      items.push({
        id: `reading-${o.id}`,
        category: o.quality === 'ERROR' ? 'SENSOR_FAILURE' : 'POTENTIAL_FUEL_DROP_ANOMALY',
        severity: o.quality === 'ERROR' ? 'HIGH' : 'MEDIUM',
        vehicle: o.vehicle.registrationNumber,
        sensorCode: o.sensor.sensorCode,
        message:
          o.quality === 'ERROR'
            ? `Sensor reading error (${o.levelPct}%) recorded on ${o.sensor.sensorCode}.`
            : `Potential unusual fuel drop detected (${o.levelPct}% / ${o.volumeL ?? '?'}L). Verify slope parking, calibration, and refuelling log.`,
        disclaimer: 'Potential anomaly — not confirmed theft. Manual verification required.',
        at: o.recordedAt.toISOString(),
      });
    }

    for (const s of sensors) {
      items.push({
        id: `sensor-${s.id}`,
        category: s.healthStatus === 'ERROR' ? 'SENSOR_FAILURE' : 'SENSOR_DEGRADED',
        severity: s.healthStatus === 'ERROR' ? 'HIGH' : 'LOW',
        vehicle: s.vehicle.registrationNumber,
        sensorCode: s.sensorCode,
        message: s.errorMessage ?? `Sensor ${s.sensorCode} health status: ${s.healthStatus}.`,
        disclaimer: 'Hardware diagnostic notice — check wiring and calibration.',
        at: (s.lastReadingAt ?? s.updatedAt).toISOString(),
      });
    }

    for (const ls of lowSensors) {
      items.push({
        id: `low-${ls.id}`,
        category: 'LOW_FUEL',
        severity: (ls.lastLevelPct ?? 0) < 15 ? 'HIGH' : 'LOW',
        vehicle: ls.vehicle.registrationNumber,
        sensorCode: ls.sensorCode,
        message: `Low fuel level (${ls.lastLevelPct?.toFixed(1)}% / ${ls.lastVolumeL?.toFixed(1) ?? '?'}L remaining).`,
        disclaimer: 'Sensor telemetry advisory.',
        at: (ls.lastReadingAt ?? ls.updatedAt).toISOString(),
      });
    }

    return {
      tenantId,
      summary: {
        total: items.length,
        high: items.filter((i) => i.severity === 'HIGH').length,
        medium: items.filter((i) => i.severity === 'MEDIUM').length,
        low: items.filter((i) => i.severity === 'LOW').length,
      },
      items: items.sort((a, b) => b.at.localeCompare(a.at)),
    };
  }

  async getReport(
    tenantId: string,
    reportTypeRaw: string,
    filters: { from?: string; to?: string; vehicleId?: string },
  ): Promise<{
    reportType: string;
    title: string;
    formula: string;
    unit: string;
    dataSource: string;
    columns: Array<{ key: string; label: string }>;
    rows: Array<Record<string, string | number | null>>;
    totals: Record<string, string | number | null>;
  }> {
    const type = assertEnumValue(reportTypeRaw, 'reportType', FUEL_REPORT_TYPES, undefined, 'lower');
    if (type === 'transactions' || type === 'refuelling' || type === 'cost') {
      const res = await this.listRecords(tenantId, {
        ...filters,
        type: type === 'refuelling' ? 'REFILL' : undefined,
        page: '1',
        pageSize: '200',
      });
      return {
        reportType: type,
        title:
          type === 'transactions'
            ? 'Fuel Transaction Report'
            : type === 'refuelling'
              ? 'Refuelling Report'
              : 'Fuel Cost Report',
        formula: type === 'cost' ? FUEL_FORMULAS.totalExpenditure : FUEL_FORMULAS.unitPrice,
        unit: 'L / AUD',
        dataSource: 'FuelRecord (non-voided ledger)',
        columns: [
          { key: 'code', label: 'Code' },
          { key: 'at', label: 'Date' },
          { key: 'vehicle', label: 'Vehicle' },
          { key: 'driver', label: 'Driver' },
          { key: 'fuelType', label: 'Fuel Type' },
          { key: 'liters', label: 'Quantity (L)' },
          { key: 'unitPrice', label: 'Unit Price (A$)' },
          { key: 'costAud', label: 'Total (A$)' },
          { key: 'station', label: 'Station' },
        ],
        rows: res.records.map((r) => ({
          code: r.code,
          at: r.at.toISOString().slice(0, 16).replace('T', ' '),
          vehicle: r.vehicle.registrationNumber,
          driver: r.driver?.name ?? '—',
          fuelType: r.fuelType,
          liters: r.liters,
          unitPrice: r.unitPrice ?? 0,
          costAud: r.costAud,
          station: r.stationName ?? r.source,
        })),
        totals: res.summary,
      };
    }

    if (type === 'consumption') {
      const data = await this.getConsumption(tenantId, filters);
      return {
        reportType: type,
        title: 'Fuel Consumption Report',
        formula: `${FUEL_FORMULAS.estimatedConsumption} vs ${FUEL_FORMULAS.measuredSensorConsumption}`,
        unit: 'L / km / AUD',
        dataSource: 'FuelRecord (estimated) + VALID FuelSensorReading (measured)',
        columns: [
          { key: 'vehicle', label: 'Vehicle' },
          { key: 'branch', label: 'Branch' },
          { key: 'estimatedL', label: 'Estimated (L)' },
          { key: 'sensorL', label: 'Sensor Measured (L)' },
          { key: 'distanceKm', label: 'Distance (km)' },
          { key: 'costAud', label: 'Cost (A$)' },
          { key: 'costPerKm', label: 'Cost/km (A$)' },
          { key: 'dataSource', label: 'Source' },
        ],
        rows: data.byVehicle.map((v) => ({
          vehicle: v.registrationNumber,
          branch: v.branchName,
          estimatedL: v.estimatedLiters,
          sensorL: v.measuredSensorLiters,
          distanceKm: v.distanceKm,
          costAud: v.costAud,
          costPerKm: v.costPerKm ?? 'N/A',
          dataSource: v.dataSource,
        })),
        totals: data.summary,
      };
    }

    if (type === 'economy') {
      const data = await this.getEconomy(tenantId, filters);
      return {
        reportType: type,
        title: 'Fuel Economy Report',
        formula: `${FUEL_FORMULAS.kmPerLiter} | ${FUEL_FORMULAS.litersPer100Km}`,
        unit: 'km/L · L/100km · A$/km',
        dataSource: 'FuelRecord + Odometer/Trip Telemetry',
        columns: [
          { key: 'vehicle', label: 'Vehicle' },
          { key: 'liters', label: 'Total (L)' },
          { key: 'distanceKm', label: 'Distance (km)' },
          { key: 'distanceSource', label: 'Dist Source' },
          { key: 'kmPerLiter', label: 'km/L' },
          { key: 'lPer100Km', label: 'L/100km' },
          { key: 'costPerKm', label: 'A$/km' },
        ],
        rows: data.vehicles.map((v) => ({
          vehicle: v.registrationNumber,
          liters: v.totalLiters,
          distanceKm: v.distanceKm,
          distanceSource: v.distanceSource,
          kmPerLiter: v.kmPerLiter ?? 'N/A',
          lPer100Km: v.litersPer100Km ?? 'N/A',
          costPerKm: v.costPerKm ?? 'N/A',
        })),
        totals: data.summary,
      };
    }

    const adj = await this.listAdjustments(tenantId, undefined, filters.vehicleId);
    return {
      reportType: 'adjustments',
      title: 'Fuel Adjustment Report',
      formula: 'delta = correctedReading - previousReading (raw records preserved)',
      unit: 'L',
      dataSource: 'FuelAdjustment (approval-gated audit table)',
      columns: [
        { key: 'code', label: 'Code' },
        { key: 'vehicle', label: 'Vehicle' },
        { key: 'previous', label: 'Previous (L)' },
        { key: 'corrected', label: 'Corrected (L)' },
        { key: 'delta', label: 'Delta (L)' },
        { key: 'status', label: 'Status' },
        { key: 'reason', label: 'Reason' },
      ],
      rows: adj.adjustments.map((a) => ({
        code: a.code,
        vehicle: a.vehicle.registrationNumber,
        previous: a.previousReading,
        corrected: a.correctedReading,
        delta: a.delta,
        status: a.status,
        reason: a.reason,
      })),
      totals: adj.summary,
    };
  }

  async exportReport(
    tenantId: string,
    reportType: string,
    formatRaw: string,
    filters: { from?: string; to?: string; vehicleId?: string },
  ) {
    const format = assertEnumValue(formatRaw, 'format', ['CSV', 'XLSX', 'PDF'] as const, 'CSV');
    const report = await this.getReport(tenantId, reportType, filters);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'CSV') {
      const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = report.columns.map((c) => esc(c.label)).join(',');
      const lines = report.rows.map((r) => report.columns.map((c) => esc(r[c.key])).join(','));
      return {
        buffer: Buffer.from([header, ...lines].join('\n'), 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        filename: `fleetpulse-fuel-${report.reportType}-${stamp}.csv`,
      };
    }

    if (format === 'XLSX') {
      const wb = new ExcelJS.Workbook();
      wb.creator = 'FleetPulse Telematics';
      const sheet = wb.addWorksheet(report.title.slice(0, 30));
      sheet.columns = report.columns.map((c) => ({ header: c.label, key: c.key, width: 18 }));
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1E3B' } };
      for (const row of report.rows) sheet.addRow(row);
      const raw = await wb.xlsx.writeBuffer();
      return {
        buffer: Buffer.from(raw),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: `fleetpulse-fuel-${report.reportType}-${stamp}.xlsx`,
      };
    }

    ensureFuelPdfFonts();
    const pdfDoc = pdfmake.createPdf({
      pageOrientation: 'landscape',
      content: [
        { text: `FleetPulse — ${report.title}`, fontSize: 16, bold: true, color: '#0B1E3B' },
        { text: `Source: ${report.dataSource}  |  Units: ${report.unit}  |  Rows: ${report.rows.length}`, fontSize: 9, color: '#475569', margin: [0, 2, 0, 8] },
        { text: `Formula: ${report.formula}`, fontSize: 8, italics: true, color: '#64748B', margin: [0, 0, 0, 10] },
        {
          table: {
            headerRows: 1,
            widths: report.columns.map(() => '*'),
            body: [
              report.columns.map((c) => ({ text: c.label, bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' })),
              ...report.rows.slice(0, 80).map((r) => report.columns.map((c) => ({ text: String(r[c.key] ?? '—'), fontSize: 8 }))),
            ],
          },
          layout: 'lightHorizontalLines',
        },
      ],
      defaultStyle: { font: 'Roboto', fontSize: 9 },
    });
    return {
      buffer: await pdfDoc.getBuffer(),
      mimeType: 'application/pdf',
      filename: `fleetpulse-fuel-${report.reportType}-${stamp}.pdf`,
    };
  }
}
