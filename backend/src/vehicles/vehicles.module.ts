import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Module,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type {
  CostBasedOn,
  EngineWorkHourMode,
  PermitType,
  Prisma,
  SensorArrayMode,
  SensorConnectionType,
  SensorReadingType,
  SpeedDetectionSource,
  VehicleCategory,
} from '@prisma/client';
import type { Response } from 'express';
import QRCode from 'qrcode';
import { Roles } from '../auth/jwt-auth.guard.js';
import { isResellerOrAbove } from '../auth/roles.js';
import { maskImei, parseValidImei } from '../common/imei.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import {
  assertNonEmptyString,
  assertOptionalString,
  parsePagination,
} from '../common/validation.js';
import { DeviceOnboardingModule } from '../device-onboarding/device-onboarding.module.js';
import { AU_CARRIERS, DeviceOnboardingService } from '../device-onboarding/device-onboarding.service.js';
import { DashboardModule } from '../dashboard/dashboard.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ServerAddressService } from './server-address.service.js';
import { TrackingWorkspaceController } from './tracking-workspace.controller.js';
import { ViewModeController, ViewModeService } from './view-mode.service.js';
import {
  SensorCatalogController,
  ShiftsController,
  VehicleGroupsController,
  VehicleSensorsController,
  resolveAuditUserId,
} from './workspace-sub.controllers.js';

function maskTail(val?: string | null): string | null {
  if (!val || val === 'UNASSIGNED') return null;
  const trimmed = val.trim();
  return trimmed.length > 6 ? `••••${trimmed.slice(-4)}` : '••••';
}

function toOptDate(val: unknown): Date | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  if (typeof val !== 'string' && typeof val !== 'number' && !(val instanceof Date)) {
    throw new BadRequestException('Invalid date value.');
  }
  const d = val instanceof Date ? val : new Date(val);
  if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid date value: ${val instanceof Date ? 'invalid' : String(val)}`);
  return d;
}

function toOptNum(val: unknown, label: string, min = -Infinity, max = Infinity): number | null | undefined {
  if (val === undefined) return undefined;
  if (val === null || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new BadRequestException(`${label} must be between ${min} and ${max}.`);
  }
  return n;
}

function computeDocStatus(expiryDate?: Date | null): 'VALID' | 'EXPIRING_30D' | 'EXPIRED' | 'NONE' {
  if (!expiryDate) return 'NONE';
  const days = Math.ceil((expiryDate.getTime() - Date.now()) / 86_400_000);
  if (days < 0) return 'EXPIRED';
  if (days <= 30) return 'EXPIRING_30D';
  return 'VALID';
}

@Controller('api/vehicles')
export class VehiclesController {
  private readonly fallbackServerAddress = new ServerAddressService();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly serverAddress?: ServerAddressService,
    @Optional() private readonly onboarding?: DeviceOnboardingService,
  ) {}

  private endpointFor(protocol?: string | null, port?: number | null) {
    return (this.serverAddress ?? this.fallbackServerAddress).computeEndpoint(protocol, port);
  }

  private async resolveEndpointFor(protocol?: string | null, port?: number | null) {
    const svc = this.serverAddress ?? this.fallbackServerAddress;
    return typeof svc.resolveEndpoint === 'function'
      ? svc.resolveEndpoint(protocol, port)
      : svc.computeEndpoint(protocol, port);
  }

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('branch') branch?: string,
    @Query('archived') archived?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
    const q = search?.trim();
    const showArchived = archived === 'true';

    const where = {
      tenantId,
      deletedAt: null,
      ...(showArchived ? { archivedAt: { not: null } } : { archivedAt: null }),
      ...(status ? { status: status.toUpperCase() as 'RUNNING' | 'IDLE' | 'STOPPED' | 'INACTIVE' | 'NO_DATA' } : {}),
      ...(branch ? { branchName: branch } : {}),
      ...(q
        ? {
            OR: [
              { registrationNumber: { contains: q, mode: 'insensitive' as const } },
              { name: { contains: q, mode: 'insensitive' as const } },
              { make: { contains: q, mode: 'insensitive' as const } },
              { model: { contains: q, mode: 'insensitive' as const } },
              { vin: { contains: q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, vehicles, statusCounts] = await Promise.all([
      this.prisma.vehicle.count({ where }),
      this.prisma.vehicle.findMany({
        where,
        include: {
          gpsDevice: { select: { id: true, imei: true, protocol: true, model: true, isOnline: true, isFaulty: true } },
          simResources: { select: { id: true, iccid: true, trackingMode: true, consentStatus: true }, take: 1 },
          drivers: { select: { id: true, name: true }, take: 1 },
        },
        orderBy: { registrationNumber: 'asc' },
        skip,
        take: pageSize,
      }),
      this.prisma.vehicle.groupBy({
        by: ['status'],
        where: { tenantId, deletedAt: null, archivedAt: null },
        _count: { _all: true },
      }),
    ]);

    return { tenantId, page, pageSize, total, statusCounts, vehicles };
  }

  /** 18-column FleetPulse Vehicle Workspace Grid. */
  @Get('grid')
  async grid(
    @TenantId() tenantId: string,
    @Query('company') company?: string,
    @Query('branch') branch?: string,
    @Query('group') group?: string,
    @Query('status') status?: string,
    @Query('deviceType') deviceType?: string,
    @Query('search') search?: string,
    @Query('page') pageRaw?: string,
    @Query('size') sizeRaw?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortDir') sortDir?: string,
  ) {
    const { page, pageSize, skip } = parsePagination(pageRaw, sizeRaw, 25, 200);
    const q = search?.trim();
    const dir = sortDir?.toLowerCase() === 'desc' ? 'desc' : 'asc';

    const orderBy: Prisma.VehicleOrderByWithRelationInput =
      sortBy === 'Company'
        ? { companyName: dir }
        : sortBy === 'Branch'
          ? { branchName: dir }
          : sortBy === 'VehicleName'
            ? { name: dir }
            : sortBy === 'CreatedDate'
              ? { createdAt: dir }
              : sortBy === 'DistanceCounter'
                ? { odometerKm: dir }
                : sortBy === 'InstallationDate'
                  ? { installationDate: dir }
                  : { registrationNumber: dir };

    const where: Prisma.VehicleWhereInput = {
      tenantId,
      deletedAt: null,
      archivedAt: null,
      ...(company ? { companyName: { contains: company, mode: 'insensitive' } } : {}),
      ...(branch ? { branchName: { contains: branch, mode: 'insensitive' } } : {}),
      ...(status ? { status: status.toUpperCase() as 'RUNNING' | 'IDLE' | 'STOPPED' | 'INACTIVE' | 'NO_DATA' } : {}),
      ...(group
        ? {
            OR: [
              { vehicleGroup: { contains: group, mode: 'insensitive' } },
              { groupMemberships: { some: { group: { name: { contains: group, mode: 'insensitive' } } } } },
            ],
          }
        : {}),
      ...(deviceType
        ? {
            gpsDevice: {
              OR: [
                { model: { contains: deviceType, mode: 'insensitive' } },
                { protocol: { contains: deviceType, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
      ...(q
        ? {
            OR: [
              { registrationNumber: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
              { vin: { contains: q, mode: 'insensitive' } },
              { companyName: { contains: q, mode: 'insensitive' } },
              { branchName: { contains: q, mode: 'insensitive' } },
              { gpsDevice: { imei: { contains: q, mode: 'insensitive' } } },
              { gpsDevice: { model: { contains: q, mode: 'insensitive' } } },
              { gpsDevice: { simCards: { some: { iccid: { contains: q, mode: 'insensitive' } } } } },
            ],
          }
        : {}),
    };

    const [total, vehicles, statusCounts, onlineDevices, expiringDocsCount, companies, branches, groups] =
      await Promise.all([
        this.prisma.vehicle.count({ where }),
        this.prisma.vehicle.findMany({
          where,
          include: {
            gpsDevice: {
              include: {
                simCards: { where: { deletedAt: null }, select: { iccid: true, phoneNumber: true }, take: 1 },
              },
            },
            simResources: { select: { iccid: true }, take: 1 },
            _count: { select: { sensorBindings: true } },
            vehicleDocuments: {
              where: { deletedAt: null },
              orderBy: { expiryDate: 'asc' },
              select: { expiryDate: true },
              take: 1,
            },
          },
          orderBy,
          skip,
          take: pageSize,
        }),
        this.prisma.vehicle.groupBy({
          by: ['status'],
          where: { tenantId, deletedAt: null, archivedAt: null },
          _count: { _all: true },
        }),
        this.prisma.gpsDevice.count({ where: { tenantId, isOnline: true } }),
        this.prisma.document.count({
          where: {
            tenantId,
            ownerType: 'VEHICLE',
            deletedAt: null,
            expiryDate: { lte: new Date(Date.now() + 30 * 86_400_000) },
          },
        }),
        this.prisma.vehicle.findMany({
          where: { tenantId, deletedAt: null },
          distinct: ['companyName'],
          select: { companyName: true },
          orderBy: { companyName: 'asc' },
        }),
        this.prisma.vehicle.findMany({
          where: { tenantId, deletedAt: null },
          distinct: ['branchName'],
          select: { branchName: true },
          orderBy: { branchName: 'asc' },
        }),
        this.prisma.vehicleGroup.findMany({
          where: { tenantId },
          select: { id: true, name: true, color: true },
          orderBy: { name: 'asc' },
        }),
      ]);

    const rows = vehicles.map((v) => {
      const nextExpiry = v.vehicleDocuments[0]?.expiryDate ?? null;
      const docStatus = computeDocStatus(nextExpiry);
      return {
        id: v.id,
        status: v.status,
        isOnline: Boolean(v.gpsDevice?.isOnline),
        isEv: v.isEv,
        Company: v.companyName,
        Branch: v.branchName,
        VehicleName: v.name,
        PlateNumber: v.registrationNumber,
        VehicleType: v.vehicleType ?? 'UNKNOWN',
        IMEI: maskTail(v.gpsDevice?.imei) ?? '—',
        SIM: maskTail(
          v.gpsDevice?.simCards?.[0]?.phoneNumber ??
            v.gpsDevice?.simCards?.[0]?.iccid ??
            v.simResources?.[0]?.iccid,
        ) ?? '—',
        DeviceType: v.gpsDevice ? `${v.gpsDevice.model ?? 'Tracker'} (${v.gpsDevice.protocol})` : '—',
        DistanceCounter: Number((v.distanceCounterKm || v.odometerKm || 0).toFixed(1)),
        SpeedDetection: v.gpsDevice?.speedDetectionSource ?? 'FROM_DEVICE',
        Timezone: v.deviceTimezone,
        CreatedDate: v.createdAt.toISOString(),
        InstallationDate: v.installationDate?.toISOString() ?? null,
        SensorCount: v._count.sensorBindings,
        ExpiryDate: nextExpiry?.toISOString() ?? null,
        DocumentStatus: docStatus,
        QRCodeUrl: `/api/vehicles/${v.id}/qr`,
        TrackerId: v.gpsDevice?.id ?? null,
        TrackerSerial: v.gpsDevice?.serialNumber ?? null,
      };
    });

    const totalAll = statusCounts.reduce((s, c) => s + c._count._all, 0);
    return {
      tenantId,
      page,
      size: pageSize,
      total,
      summary: {
        total: totalAll,
        online: onlineDevices,
        offline: Math.max(0, totalAll - onlineDevices),
        expiringDocs: expiringDocsCount,
      },
      filters: {
        companies: companies.map((c) => c.companyName),
        branches: branches.map((b) => b.branchName),
        groups,
      },
      columns: [
        'Company',
        'Branch',
        'VehicleName',
        'PlateNumber',
        'IMEI',
        'SIM',
        'DeviceType',
        'DistanceCounter',
        'SpeedDetection',
        'Timezone',
        'CreatedDate',
        'InstallationDate',
        'SensorCount',
        'ExpiryDate',
        'DocumentStatus',
        'QRCodeUrl',
        'TrackerId',
        'TrackerSerial',
      ],
      rows,
    };
  }

  @Get('groups')
  async groups(@TenantId() tenantId: string) {
    const groups = await this.prisma.vehicle.groupBy({
      by: ['vehicleGroup', 'branchName'],
      where: { tenantId, deletedAt: null, archivedAt: null },
      _count: { _all: true },
    });
    return { tenantId, groups };
  }

  /** Unified 4-tab Vehicle Workspace payload. */
  @Get(':id/workspace')
  async getWorkspace(@TenantId() tenantId: string, @Param('id') id: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        gpsDevice: {
          include: {
            deviceModel: true,
            shiftGroup: { include: { shifts: true } },
            simCards: { where: { deletedAt: null }, take: 1 },
          },
        },
        groupMemberships: { include: { group: true } },
        sensorBindings: {
          include: { sensorCatalog: true },
          orderBy: [{ sensorCatalog: { category: 'asc' } }, { sensorCatalog: { name: 'asc' } }],
        },
        drivers: { select: { id: true, name: true, phone: true }, take: 1 },
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const [documents, vehicleGroups, shiftGroups, deviceModels, sensorCatalog] = await Promise.all([
      this.prisma.document.findMany({
        where: {
          tenantId,
          deletedAt: null,
          OR: [{ vehicleId: vehicle.id }, { ownerType: 'VEHICLE', ownerId: vehicle.id }],
        },
        orderBy: { expiryDate: 'asc' },
      }),
      this.prisma.vehicleGroup.findMany({ where: { tenantId }, orderBy: { name: 'asc' } }),
      this.prisma.shiftGroup.findMany({ where: { tenantId }, include: { shifts: true }, orderBy: { name: 'asc' } }),
      this.prisma.gpsDeviceModel.findMany({ orderBy: [{ brand: 'asc' }, { model: 'asc' }] }),
      this.prisma.sensorCatalog.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] }),
    ]);

    const endpoint = await this.resolveEndpointFor(
      vehicle.gpsDevice?.protocol ?? 'teltonika',
      vehicle.gpsDevice?.deviceModel?.defaultPort ?? null,
    );

    const qrPayload = JSON.stringify({
      vehicleId: vehicle.id,
      plate: vehicle.registrationNumber,
      imei: maskTail(vehicle.gpsDevice?.imei) ?? 'UNPAIRED',
      protocol: endpoint.protocol,
      server: endpoint.host,
      port: endpoint.tcpPort,
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 180, margin: 1 });

    return {
      vehicleId: vehicle.id,
      status: vehicle.status,
      serverAddress: endpoint,
      qrDataUrl,
      general: {
        companyName: vehicle.companyName,
        branchName: vehicle.branchName,
        name: vehicle.name,
        registrationNumber: vehicle.registrationNumber,
        vehicleGroup: vehicle.vehicleGroup,
        groupIds: vehicle.groupMemberships.map((m) => m.groupId),
        unitOfDistance: vehicle.unitOfDistance,
        deviceTimezone: vehicle.deviceTimezone,
        ignBasedOnSpeed: vehicle.ignBasedOnSpeed,
        distanceCounterKm: vehicle.distanceCounterKm,
        lbsDetectionRadiusM: vehicle.lbsDetectionRadiusM,
        trackerId: vehicle.gpsDevice?.id ?? null,
        trackerSerial: vehicle.gpsDevice?.serialNumber ?? null,
        deviceModelId: vehicle.gpsDevice?.modelId ?? null,
        deviceType: vehicle.gpsDevice?.model ?? null,
        protocol: vehicle.gpsDevice?.protocol ?? 'teltonika',
        imeiMasked: maskTail(vehicle.gpsDevice?.imei),
        hasDevice: Boolean(vehicle.gpsDevice),
        isOnline: Boolean(vehicle.gpsDevice?.isOnline),
        satelliteImei: maskTail(vehicle.gpsDevice?.satelliteImei),
        simNumberMasked: maskTail(vehicle.gpsDevice?.simCards?.[0]?.phoneNumber ?? vehicle.gpsDevice?.simCards?.[0]?.iccid),
        secondarySimMasked: maskTail(vehicle.gpsDevice?.secondarySimNumber),
        speedDetectionSource: vehicle.gpsDevice?.speedDetectionSource ?? 'FROM_DEVICE',
        distanceVariationPct: vehicle.gpsDevice?.distanceVariationPct ?? null,
        deviceAccuracyToleranceM: vehicle.gpsDevice?.deviceAccuracyToleranceM ?? null,
        shiftGroupId: vehicle.gpsDevice?.shiftGroupId ?? null,
      },
      profile: {
        registrationNumber: vehicle.registrationNumber,
        vin: vehicle.vin,
        engineNumber: vehicle.engineNumber,
        nationalRegistryNumber: vehicle.nationalRegistryNumber,
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        vehicleType: vehicle.vehicleType,
        vehicleCategory: vehicle.vehicleCategory ?? 'MOVABLE',
        color: vehicle.color,
        passengerSeats: vehicle.passengerSeats,
        permitType: vehicle.permitType,
        dvirTemplateId: vehicle.dvirTemplateId,
        purchaseDate: vehicle.purchaseDate?.toISOString().slice(0, 10) ?? null,
        purchaseAmount: vehicle.purchaseAmount !== null ? Number(vehicle.purchaseAmount) : null,
        weightCapacityKg: vehicle.weightCapacityKg,
        gpsWarrantyYears: vehicle.gpsWarrantyYears,
        companyAverageL100Km: vehicle.companyAverageL100Km,
        fuelType: vehicle.fuelType,
        isEv: vehicle.isEv,
        tankCapacityL: vehicle.tankCapacityL,
        externalBatteryVoltage: vehicle.externalBatteryVoltage,
        distanceBasedFuelConsumptionKm: vehicle.distanceBasedFuelConsumptionKm,
        durationBasedFuelConsumptionMin: vehicle.durationBasedFuelConsumptionMin,
        fuelIdlingConsumptionLph: Number(vehicle.fuelIdlingConsumptionLph),
        consumptionTolerancePct: vehicle.consumptionTolerancePct,
        measurementTolerancePct: vehicle.measurementTolerancePct,
        odometerKm: vehicle.odometerKm,
        engineHourHrs: vehicle.engineHourHrs,
        minimumWorkingHours: vehicle.minimumWorkingHours,
        minimumDistanceKm: vehicle.minimumDistanceKm,
        costBasedOn: vehicle.costBasedOn,
        weightSensorType: vehicle.weightSensorType,
        fuelSensorType: vehicle.fuelSensorType,
        gSensorEnabled: vehicle.gSensorEnabled,
        engineWorkHourConsideration: vehicle.engineWorkHourConsideration,
        rfidTimeoutSec: vehicle.rfidTimeoutSec,
        sleepModeDurationMin: vehicle.sleepModeDurationMin,
        manufactureDate: vehicle.manufactureDate?.toISOString().slice(0, 10) ?? null,
        installationDate: vehicle.installationDate?.toISOString().slice(0, 10) ?? null,
        disposalDate: vehicle.disposalDate?.toISOString().slice(0, 10) ?? null,
      },
      sensors: vehicle.sensorBindings,
      documents: documents.map((d) => ({
        ...d,
        computedStatus: computeDocStatus(d.expiryDate),
      })),
      catalogs: {
        vehicleGroups,
        shiftGroups,
        deviceModels,
        sensorCatalog,
        carriers: AU_CARRIERS,
      },
    };
  }

  /** Atomic save across all 4 workspace tabs. */
  @Patch(':id/workspace')
  async saveWorkspace(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body()
    body: {
      general?: Record<string, unknown>;
      profile?: Record<string, unknown>;
      sensors?: Array<{
        sensorCatalogId: string;
        active?: boolean;
        connectionType?: SensorConnectionType;
        readingType?: SensorReadingType;
        workHourCalculation?: boolean;
        calibrationJson?: Record<string, unknown> | null;
        channelNo?: number;
        unit?: string | null;
      }>;
      documents?: Array<{
        name: string;
        docType: string;
        number: string;
        expiryDate: string;
        fileUrl?: string | null;
      }>;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { gpsDevice: true },
    });
    if (!existing) throw new NotFoundException('Vehicle not found.');

    const g = body.general ?? {};
    const p = body.profile ?? {};

    const lbsRadius = toOptNum(g.lbsDetectionRadiusM, 'lbsDetectionRadiusM', 0, 5000);
    const fuelIdle = toOptNum(p.fuelIdlingConsumptionLph, 'fuelIdlingConsumptionLph', 0, 100);
    const rfidTimeout = toOptNum(p.rfidTimeoutSec, 'rfidTimeoutSec', 0, 86400);
    const seats = toOptNum(p.passengerSeats, 'passengerSeats', 0, 200);
    const warranty = toOptNum(p.gpsWarrantyYears, 'gpsWarrantyYears', 0, 25);

    // Optional full IMEI update strictly validated with Luhn + global uniqueness when supplied
    const rawImeiInput = typeof g.imei === 'string' && !g.imei.startsWith('••••') && g.imei.trim() !== '' ? g.imei : null;
    let rawImei: string | null = null;
    if (rawImeiInput !== null) {
      const parsed = parseValidImei(rawImeiInput);
      if (!parsed.ok) throw new BadRequestException(parsed.reason);
      rawImei = parsed.imei;
      if (existing.gpsDevice && rawImei !== existing.gpsDevice.imei) {
        const dup = await this.prisma.gpsDevice.findMany({ where: { imei: rawImei, id: { not: existing.gpsDevice.id } }, take: 1, select: { id: true } });
        if (dup.length > 0) throw new ConflictException(`IMEI ${maskImei(rawImei)} is already registered on the platform.`);
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id: existing.id },
        data: {
          ...(typeof g.companyName === 'string' && g.companyName.trim() ? { companyName: g.companyName.trim() } : {}),
          ...(typeof g.branchName === 'string' && g.branchName.trim() ? { branchName: g.branchName.trim() } : {}),
          ...(typeof g.name === 'string' && g.name.trim() ? { name: g.name.trim() } : {}),
          ...(typeof g.vehicleGroup === 'string' ? { vehicleGroup: g.vehicleGroup.trim() || null } : {}),
          ...(typeof g.unitOfDistance === 'string' ? { unitOfDistance: g.unitOfDistance === 'mi' ? 'mi' : 'km' } : {}),
          ...(typeof g.deviceTimezone === 'string' && g.deviceTimezone.trim() ? { deviceTimezone: g.deviceTimezone.trim() } : {}),
          ...(g.ignBasedOnSpeed !== undefined ? { ignBasedOnSpeed: Boolean(g.ignBasedOnSpeed) } : {}),
          ...(g.distanceCounterKm !== undefined ? { distanceCounterKm: toOptNum(g.distanceCounterKm, 'distanceCounterKm', 0, 10_000_000) ?? 0 } : {}),
          ...(lbsRadius !== undefined ? { lbsDetectionRadiusM: lbsRadius === null ? null : Math.round(lbsRadius) } : {}),
          // Profile tab
          ...(typeof p.vin === 'string' ? { vin: p.vin.trim() || null } : {}),
          ...(typeof p.engineNumber === 'string' ? { engineNumber: p.engineNumber.trim() || null } : {}),
          ...(typeof p.nationalRegistryNumber === 'string' ? { nationalRegistryNumber: p.nationalRegistryNumber.trim() || null } : {}),
          ...(typeof p.make === 'string' ? { make: p.make.trim() || null } : {}),
          ...(typeof p.model === 'string' ? { model: p.model.trim() || null } : {}),
          ...(p.year !== undefined ? { year: toOptNum(p.year, 'year', 1950, 2100) ?? null } : {}),
          ...(typeof p.vehicleType === 'string' ? { vehicleType: p.vehicleType.trim() || null } : {}),
          ...(p.vehicleCategory === 'MOVABLE' || p.vehicleCategory === 'IMMOVABLE' ? { vehicleCategory: p.vehicleCategory as VehicleCategory } : {}),
          ...(typeof p.color === 'string' ? { color: p.color.trim() || null } : {}),
          ...(seats !== undefined ? { passengerSeats: seats === null ? null : Math.round(seats) } : {}),
          ...(typeof p.permitType === 'string' && p.permitType ? { permitType: p.permitType as PermitType } : p.permitType === null ? { permitType: null } : {}),
          ...(typeof p.dvirTemplateId === 'string' ? { dvirTemplateId: p.dvirTemplateId.trim() || null } : {}),
          ...(p.purchaseDate !== undefined ? { purchaseDate: toOptDate(p.purchaseDate) } : {}),
          ...(p.purchaseAmount !== undefined ? { purchaseAmount: toOptNum(p.purchaseAmount, 'purchaseAmount', 0, 100_000_000) ?? null } : {}),
          ...(p.weightCapacityKg !== undefined ? { weightCapacityKg: toOptNum(p.weightCapacityKg, 'weightCapacityKg', 0, 500_000) ?? null } : {}),
          ...(warranty !== undefined ? { gpsWarrantyYears: warranty === null ? null : Math.round(warranty) } : {}),
          ...(p.companyAverageL100Km !== undefined ? { companyAverageL100Km: toOptNum(p.companyAverageL100Km, 'companyAverageL100Km', 0, 500) ?? null } : {}),
          ...(typeof p.fuelType === 'string' && p.fuelType.trim() ? { fuelType: p.fuelType.trim() } : {}),
          ...(p.isEv !== undefined ? { isEv: Boolean(p.isEv) } : {}),
          ...(p.tankCapacityL !== undefined ? { tankCapacityL: toOptNum(p.tankCapacityL, 'tankCapacityL', 0, 10000) ?? null } : {}),
          ...(p.externalBatteryVoltage !== undefined ? { externalBatteryVoltage: toOptNum(p.externalBatteryVoltage, 'externalBatteryVoltage', 0, 1000) ?? null } : {}),
          ...(p.distanceBasedFuelConsumptionKm !== undefined ? { distanceBasedFuelConsumptionKm: toOptNum(p.distanceBasedFuelConsumptionKm, 'distanceBasedFuelConsumptionKm', 0, 1000) ?? null } : {}),
          ...(p.durationBasedFuelConsumptionMin !== undefined ? { durationBasedFuelConsumptionMin: toOptNum(p.durationBasedFuelConsumptionMin, 'durationBasedFuelConsumptionMin', 0, 10000) ?? null } : {}),
          ...(fuelIdle !== undefined && fuelIdle !== null ? { fuelIdlingConsumptionLph: fuelIdle } : {}),
          ...(p.consumptionTolerancePct !== undefined ? { consumptionTolerancePct: toOptNum(p.consumptionTolerancePct, 'consumptionTolerancePct', 0, 100) ?? null } : {}),
          ...(p.measurementTolerancePct !== undefined ? { measurementTolerancePct: toOptNum(p.measurementTolerancePct, 'measurementTolerancePct', 0, 100) ?? null } : {}),
          ...(p.odometerKm !== undefined ? { odometerKm: toOptNum(p.odometerKm, 'odometerKm', 0, 10_000_000) ?? 0 } : {}),
          ...(p.engineHourHrs !== undefined ? { engineHourHrs: toOptNum(p.engineHourHrs, 'engineHourHrs', 0, 1_000_000) ?? null } : {}),
          ...(p.minimumWorkingHours !== undefined ? { minimumWorkingHours: toOptNum(p.minimumWorkingHours, 'minimumWorkingHours', 0, 24) ?? null } : {}),
          ...(p.minimumDistanceKm !== undefined ? { minimumDistanceKm: toOptNum(p.minimumDistanceKm, 'minimumDistanceKm', 0, 5000) ?? null } : {}),
          ...(p.costBasedOn === 'DISTANCE' || p.costBasedOn === 'DURATION' ? { costBasedOn: p.costBasedOn as CostBasedOn } : {}),
          ...(p.weightSensorType === 'SINGLE' || p.weightSensorType === 'MULTIPLE' || p.weightSensorType === 'NONE' ? { weightSensorType: p.weightSensorType as SensorArrayMode } : {}),
          ...(p.fuelSensorType === 'SINGLE' || p.fuelSensorType === 'MULTIPLE' || p.fuelSensorType === 'NONE' ? { fuelSensorType: p.fuelSensorType as SensorArrayMode } : {}),
          ...(p.gSensorEnabled !== undefined ? { gSensorEnabled: Boolean(p.gSensorEnabled) } : {}),
          ...(p.engineWorkHourConsideration === 'IGNITION' || p.engineWorkHourConsideration === 'MOVEMENT' || p.engineWorkHourConsideration === 'COMBINED'
            ? { engineWorkHourConsideration: p.engineWorkHourConsideration as EngineWorkHourMode }
            : {}),
          ...(rfidTimeout !== undefined && rfidTimeout !== null ? { rfidTimeoutSec: Math.round(rfidTimeout) } : {}),
          ...(p.sleepModeDurationMin !== undefined ? { sleepModeDurationMin: toOptNum(p.sleepModeDurationMin, 'sleepModeDurationMin', 0, 10080) ?? null } : {}),
          ...(p.manufactureDate !== undefined ? { manufactureDate: toOptDate(p.manufactureDate) } : {}),
          ...(p.installationDate !== undefined ? { installationDate: toOptDate(p.installationDate) } : {}),
          ...(p.disposalDate !== undefined ? { disposalDate: toOptDate(p.disposalDate) } : {}),
        },
      });

      // Update group memberships if supplied
      if (Array.isArray(g.groupIds)) {
        const validGroups = await tx.vehicleGroup.findMany({
          where: { tenantId, id: { in: g.groupIds.map(String) } },
          select: { id: true, name: true },
        });
        await tx.vehicleGroupMember.deleteMany({ where: { vehicleId: existing.id } });
        if (validGroups.length > 0) {
          await tx.vehicleGroupMember.createMany({
            data: validGroups.map((vg) => ({ groupId: vg.id, vehicleId: existing.id })),
            skipDuplicates: true,
          });
        }
      }

      // Update GPS device settings if attached
      if (existing.gpsDevice) {
        await tx.gpsDevice.update({
          where: { id: existing.gpsDevice.id },
          data: {
            ...(rawImei ? { imei: rawImei } : {}),
            ...(typeof g.trackerSerial === 'string' ? { serialNumber: g.trackerSerial.trim() || null } : {}),
            ...(typeof g.deviceType === 'string' ? { model: g.deviceType.trim() || null } : {}),
            ...(typeof g.protocol === 'string' && g.protocol.trim() ? { protocol: g.protocol.trim().toLowerCase() } : {}),
            ...(g.speedDetectionSource === 'FROM_DEVICE' || g.speedDetectionSource === 'FROM_SERVER'
              ? { speedDetectionSource: g.speedDetectionSource as SpeedDetectionSource }
              : {}),
            ...(g.distanceVariationPct !== undefined ? { distanceVariationPct: toOptNum(g.distanceVariationPct, 'distanceVariationPct', 0, 100) ?? null } : {}),
            ...(g.deviceAccuracyToleranceM !== undefined ? { deviceAccuracyToleranceM: toOptNum(g.deviceAccuracyToleranceM, 'deviceAccuracyToleranceM', 0, 5000) ?? null } : {}),
            ...(typeof g.shiftGroupId === 'string' ? { shiftGroupId: g.shiftGroupId || null } : g.shiftGroupId === null ? { shiftGroupId: null } : {}),
            ...(typeof g.satelliteImei === 'string' && !g.satelliteImei.startsWith('••••') ? { satelliteImei: g.satelliteImei.trim() || null } : {}),
            ...(typeof g.secondarySimNumber === 'string' && !g.secondarySimNumber.startsWith('••••') ? { secondarySimNumber: g.secondarySimNumber.trim() || null } : {}),
            serverAddress: this.endpointFor(
              typeof g.protocol === 'string' ? g.protocol : existing.gpsDevice.protocol,
            ).displayUrl,
          },
        });
      }

      // Replace sensor bindings atomically if supplied
      if (Array.isArray(body.sensors)) {
        const catIds = body.sensors.map((s) => s.sensorCatalogId);
        const catRows = await tx.sensorCatalog.findMany({ where: { id: { in: catIds } } });
        const catMap = new Map(catRows.map((c) => [c.id, c]));
        await tx.vehicleSensorBinding.deleteMany({ where: { tenantId, vehicleId: existing.id } });
        for (const s of body.sensors) {
          const cat = catMap.get(s.sensorCatalogId);
          if (!cat) continue;
          await tx.vehicleSensorBinding.create({
            data: {
              tenantId,
              vehicleId: existing.id,
              sensorCatalogId: cat.id,
              active: s.active !== false,
              connectionType: s.connectionType ?? cat.connectionType,
              readingType: s.readingType ?? cat.readingType,
              workHourCalculation: Boolean(s.workHourCalculation),
              calibrationJson: (s.calibrationJson ?? undefined) as Prisma.InputJsonValue | undefined,
              channelNo: Math.max(1, Number(s.channelNo ?? 1) || 1),
              unit: s.unit ?? cat.defaultUnit ?? null,
            },
          });
        }
      }

      // Append new documents if supplied
      if (Array.isArray(body.documents)) {
        for (const doc of body.documents) {
          if (!doc.name?.trim() || !doc.number?.trim() || !doc.expiryDate) continue;
          const exp = new Date(doc.expiryDate);
          if (Number.isNaN(exp.getTime())) continue;
          const code = `VDOC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
          await tx.document.create({
            data: {
              tenantId,
              code,
              ownerType: 'VEHICLE',
              ownerId: existing.id,
              vehicleId: existing.id,
              name: doc.name.trim(),
              docType: (doc.docType || 'REGISTRATION').toUpperCase(),
              number: doc.number.trim(),
              expiryDate: exp,
              fileUrl: doc.fileUrl ?? null,
              status: computeDocStatus(exp),
            },
          });
        }
      }

      const auditUserId = await resolveAuditUserId(tx, tenantId, user?.userId);
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auditUserId,
          userEmail: user?.email ?? 'operator',
          action: 'VEHICLE_WORKSPACE_SAVED',
          entity: 'Vehicle',
          entityId: existing.id,
          meta: {
            registrationNumber: existing.registrationNumber,
            tabs: Object.keys(body),
          },
        },
      });
    });

    return this.getWorkspace(tenantId, existing.id);
  }

  /** Clone profile, tolerances, and sensor bindings from another tenant vehicle. */
  @Post(':id/copy-from/:sourceId')
  async copyFrom(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Param('sourceId') sourceId: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    if (id === sourceId) throw new BadRequestException('Cannot copy configuration from the same vehicle.');
    const [target, source] = await Promise.all([
      this.prisma.vehicle.findFirst({ where: { id, tenantId, deletedAt: null }, include: { gpsDevice: true } }),
      this.prisma.vehicle.findFirst({
        where: { id: sourceId, tenantId, deletedAt: null },
        include: { gpsDevice: true, sensorBindings: true },
      }),
    ]);
    if (!target || !source) throw new NotFoundException('Target or source vehicle not found.');

    await this.prisma.$transaction(async (tx) => {
      await tx.vehicle.update({
        where: { id: target.id },
        data: {
          vehicleCategory: source.vehicleCategory,
          vehicleType: source.vehicleType,
          vehicleGroup: source.vehicleGroup,
          unitOfDistance: source.unitOfDistance,
          deviceTimezone: source.deviceTimezone,
          ignBasedOnSpeed: source.ignBasedOnSpeed,
          lbsDetectionRadiusM: source.lbsDetectionRadiusM,
          companyAverageL100Km: source.companyAverageL100Km,
          fuelIdlingConsumptionLph: source.fuelIdlingConsumptionLph,
          consumptionTolerancePct: source.consumptionTolerancePct,
          measurementTolerancePct: source.measurementTolerancePct,
          costBasedOn: source.costBasedOn,
          rfidTimeoutSec: source.rfidTimeoutSec,
          sleepModeDurationMin: source.sleepModeDurationMin,
          minimumWorkingHours: source.minimumWorkingHours,
          minimumDistanceKm: source.minimumDistanceKm,
          weightSensorType: source.weightSensorType,
          fuelSensorType: source.fuelSensorType,
          gSensorEnabled: source.gSensorEnabled,
          engineWorkHourConsideration: source.engineWorkHourConsideration,
          gpsWarrantyYears: source.gpsWarrantyYears,
          permitType: source.permitType,
        },
      });

      if (target.gpsDevice && source.gpsDevice) {
        await tx.gpsDevice.update({
          where: { id: target.gpsDevice.id },
          data: {
            speedDetectionSource: source.gpsDevice.speedDetectionSource,
            distanceVariationPct: source.gpsDevice.distanceVariationPct,
            deviceAccuracyToleranceM: source.gpsDevice.deviceAccuracyToleranceM,
            shiftGroupId: source.gpsDevice.shiftGroupId,
          },
        });
      }

      await tx.vehicleSensorBinding.deleteMany({ where: { tenantId, vehicleId: target.id } });
      if (source.sensorBindings.length > 0) {
        await tx.vehicleSensorBinding.createMany({
          data: source.sensorBindings.map((sb) => ({
            tenantId,
            vehicleId: target.id,
            sensorCatalogId: sb.sensorCatalogId,
            active: sb.active,
            connectionType: sb.connectionType,
            readingType: sb.readingType,
            workHourCalculation: sb.workHourCalculation,
            calibrationJson: (sb.calibrationJson ?? undefined) as Prisma.InputJsonValue | undefined,
            channelNo: sb.channelNo,
            unit: sb.unit,
          })),
        });
      }

      const auditUserId = await resolveAuditUserId(tx, tenantId, user?.userId);
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auditUserId,
          userEmail: user?.email ?? 'operator',
          action: 'VEHICLE_CONFIG_COPIED',
          entity: 'Vehicle',
          entityId: target.id,
          meta: { sourceId: source.id, sourcePlate: source.registrationNumber },
        },
      });
    });

    return {
      copiedFrom: source.registrationNumber,
      sensorsCopied: source.sensorBindings.length,
      workspace: await this.getWorkspace(tenantId, target.id),
    };
  }

  /** Generate QR payload (IMEI masked + server address + port; never secrets). */
  @Post(':id/qr')
  async generateQr(@TenantId() tenantId: string, @Param('id') id: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { gpsDevice: { include: { deviceModel: true } } },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const endpoint = await this.resolveEndpointFor(
      vehicle.gpsDevice?.protocol ?? 'teltonika',
      vehicle.gpsDevice?.deviceModel?.defaultPort ?? null,
    );
    const payload = {
      vehicleId: vehicle.id,
      plate: vehicle.registrationNumber,
      imeiMasked: maskTail(vehicle.gpsDevice?.imei) ?? 'UNPAIRED',
      protocol: endpoint.protocol,
      server: endpoint.host,
      port: endpoint.tcpPort,
    };
    const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), { width: 240, margin: 1 });
    return { payload, serverAddress: endpoint, qrDataUrl };
  }

  /** Reuse existing DeviceOnboardingService PDF installation card generator. */
  @Get(':id/installation-card')
  async installationCard(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: { gpsDevice: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    if (!vehicle.gpsDevice) throw new BadRequestException('Pair a GPS device before generating an installation card.');
    if (!this.onboarding) throw new BadRequestException('Onboarding PDF service unavailable.');
    const pdf = await this.onboarding.generateConfigCardPdf(tenantId, vehicle.gpsDevice.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fleetpulse-install-${vehicle.registrationNumber}.pdf"`);
    res.send(pdf);
  }

  /** Atomic Pair Device flow: binds GpsDevice + SimCard + Vehicle and returns installer server endpoint + QR. */
  @Roles('SUPER_ADMIN', 'RESELLER')
  @Post(':id/pair-device')
  async pairDevice(
    @TenantId() tenantId: string,
    @Param('id') vehicleId: string,
    @Body()
    body: {
      imei?: string;
      protocol?: string;
      port?: number;
      simIccid?: string;
      model?: string;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const parsedImei = parseValidImei(body?.imei);
    if (!parsedImei.ok) {
      throw new BadRequestException(parsedImei.reason);
    }
    const cleanImei = parsedImei.imei;
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      include: { gpsDevice: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    // Security (Phase 2.0.1): Only SUPER_ADMIN / RESELLER may supply protocol/port overrides.
    // Customers (OWNER / legacy ADMIN / MANAGER / DRIVER) always resolve strictly from
    // GpsDeviceModel -> ProtocolFamily -> IngestionEndpoint (PROD env) on the server.
    const modelName = body?.model?.trim();
    const modelRow =
      modelName && typeof this.prisma.gpsDeviceModel?.findFirst === 'function'
        ? await this.prisma.gpsDeviceModel.findFirst({
            where: { model: { equals: modelName, mode: 'insensitive' } },
            include: {
              protocolFamily: {
                include: { endpoints: { where: { isActive: true, environment: 'PROD' } } },
              },
            },
          })
        : null;

    const allowOverride = isResellerOrAbove(user?.role);
    const resolvedProtocol = allowOverride
      ? (body?.protocol?.trim() || modelRow?.protocolFamily?.code || modelRow?.protocol || 'teltonika')
      : (modelRow?.protocolFamily?.code || modelRow?.protocol || 'teltonika');
    const resolvedPortOverride = allowOverride
      ? (body?.port ?? null)
      : (modelRow?.protocolFamily?.endpoints?.[0]?.port ?? modelRow?.defaultPort ?? null);

    const endpoint = await this.resolveEndpointFor(resolvedProtocol, resolvedPortOverride);
    const globalMatches = await this.prisma.gpsDevice.findMany({
      where: { imei: cleanImei },
      take: 2,
    });
    const crossTenantOwner = globalMatches.find((d) => d.tenantId && d.tenantId !== tenantId);
    if (crossTenantOwner) {
      throw new ConflictException(`IMEI ${maskImei(cleanImei)} is already registered to another customer.`);
    }
    const conflictDev = globalMatches.find((d) => !d.tenantId || d.tenantId === tenantId) ?? null;
    if (conflictDev && conflictDev.vehicleId && conflictDev.vehicleId !== vehicleId) {
      throw new ConflictException('That IMEI is already paired with another vehicle.');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      if (vehicle.gpsDevice && vehicle.gpsDevice.imei !== cleanImei) {
        await tx.gpsDevice.update({ where: { id: vehicle.gpsDevice.id }, data: { vehicleId: null } });
      }
      const device = conflictDev
        ? await tx.gpsDevice.update({
            where: { id: conflictDev.id },
            data: {
              vehicleId,
              protocol: endpoint.protocol,
              model: body?.model?.trim() || conflictDev.model || 'FleetPulse Tracker',
              serverAddress: endpoint.displayUrl,
            },
          })
        : await tx.gpsDevice.create({
            data: {
              tenantId,
              vehicleId,
              imei: cleanImei,
              protocol: endpoint.protocol,
              model: body?.model?.trim() || 'FleetPulse Tracker',
              serverAddress: endpoint.displayUrl,
              isOnline: false,
            },
          });

      let simBound: { iccidMasked: string | null; carrier: string } | null = null;
      if (body?.simIccid?.trim()) {
        const cleanIccid = body.simIccid.trim();
        const sim = await tx.simCard.findUnique({
          where: { tenantId_iccid: { tenantId, iccid: cleanIccid } },
        });
        if (!sim) throw new NotFoundException(`SIM ICCID ending ${cleanIccid.slice(-4)} not found in workspace inventory.`);
        await tx.simCard.updateMany({ where: { tenantId, assignedToDeviceId: device.id }, data: { assignedToDeviceId: null } });
        await tx.simCard.update({ where: { id: sim.id }, data: { assignedToDeviceId: device.id, status: 'ACTIVE', activatedAt: sim.activatedAt ?? new Date() } });
        simBound = { iccidMasked: maskTail(sim.iccid), carrier: sim.carrier };
      }

      await tx.vehicle.update({ where: { id: vehicleId }, data: { installationDate: vehicle.installationDate ?? new Date() } });
      const auditUserId = await resolveAuditUserId(tx, tenantId, user?.userId);
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auditUserId,
          userEmail: user?.email ?? 'installer',
          action: 'DEVICE_PAIRED',
          entity: 'Vehicle',
          entityId: vehicleId,
          meta: { imeiMasked: maskTail(cleanImei), protocol: endpoint.protocol, port: endpoint.tcpPort },
        },
      });
      return { deviceId: device.id, imeiMasked: maskTail(cleanImei), simBound };
    });

    const qrDataUrl = await QRCode.toDataURL(
      JSON.stringify({
        vehicleId,
        plate: vehicle.registrationNumber,
        imeiMasked: result.imeiMasked,
        protocol: endpoint.protocol,
        server: endpoint.host,
        port: endpoint.tcpPort,
      }),
      { width: 220, margin: 1 },
    );

    return {
      ...result,
      vehicleId,
      modelId: modelRow?.id ?? null,
      registrationNumber: vehicle.registrationNumber,
      serverAddress: endpoint,
      friendlySetupText: `Point your device to ${endpoint.host} port ${endpoint.tcpPort}`,
      qrDataUrl,
      message: 'Device paired. Device will appear online within 60s once connected to the server endpoint.',
    };
  }

  @Get(':id')
  async detail(@TenantId() tenantId: string, @Param('id') id: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        gpsDevice: {
          include: {
            heartbeat: {
              select: {
                status: true,
                expectedIntervalSec: true,
                lastHeartbeatAt: true,
                missedHeartbeats: true,
              },
            },
            simCards: {
              where: { deletedAt: null },
              select: {
                id: true,
                iccid: true,
                phoneNumber: true,
                carrier: true,
                apn: true,
                status: true,
                dataUsedMb: true,
                dataLimitMb: true,
              },
              take: 1,
            },
            errorLogs: {
              orderBy: { at: 'desc' },
              take: 5,
              select: { id: true, errorCode: true, description: true, at: true },
            },
          },
        },
        simResources: { include: { carrier: true } },
        drivers: { where: { deletedAt: null } },
        driverAssignments: { include: { driver: true }, orderBy: { assignedAt: 'desc' }, take: 10 },
        fuelRecords: { where: { deletedAt: null, voidedAt: null }, orderBy: { at: 'desc' }, take: 15 },
        alerts: { where: { deletedAt: null }, orderBy: { occurredAt: 'desc' }, take: 15 },
        technicianTasks: { where: { deletedAt: null }, orderBy: { scheduledFor: 'desc' }, take: 10 },
        trips: { where: { deletedAt: null }, orderBy: { startAt: 'desc' }, take: 15 },
        positions: { orderBy: { fixTime: 'desc' }, take: 20 },
        commandLogs: { orderBy: { sentAt: 'desc' }, take: 20 },
        sensorBindings: {
          include: { sensorCatalog: true },
          orderBy: [{ sensorCatalog: { category: 'asc' } }, { sensorCatalog: { name: 'asc' } }],
        },
        temperatureReadings: { orderBy: { at: 'desc' }, take: 10 },
        obdReadings: { orderBy: { at: 'desc' }, take: 5 },
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const [documents, auditLogs] = await Promise.all([
      this.prisma.document.findMany({
        where: {
          tenantId,
          deletedAt: null,
          OR: [{ vehicleId: vehicle.id }, { ownerType: 'VEHICLE', ownerId: vehicle.id }],
        },
        orderBy: { expiryDate: 'asc' },
      }),
      this.prisma.auditLog.findMany({ where: { tenantId, entity: 'Vehicle', entityId: vehicle.id }, orderBy: { at: 'desc' }, take: 20 }),
    ]);

    const maskedVehicle = {
      ...vehicle,
      gpsDevice: vehicle.gpsDevice
        ? {
            ...vehicle.gpsDevice,
            imei: maskTail(vehicle.gpsDevice.imei) ?? 'UNASSIGNED',
            imeiMasked: maskTail(vehicle.gpsDevice.imei),
            satelliteImei: maskTail(vehicle.gpsDevice.satelliteImei),
            secondarySimNumber: maskTail(vehicle.gpsDevice.secondarySimNumber),
            simCards: vehicle.gpsDevice.simCards.map((s) => ({
              ...s,
              iccid: maskTail(s.iccid),
              phoneNumber: maskTail(s.phoneNumber),
            })),
          }
        : null,
      simResources: vehicle.simResources.map((r) => ({
        ...r,
        iccid: maskTail(r.iccid),
      })),
    };

    const docsWithStatus = documents.map((d) => ({
      ...d,
      computedStatus: computeDocStatus(d.expiryDate),
    }));

    return { vehicle: maskedVehicle, documents: docsWithStatus, auditLogs };
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      registrationNumber?: string;
      name?: string;
      branchName?: string;
      vehicleGroup?: string;
      driverId?: string;
      make?: string;
      model?: string;
      year?: number;
      vehicleType?: string;
      vin?: string;
      fuelType?: string;
      isEv?: boolean;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const registrationNumber = assertNonEmptyString(body.registrationNumber, 'registrationNumber', 40).toUpperCase();
    const name = assertNonEmptyString(body.name, 'name', 120);
    const exists = await this.prisma.vehicle.findUnique({
      where: { tenantId_registrationNumber: { tenantId, registrationNumber } },
    });
    if (exists) throw new BadRequestException(`Vehicle ${registrationNumber} already exists.`);

    const vehicle = await this.prisma.vehicle.create({
      data: {
        tenantId,
        registrationNumber,
        name,
        branchName: assertOptionalString(body.branchName, 'branchName', 100) ?? 'Sydney Metro Hub',
        vehicleGroup: assertOptionalString(body.vehicleGroup, 'vehicleGroup', 100) ?? null,
        make: assertOptionalString(body.make, 'make', 60) ?? null,
        model: assertOptionalString(body.model, 'model', 60) ?? null,
        year: body.year ? Number(body.year) : null,
        vehicleType: assertOptionalString(body.vehicleType, 'vehicleType', 60)?.toUpperCase() ?? 'UNKNOWN',
        vin: assertOptionalString(body.vin, 'vin', 40) ?? null,
        fuelType: assertOptionalString(body.fuelType, 'fuelType', 30) ?? 'DIESEL',
        isEv: Boolean(body.isEv),
      },
    });
    if (body.driverId?.trim()) {
      await this.prisma.driver.updateMany({
        where: { id: body.driverId.trim(), tenantId, deletedAt: null },
        data: { assignedVehicleId: vehicle.id },
      });
    }
    const auditUserId = await resolveAuditUserId(this.prisma, tenantId, user?.userId);
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: auditUserId,
        userEmail: user?.email ?? 'dev-operator@fleetpulse.local',
        action: 'VEHICLE_CREATED',
        entity: 'Vehicle',
        entityId: vehicle.id,
        meta: { registrationNumber, name },
      },
    });
    return vehicle;
  }

  @Patch(':id')
  async update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.vehicle.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Vehicle not found.');

    const updated = await this.prisma.vehicle.update({
      where: { id: existing.id },
      data: {
        ...(typeof body.name === 'string' && body.name.trim() ? { name: body.name.trim() } : {}),
        ...(typeof body.branchName === 'string' ? { branchName: body.branchName.trim() } : {}),
        ...(typeof body.vehicleGroup === 'string' ? { vehicleGroup: body.vehicleGroup.trim() || null } : {}),
        ...(typeof body.make === 'string' ? { make: body.make.trim() || null } : {}),
        ...(typeof body.model === 'string' ? { model: body.model.trim() || null } : {}),
        ...(typeof body.vehicleType === 'string' ? { vehicleType: body.vehicleType.trim() || null } : {}),
        ...(typeof body.vin === 'string' ? { vin: body.vin.trim() || null } : {}),
        ...(body.year !== undefined ? { year: Number(body.year) || null } : {}),
      },
    });
    const auditUserId = await resolveAuditUserId(this.prisma, tenantId, user?.userId);
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: auditUserId,
        userEmail: user?.email ?? 'dev-operator@fleetpulse.local',
        action: 'VEHICLE_UPDATED',
        entity: 'Vehicle',
        entityId: existing.id,
        meta: { registrationNumber: existing.registrationNumber, changes: Object.keys(body) },
      },
    });
    return updated;
  }

  @Post(':id/archive')
  async archive(@TenantId() tenantId: string, @Param('id') id: string, @CurrentUser() user?: AuthenticatedUser) {
    const existing = await this.prisma.vehicle.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Vehicle not found.');
    const archived = await this.prisma.vehicle.update({ where: { id: existing.id }, data: { archivedAt: new Date() } });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-operator@fleetpulse.local', action: 'VEHICLE_ARCHIVED', entity: 'Vehicle', entityId: existing.id },
    });
    return archived;
  }

  @Post(':id/restore')
  async restore(@TenantId() tenantId: string, @Param('id') id: string, @CurrentUser() user?: AuthenticatedUser) {
    const existing = await this.prisma.vehicle.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Vehicle not found.');
    const restored = await this.prisma.vehicle.update({ where: { id: existing.id }, data: { archivedAt: null } });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-operator@fleetpulse.local', action: 'VEHICLE_RESTORED', entity: 'Vehicle', entityId: existing.id },
    });
    return restored;
  }
}

@Module({
  imports: [DeviceOnboardingModule, DashboardModule],
  controllers: [
    VehiclesController,
    TrackingWorkspaceController,
    SensorCatalogController,
    VehicleSensorsController,
    VehicleGroupsController,
    ShiftsController,
    ViewModeController,
  ],
  providers: [ServerAddressService, ViewModeService],
  exports: [ServerAddressService, ViewModeService],
})
export class VehiclesModule {}
