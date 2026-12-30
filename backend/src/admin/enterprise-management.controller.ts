import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import QRCode from 'qrcode';
import { Roles } from '../auth/jwt-auth.guard.js';
import { isPlatformOwner } from '../auth/roles.js';
import { maskImei, parseValidImei } from '../common/imei.js';
import { CurrentUser, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { GatewayService } from '../gateway/gateway.module.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface SensorBindingInput {
  sensorCatalogId?: string;
  sensorCode?: string;
  active?: boolean;
  connectionType?: 'ANALOG' | 'DIGITAL' | 'CAN' | 'IBUTTON' | 'RFID' | 'BLE' | 'WIRELESS';
  connectedSensorId?: string | null;
  readingType?: 'DIRECT' | 'DERIVED' | 'ACCUMULATED';
  workHourCalculation?: boolean;
  calibrationJson?: unknown;
  channelNo?: number;
  unit?: string | null;
}

interface VehicleUpsertPayload {
  tenantId?: string;
  companyId?: string;
  branchId?: string | null;
  branchName?: string;
  registrationNumber?: string;
  plateNumber?: string;
  name?: string;
  vehicleCategory?: 'MOVABLE' | 'IMMOVABLE';
  vehicleType?: string;
  category?: string;
  color?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  vehicleGroup?: string | null;
  manufactureDate?: string | null;
  purchaseDate?: string | null;
  installationDate?: string | null;
  weightCapacityKg?: number | null;
  fuelType?: string;
  companyAverageL100Km?: number | null;
  distanceBasedFuelConsumptionKm?: number | null;
  durationBasedFuelConsumptionMin?: number | null;
  fuelIdlingConsumptionLph?: number | null;
  engineNumber?: string | null;
  vin?: string | null;
  odometerKm?: number;
  passengerSeats?: number | null;
  rfidTimeoutSec?: number;
  sleepModeDurationMin?: number | null;
  deviceTimezone?: string;
  device?: {
    imei?: string;
    modelId?: string;
    deviceModelId?: string;
    serialNumber?: string | null;
    simNumber?: string | null;
    secondarySimNumber?: string | null;
    apn?: string | null;
    apnUsername?: string | null;
    apnPassword?: string | null;
    status?: string;
    installationDate?: string | null;
    expiryDate?: string | null;
    deviceName?: string | null;
    speedDetectionSource?: 'FROM_DEVICE' | 'FROM_SERVER';
  } | null;
  sensors?: SensorBindingInput[];
}

function parseOptionalDate(val: string | null | undefined): Date | null {
  if (!val || !String(val).trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

/**
 * Enterprise Hierarchy (Reseller → Company/Tenant → Branch), Sensor Catalog,
 * Tabbed Vehicle+Device+Sensor CRUD, and Vehicle QR Code download endpoints.
 * Strictly isolated by role & tenantId. Does NOT touch TCP gateway :6027 or JWT auth.
 */
@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/admin')
export class EnterpriseManagementController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: GatewayService,
  ) {}

  private async getAllowedTenantIds(user: AuthenticatedUser | undefined): Promise<string[] | null> {
    if (!user || isPlatformOwner(user.role)) return null;
    const reseller = await this.prisma.reseller.findFirst({
      where: { contactEmail: { equals: user.email, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!reseller) return [];
    const tenants = await this.prisma.tenant.findMany({
      where: { resellerId: reseller.id },
      select: { id: true },
    });
    return tenants.map((t) => t.id);
  }

  private async assertTenantAccess(user: AuthenticatedUser | undefined, tenantId: string): Promise<void> {
    const allowed = await this.getAllowedTenantIds(user);
    if (allowed !== null && !allowed.includes(tenantId)) {
      throw new ForbiddenException('Access denied for the specified company/tenant.');
    }
  }

  // ── Resellers (update/delete complement existing GET/POST in AdminController) ──
  @Roles('SUPER_ADMIN')
  @Patch('resellers/:id')
  async updateReseller(
    @Param('id') id: string,
    @Body() body: { name?: string; contactEmail?: string; region?: string; commissionPct?: number; isActive?: boolean },
  ) {
    const existing = await this.prisma.reseller.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Reseller not found.');
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = body.name.trim();
    if (body.contactEmail !== undefined) {
      const email = body.contactEmail.trim();
      if (!email.includes('@')) throw new BadRequestException('Valid contactEmail is required.');
      data.contactEmail = email;
    }
    if (body.region !== undefined) data.region = body.region.trim() || 'ap-southeast-2';
    if (body.commissionPct !== undefined) {
      const c = Number(body.commissionPct);
      if (!Number.isFinite(c) || c < 0 || c > 100) throw new BadRequestException('commissionPct must be 0–100.');
      data.commissionPct = c;
    }
    if (body.isActive !== undefined) data.isActive = Boolean(body.isActive);
    return this.prisma.reseller.update({ where: { id }, data });
  }

  @Roles('SUPER_ADMIN')
  @Delete('resellers/:id')
  async deleteReseller(@Param('id') id: string) {
    const existing = await this.prisma.reseller.findUnique({
      where: { id },
      include: { _count: { select: { tenants: true } } },
    });
    if (!existing) throw new NotFoundException('Reseller not found.');
    if (existing._count.tenants > 0) {
      throw new ConflictException('Reassign or remove all companies linked to this reseller before deleting.');
    }
    await this.prisma.reseller.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ── Companies (Tenants) cascading list & update ──
  @Get('companies')
  async listCompanies(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('resellerId') resellerId?: string,
  ) {
    const allowed = await this.getAllowedTenantIds(user);
    const companies = await this.prisma.tenant.findMany({
      where: {
        ...(allowed !== null ? { id: { in: allowed } } : {}),
        ...(resellerId ? { resellerId } : {}),
      },
      include: {
        reseller: { select: { id: true, name: true, code: true } },
        _count: { select: { vehicles: true, branches: true, users: true } },
      },
      orderBy: { name: 'asc' },
    });
    return {
      companies: companies.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        region: t.region,
        isActive: t.isActive,
        billingStatus: t.billingStatus,
        planCode: t.planCode,
        resellerId: t.resellerId,
        reseller: t.reseller,
        counts: t._count,
      })),
    };
  }

  // ── Branches CRUD (tenant-isolated) ──
  @Get('branches')
  async listBranches(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('companyId') companyId?: string,
    @Query('tenantId') tenantId?: string,
  ) {
    const targetTenant = (companyId ?? tenantId)?.trim() || undefined;
    const allowed = await this.getAllowedTenantIds(user);
    if (targetTenant && allowed !== null && !allowed.includes(targetTenant)) {
      return { branches: [] };
    }
    const branches = await this.prisma.branch.findMany({
      where: targetTenant ? { tenantId: targetTenant } : allowed !== null ? { tenantId: { in: allowed } } : {},
      include: {
        tenant: { select: { id: true, name: true } },
        _count: { select: { vehicles: true } },
      },
      orderBy: { name: 'asc' },
    });
    return { branches };
  }

  @Roles('SUPER_ADMIN')
  @Post('branches')
  async createBranch(
    @Body()
    body: {
      companyId?: string;
      tenantId?: string;
      code?: string;
      name?: string;
      city?: string;
      address?: string;
      timezone?: string;
      contactPerson?: string;
    },
  ) {
    const tenantId = (body.companyId ?? body.tenantId)?.trim();
    const name = String(body.name ?? '').trim();
    if (!tenantId) throw new BadRequestException('companyId is required.');
    if (name.length < 2) throw new BadRequestException('Branch name must be at least 2 characters.');
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, region: true } });
    if (!tenant) throw new NotFoundException('Company/tenant not found.');
    const code = (body.code?.trim() || `BR-${Date.now().toString(36)}`).toUpperCase().slice(0, 32);
    return this.prisma.branch.create({
      data: {
        tenantId,
        code,
        name,
        city: body.city?.trim() || null,
        address: body.address?.trim() || null,
        region: tenant.region || 'ap-southeast-2',
        timezone: body.timezone?.trim() || 'Australia/Sydney',
        contactPerson: body.contactPerson?.trim() || null,
        isActive: true,
      },
    });
  }

  @Roles('SUPER_ADMIN')
  @Patch('branches/:id')
  async updateBranch(
    @Param('id') id: string,
    @Body() body: { name?: string; city?: string; address?: string; timezone?: string; contactPerson?: string; isActive?: boolean },
  ) {
    const existing = await this.prisma.branch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Branch not found.');
    return this.prisma.branch.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.city !== undefined ? { city: body.city?.trim() || null } : {}),
        ...(body.address !== undefined ? { address: body.address?.trim() || null } : {}),
        ...(body.timezone !== undefined ? { timezone: body.timezone?.trim() || 'Australia/Sydney' } : {}),
        ...(body.contactPerson !== undefined ? { contactPerson: body.contactPerson?.trim() || null } : {}),
        ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
      },
    });
  }

  @Roles('SUPER_ADMIN')
  @Delete('branches/:id')
  async deleteBranch(@Param('id') id: string) {
    const existing = await this.prisma.branch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Branch not found.');
    await this.prisma.branch.delete({ where: { id } });
    return { deleted: true, id };
  }

  // ── Sensor Catalog ──
  @Get('sensor-catalog')
  async listSensorCatalog() {
    const sensors = await this.prisma.sensorCatalog.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] });
    return { sensors };
  }

  // ── Enterprise Vehicle List & Detail ──
  @Get('enterprise-vehicles')
  async listEnterpriseVehicles(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('search') search?: string,
    @Query('resellerId') resellerId?: string,
    @Query('companyId') companyId?: string,
    @Query('branchId') branchId?: string,
    @Query('status') status?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const allowed = await this.getAllowedTenantIds(user);
    if (companyId && allowed !== null && !allowed.includes(companyId)) {
      return { page: 1, pageSize: 25, total: 0, vehicles: [] };
    }
    const page = Math.max(1, Number.parseInt(pageRaw ?? '1', 10) || 1);
    const pageSize = Math.min(200, Math.max(1, Number.parseInt(pageSizeRaw ?? '25', 10) || 25));
    const q = search?.trim();
    const where = {
      deletedAt: null,
      ...(companyId
        ? { tenantId: companyId }
        : allowed !== null
          ? { tenantId: { in: allowed } }
          : {}),
      ...(resellerId ? { tenant: { resellerId } } : {}),
      ...(branchId ? { branchId } : {}),
      ...(status ? { status: status.toUpperCase() as 'RUNNING' | 'IDLE' | 'STOPPED' | 'INACTIVE' | 'NO_DATA' } : {}),
      ...(q
        ? {
            OR: [
              { registrationNumber: { contains: q, mode: 'insensitive' as const } },
              { name: { contains: q, mode: 'insensitive' as const } },
              { companyName: { contains: q, mode: 'insensitive' as const } },
              { gpsDevice: { imei: { contains: q, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.vehicle.count({ where }),
      this.prisma.vehicle.findMany({
        where,
        include: {
          tenant: { select: { id: true, name: true, resellerId: true, reseller: { select: { id: true, name: true } } } },
          branch: { select: { id: true, name: true, timezone: true } },
          gpsDevice: {
            include: {
              deviceModel: { select: { id: true, brand: true, model: true, protocol: true, defaultPort: true } },
              simCards: { where: { deletedAt: null }, take: 1, select: { iccid: true, phoneNumber: true, apn: true, carrier: true } },
            },
          },
          _count: { select: { sensorBindings: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      page,
      pageSize,
      total,
      vehicles: rows.map((v) => ({
        id: v.id,
        companyId: v.tenantId,
        companyName: v.tenant.name,
        resellerId: v.tenant.resellerId,
        resellerName: v.tenant.reseller?.name ?? null,
        branchId: v.branchId,
        branchName: v.branch?.name ?? v.branchName,
        vehicleName: v.name,
        plateNumber: v.registrationNumber,
        vehicleCategory: v.vehicleCategory,
        vehicleType: v.vehicleType,
        status: v.status,
        imeiMasked: v.gpsDevice ? maskImei(v.gpsDevice.imei) : null,
        simNumber: v.gpsDevice?.simCards[0]?.phoneNumber ?? v.gpsDevice?.simCards[0]?.iccid ?? v.gpsDevice?.secondarySimNumber ?? null,
        deviceType: v.gpsDevice?.deviceModel
          ? `${v.gpsDevice.deviceModel.brand} ${v.gpsDevice.deviceModel.model}`
          : (v.gpsDevice?.model ?? null),
        protocol: v.gpsDevice?.protocol ?? null,
        serverHost: v.gpsDevice?.serverAddress ?? null,
        serverPort: v.gpsDevice?.serverPort ?? null,
        distanceCounterKm: v.distanceCounterKm,
        speedDetectionSource: v.gpsDevice?.speedDetectionSource ?? 'FROM_DEVICE',
        deviceTimezone: v.deviceTimezone || v.branch?.timezone || 'Australia/Sydney',
        createdAt: v.createdAt,
        installationDate: v.gpsDevice?.installationDate ?? v.installationDate ?? null,
        expiryDate: v.gpsDevice?.expiryDate ?? null,
        sensorCount: v._count.sensorBindings,
        isOnline: v.gpsDevice?.isOnline ?? false,
      })),
    };
  }

  @Get('enterprise-vehicles/:id')
  async getEnterpriseVehicle(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
  ) {
    const v = await this.prisma.vehicle.findUnique({
      where: { id },
      include: {
        tenant: { select: { id: true, name: true, resellerId: true } },
        branch: { select: { id: true, name: true, timezone: true } },
        gpsDevice: {
          include: {
            deviceModel: true,
            simCards: { where: { deletedAt: null }, take: 1 },
          },
        },
        sensorBindings: {
          include: { sensorCatalog: true },
          orderBy: { sensorCatalog: { name: 'asc' } },
        },
      },
    });
    if (!v || v.deletedAt) throw new NotFoundException('Vehicle not found.');
    await this.assertTenantAccess(user, v.tenantId);
    return {
      vehicle: {
        id: v.id,
        resellerId: v.tenant.resellerId,
        companyId: v.tenantId,
        branchId: v.branchId,
        branchName: v.branch?.name ?? v.branchName,
        name: v.name,
        plateNumber: v.registrationNumber,
        vehicleCategory: v.vehicleCategory ?? 'MOVABLE',
        vehicleType: v.vehicleType ?? 'CAR',
        color: v.color,
        make: v.make,
        model: v.model,
        year: v.year,
        vehicleGroup: v.vehicleGroup,
        manufactureDate: v.manufactureDate,
        purchaseDate: v.purchaseDate,
        installationDate: v.installationDate,
        weightCapacityKg: v.weightCapacityKg,
        fuelType: v.fuelType,
        companyAverageL100Km: v.companyAverageL100Km,
        distanceBasedFuelConsumptionKm: v.distanceBasedFuelConsumptionKm,
        durationBasedFuelConsumptionMin: v.durationBasedFuelConsumptionMin,
        fuelIdlingConsumptionLph: Number(v.fuelIdlingConsumptionLph),
        engineNumber: v.engineNumber,
        vin: v.vin,
        odometerKm: v.odometerKm,
        passengerSeats: v.passengerSeats,
        rfidTimeoutSec: v.rfidTimeoutSec,
        sleepModeDurationMin: v.sleepModeDurationMin,
        deviceTimezone: v.deviceTimezone,
      },
      device: v.gpsDevice
        ? {
            id: v.gpsDevice.id,
            imei: v.gpsDevice.imei,
            deviceModelId: v.gpsDevice.modelId,
            modelName: v.gpsDevice.model,
            protocol: v.gpsDevice.protocol,
            serialNumber: v.gpsDevice.serialNumber,
            simNumber: v.gpsDevice.simCards[0]?.iccid ?? '',
            secondarySimNumber: v.gpsDevice.secondarySimNumber ?? '',
            apn: v.gpsDevice.apn ?? v.gpsDevice.simCards[0]?.apn ?? 'telstra.iot',
            apnUsername: v.gpsDevice.apnUsername ?? '',
            apnPassword: v.gpsDevice.apnPassword ?? '',
            serverHost: v.gpsDevice.serverAddress ?? 'gps.fleetpulse.com.au',
            serverPort: v.gpsDevice.serverPort ?? v.gpsDevice.deviceModel?.defaultPort ?? null,
            status: v.gpsDevice.status,
            installationDate: v.gpsDevice.installationDate,
            expiryDate: v.gpsDevice.expiryDate,
            deviceName: v.gpsDevice.deviceName,
            speedDetectionSource: v.gpsDevice.speedDetectionSource,
          }
        : null,
      sensors: v.sensorBindings.map((b) => ({
        id: b.id,
        sensorCatalogId: b.sensorCatalogId,
        sensorCode: b.sensorCatalog.code,
        sensorName: b.sensorCatalog.name,
        active: b.active,
        connectionType: b.connectionType,
        connectedSensorId: b.connectedSensorId,
        readingType: b.readingType,
        workHourCalculation: b.workHourCalculation,
        calibrationJson: b.calibrationJson,
        channelNo: b.channelNo,
        unit: b.unit ?? b.sensorCatalog.defaultUnit,
      })),
    };
  }

  private async resolveModelServer(modelId: string | undefined) {
    if (!modelId) return null;
    const model = await this.prisma.gpsDeviceModel.findUnique({
      where: { id: modelId },
      include: { protocolFamily: { include: { endpoints: { where: { isActive: true } } } } },
    });
    if (!model) throw new BadRequestException(`Unknown deviceModelId '${modelId}'.`);
    const prodEp =
      model.protocolFamily?.endpoints.find((e) => e.environment === 'PROD' && e.transport === model.protocolFamily?.defaultTransport) ??
      model.protocolFamily?.endpoints.find((e) => e.environment === 'PROD') ??
      null;
    const listenerPort = this.gateway.adapterRegistry.getInternalListenerPort(model.protocol);
    return {
      model,
      serverHost:
        model.defaultServerHost?.trim() ||
        prodEp?.host ||
        process.env.PUBLIC_TELEMETRY_HOST?.trim() ||
        'gps.fleetpulse.com.au',
      serverPort: listenerPort ?? prodEp?.port ?? model.defaultPort,
    };
  }

  private async upsertSensors(
    tx: Pick<PrismaService, 'sensorCatalog' | 'vehicleSensorBinding'>,
    tenantId: string,
    vehicleId: string,
    sensors: SensorBindingInput[],
  ) {
    const catalog = await tx.sensorCatalog.findMany();
    const byId = new Map(catalog.map((c) => [c.id, c]));
    const byCode = new Map(catalog.map((c) => [c.code.toLowerCase(), c]));

    await tx.vehicleSensorBinding.deleteMany({ where: { vehicleId } });
    for (const s of sensors) {
      const cat = s.sensorCatalogId ? byId.get(s.sensorCatalogId) : s.sensorCode ? byCode.get(s.sensorCode.toLowerCase()) : undefined;
      if (!cat) continue;
      await tx.vehicleSensorBinding.create({
        data: {
          tenantId,
          vehicleId,
          sensorCatalogId: cat.id,
          active: Boolean(s.active),
          connectionType: s.connectionType ?? cat.connectionType,
          connectedSensorId: s.connectedSensorId || null,
          readingType: s.readingType ?? cat.readingType,
          workHourCalculation: Boolean(s.workHourCalculation),
          calibrationJson: (s.calibrationJson ?? null) as object | undefined,
          channelNo: s.channelNo ?? 1,
          unit: s.unit ?? cat.defaultUnit ?? null,
        },
      });
    }
  }

  @Roles('SUPER_ADMIN')
  @Post('enterprise-vehicles')
  async createEnterpriseVehicle(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: VehicleUpsertPayload,
  ) {
    const tenantId = (body.companyId ?? body.tenantId)?.trim();
    const plateNumber = (body.plateNumber ?? body.registrationNumber ?? '').trim().toUpperCase();
    const name = (body.name ?? plateNumber).trim();
    if (!tenantId) throw new BadRequestException('companyId is required.');
    if (!plateNumber) throw new BadRequestException('plateNumber is required.');

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } });
    if (!tenant) throw new NotFoundException('Company/tenant not found.');

    let branchName = body.branchName?.trim() || 'Sydney Metro Hub';
    if (body.branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { id: body.branchId, tenantId } });
      if (!branch) throw new BadRequestException('Selected branch does not belong to the chosen company.');
      branchName = branch.name;
    }

    const imeiRaw = body.device?.imei?.trim() ?? '';
    let validImei: string | null = null;
    if (imeiRaw) {
      const parsedImei = parseValidImei(imeiRaw);
      if (!parsedImei.ok || parsedImei.imei.length !== 15) {
        throw new BadRequestException('IMEI must be exactly 15 numeric digits.');
      }
      validImei = parsedImei.imei;
      const dup = await this.prisma.gpsDevice.findFirst({ where: { imei: validImei }, select: { id: true } });
      if (dup) throw new ConflictException(`IMEI ${maskImei(validImei)} is already registered.`);
    }

    const modelInfo = await this.resolveModelServer(body.device?.deviceModelId ?? body.device?.modelId);

    const created = await this.prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.create({
        data: {
          tenantId,
          companyName: tenant.name,
          branchId: body.branchId || null,
          branchName,
          registrationNumber: plateNumber,
          name,
          vehicleCategory: body.vehicleCategory === 'IMMOVABLE' ? 'IMMOVABLE' : 'MOVABLE',
          vehicleType: body.vehicleType?.trim() || 'CAR',
          vehicleGroup: body.vehicleGroup?.trim() || null,
          color: body.color?.trim() || null,
          make: body.make?.trim() || null,
          model: body.model?.trim() || null,
          year: parseOptionalNumber(body.year) ? Math.trunc(Number(body.year)) : null,
          manufactureDate: parseOptionalDate(body.manufactureDate),
          purchaseDate: parseOptionalDate(body.purchaseDate),
          installationDate: parseOptionalDate(body.installationDate ?? body.device?.installationDate),
          weightCapacityKg: parseOptionalNumber(body.weightCapacityKg),
          fuelType: body.fuelType?.trim() || 'DIESEL',
          companyAverageL100Km: parseOptionalNumber(body.companyAverageL100Km),
          distanceBasedFuelConsumptionKm: parseOptionalNumber(body.distanceBasedFuelConsumptionKm),
          durationBasedFuelConsumptionMin: parseOptionalNumber(body.durationBasedFuelConsumptionMin),
          ...(parseOptionalNumber(body.fuelIdlingConsumptionLph) !== null
            ? { fuelIdlingConsumptionLph: parseOptionalNumber(body.fuelIdlingConsumptionLph) as number }
            : {}),
          engineNumber: body.engineNumber?.trim() || null,
          vin: body.vin?.trim() || null,
          odometerKm: parseOptionalNumber(body.odometerKm) ?? 0,
          passengerSeats: parseOptionalNumber(body.passengerSeats) ? Math.trunc(Number(body.passengerSeats)) : null,
          rfidTimeoutSec: parseOptionalNumber(body.rfidTimeoutSec) ? Math.trunc(Number(body.rfidTimeoutSec)) : 120,
          sleepModeDurationMin: parseOptionalNumber(body.sleepModeDurationMin) ? Math.trunc(Number(body.sleepModeDurationMin)) : null,
          deviceTimezone: body.deviceTimezone?.trim() || 'Australia/Sydney',
          status: 'NO_DATA',
        },
      });

      let gpsDevice = null;
      if (validImei) {
        gpsDevice = await tx.gpsDevice.create({
          data: {
            tenantId,
            vehicleId: vehicle.id,
            imei: validImei,
            modelId: modelInfo?.model.id ?? null,
            model: modelInfo ? `${modelInfo.model.brand} ${modelInfo.model.model}` : null,
            protocol: modelInfo?.model.protocol ?? 'teltonika',
            serialNumber: body.device?.serialNumber?.trim() || null,
            secondarySimNumber: body.device?.secondarySimNumber?.trim() || null,
            apn: body.device?.apn?.trim() || 'telstra.iot',
            apnUsername: body.device?.apnUsername?.trim() || null,
            apnPassword: body.device?.apnPassword || null,
            serverAddress: modelInfo?.serverHost ?? 'gps.fleetpulse.com.au',
            serverPort: modelInfo?.serverPort ?? 6027,
            status: body.device?.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
            deviceName: body.device?.deviceName?.trim() || name,
            speedDetectionSource: body.device?.speedDetectionSource === 'FROM_SERVER' ? 'FROM_SERVER' : 'FROM_DEVICE',
            installationDate: parseOptionalDate(body.device?.installationDate ?? body.installationDate),
            expiryDate: parseOptionalDate(body.device?.expiryDate),
          },
        });
        if (body.device?.simNumber?.trim()) {
          const iccid = body.device.simNumber.trim();
          await tx.simCard.upsert({
            where: { tenantId_iccid: { tenantId, iccid } },
            update: {
              assignedToDeviceId: gpsDevice.id,
              assignedToVehicleId: vehicle.id,
              apn: body.device?.apn?.trim() || 'telstra.iot',
            },
            create: {
              tenantId,
              iccid,
              carrier: 'Telstra IoT',
              apn: body.device?.apn?.trim() || 'telstra.iot',
              assignedToDeviceId: gpsDevice.id,
              assignedToVehicleId: vehicle.id,
              status: 'ACTIVE',
            },
          });
        }
      }

      if (Array.isArray(body.sensors) && body.sensors.length > 0) {
        await this.upsertSensors(tx, tenantId, vehicle.id, body.sensors);
      }

      await tx.auditLog.create({
        data: {
          tenantId,
          userEmail: user?.email ?? 'super@fleetpulse.com.au',
          action: 'ENTERPRISE_VEHICLE_CREATED',
          entity: 'Vehicle',
          entityId: vehicle.id,
          meta: { plateNumber, hasDevice: Boolean(gpsDevice), sensorCount: body.sensors?.length ?? 0 },
        },
      });
      return { vehicle, gpsDevice };
    });

    return {
      id: created.vehicle.id,
      plateNumber: created.vehicle.registrationNumber,
      deviceId: created.gpsDevice?.id ?? null,
      imeiMasked: created.gpsDevice ? maskImei(created.gpsDevice.imei) : null,
      serverHost: created.gpsDevice?.serverAddress ?? null,
      serverPort: created.gpsDevice?.serverPort ?? null,
    };
  }

  @Roles('SUPER_ADMIN')
  @Patch('enterprise-vehicles/:id')
  async updateEnterpriseVehicle(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: VehicleUpsertPayload,
  ) {
    const existing = await this.prisma.vehicle.findUnique({
      where: { id },
      include: { gpsDevice: true },
    });
    if (!existing || existing.deletedAt) throw new NotFoundException('Vehicle not found.');
    const targetTenantId = (body.companyId ?? body.tenantId)?.trim() || existing.tenantId;
    const tenant = await this.prisma.tenant.findUnique({ where: { id: targetTenantId }, select: { id: true, name: true } });
    if (!tenant) throw new NotFoundException('Company/tenant not found.');

    let branchName = body.branchName?.trim() || existing.branchName;
    if (body.branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { id: body.branchId, tenantId: targetTenantId } });
      if (!branch) throw new BadRequestException('Selected branch does not belong to the chosen company.');
      branchName = branch.name;
    }

    const imeiRaw = body.device?.imei?.trim() ?? '';
    let validImei: string | null = null;
    if (imeiRaw) {
      const parsedImei = parseValidImei(imeiRaw);
      if (!parsedImei.ok || parsedImei.imei.length !== 15) {
        throw new BadRequestException('IMEI must be exactly 15 numeric digits.');
      }
      validImei = parsedImei.imei;
      const dup = await this.prisma.gpsDevice.findFirst({
        where: { imei: validImei, ...(existing.gpsDevice ? { id: { not: existing.gpsDevice.id } } : {}) },
        select: { id: true },
      });
      if (dup) throw new ConflictException(`IMEI ${maskImei(validImei)} is already registered to another vehicle.`);
    }

    const modelInfo = await this.resolveModelServer(body.device?.deviceModelId ?? body.device?.modelId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const plateNumber = (body.plateNumber ?? body.registrationNumber ?? existing.registrationNumber).trim().toUpperCase();
      const vehicle = await tx.vehicle.update({
        where: { id },
        data: {
          tenantId: targetTenantId,
          companyName: tenant.name,
          ...(body.branchId !== undefined ? { branchId: body.branchId || null, branchName } : {}),
          registrationNumber: plateNumber,
          ...(body.name !== undefined ? { name: body.name.trim() || plateNumber } : {}),
          ...(body.vehicleCategory !== undefined ? { vehicleCategory: body.vehicleCategory === 'IMMOVABLE' ? 'IMMOVABLE' : 'MOVABLE' } : {}),
          ...(body.vehicleType !== undefined ? { vehicleType: body.vehicleType.trim() || 'CAR' } : {}),
          ...(body.vehicleGroup !== undefined ? { vehicleGroup: body.vehicleGroup?.trim() || null } : {}),
          ...(body.color !== undefined ? { color: body.color?.trim() || null } : {}),
          ...(body.make !== undefined ? { make: body.make?.trim() || null } : {}),
          ...(body.model !== undefined ? { model: body.model?.trim() || null } : {}),
          ...(body.year !== undefined ? { year: parseOptionalNumber(body.year) ? Math.trunc(Number(body.year)) : null } : {}),
          ...(body.manufactureDate !== undefined ? { manufactureDate: parseOptionalDate(body.manufactureDate) } : {}),
          ...(body.purchaseDate !== undefined ? { purchaseDate: parseOptionalDate(body.purchaseDate) } : {}),
          ...(body.installationDate !== undefined ? { installationDate: parseOptionalDate(body.installationDate) } : {}),
          ...(body.weightCapacityKg !== undefined ? { weightCapacityKg: parseOptionalNumber(body.weightCapacityKg) } : {}),
          ...(body.fuelType !== undefined ? { fuelType: body.fuelType.trim() || 'DIESEL' } : {}),
          ...(body.companyAverageL100Km !== undefined ? { companyAverageL100Km: parseOptionalNumber(body.companyAverageL100Km) } : {}),
          ...(body.distanceBasedFuelConsumptionKm !== undefined ? { distanceBasedFuelConsumptionKm: parseOptionalNumber(body.distanceBasedFuelConsumptionKm) } : {}),
          ...(body.durationBasedFuelConsumptionMin !== undefined ? { durationBasedFuelConsumptionMin: parseOptionalNumber(body.durationBasedFuelConsumptionMin) } : {}),
          ...(body.fuelIdlingConsumptionLph !== undefined && parseOptionalNumber(body.fuelIdlingConsumptionLph) !== null
            ? { fuelIdlingConsumptionLph: parseOptionalNumber(body.fuelIdlingConsumptionLph) as number }
            : {}),
          ...(body.engineNumber !== undefined ? { engineNumber: body.engineNumber?.trim() || null } : {}),
          ...(body.vin !== undefined ? { vin: body.vin?.trim() || null } : {}),
          ...(body.odometerKm !== undefined && parseOptionalNumber(body.odometerKm) !== null
            ? { odometerKm: parseOptionalNumber(body.odometerKm) as number }
            : {}),
          ...(body.passengerSeats !== undefined ? { passengerSeats: parseOptionalNumber(body.passengerSeats) ? Math.trunc(Number(body.passengerSeats)) : null } : {}),
          ...(body.rfidTimeoutSec !== undefined && parseOptionalNumber(body.rfidTimeoutSec) !== null
            ? { rfidTimeoutSec: Math.trunc(Number(body.rfidTimeoutSec)) }
            : {}),
          ...(body.sleepModeDurationMin !== undefined ? { sleepModeDurationMin: parseOptionalNumber(body.sleepModeDurationMin) ? Math.trunc(Number(body.sleepModeDurationMin)) : null } : {}),
          ...(body.deviceTimezone !== undefined ? { deviceTimezone: body.deviceTimezone.trim() || 'Australia/Sydney' } : {}),
        },
      });

      if (body.device && validImei) {
        const deviceData = {
          tenantId: targetTenantId,
          vehicleId: vehicle.id,
          imei: validImei,
          ...(modelInfo
            ? {
                modelId: modelInfo.model.id,
                model: `${modelInfo.model.brand} ${modelInfo.model.model}`,
                protocol: modelInfo.model.protocol,
                serverAddress: modelInfo.serverHost,
                serverPort: modelInfo.serverPort,
              }
            : {}),
          serialNumber: body.device.serialNumber?.trim() || null,
          secondarySimNumber: body.device.secondarySimNumber?.trim() || null,
          apn: body.device.apn?.trim() || 'telstra.iot',
          apnUsername: body.device.apnUsername?.trim() || null,
          apnPassword: body.device.apnPassword || null,
          status: body.device.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
          deviceName: body.device.deviceName?.trim() || vehicle.name,
          speedDetectionSource: body.device.speedDetectionSource === 'FROM_SERVER' ? 'FROM_SERVER' as const : 'FROM_DEVICE' as const,
          installationDate: parseOptionalDate(body.device.installationDate ?? body.installationDate),
          expiryDate: parseOptionalDate(body.device.expiryDate),
        };
        const savedDev = existing.gpsDevice
          ? await tx.gpsDevice.update({ where: { id: existing.gpsDevice.id }, data: deviceData })
          : await tx.gpsDevice.create({ data: deviceData });
        if (body.device.simNumber?.trim()) {
          const iccid = body.device.simNumber.trim();
          await tx.simCard.upsert({
            where: { tenantId_iccid: { tenantId: targetTenantId, iccid } },
            update: { assignedToDeviceId: savedDev.id, assignedToVehicleId: vehicle.id, apn: body.device.apn?.trim() || 'telstra.iot' },
            create: {
              tenantId: targetTenantId,
              iccid,
              carrier: 'Telstra IoT',
              apn: body.device.apn?.trim() || 'telstra.iot',
              assignedToDeviceId: savedDev.id,
              assignedToVehicleId: vehicle.id,
              status: 'ACTIVE',
            },
          });
        }
      }

      if (Array.isArray(body.sensors)) {
        await this.upsertSensors(tx, targetTenantId, vehicle.id, body.sensors);
      }

      await tx.auditLog.create({
        data: {
          tenantId: targetTenantId,
          userEmail: user?.email ?? 'super@fleetpulse.com.au',
          action: 'ENTERPRISE_VEHICLE_UPDATED',
          entity: 'Vehicle',
          entityId: vehicle.id,
          meta: { plateNumber: vehicle.registrationNumber, sensorCount: body.sensors?.length ?? undefined },
        },
      });
      return vehicle;
    });

    return { id: updated.id, plateNumber: updated.registrationNumber, updated: true };
  }

  @Roles('SUPER_ADMIN')
  @Put('vehicles/:id/sensors')
  async replaceVehicleSensors(
    @Param('id') id: string,
    @Body() body: { sensors?: SensorBindingInput[] },
  ) {
    const vehicle = await this.prisma.vehicle.findUnique({ where: { id }, select: { id: true, tenantId: true } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    await this.prisma.$transaction(async (tx) => {
      await this.upsertSensors(tx, vehicle.tenantId, vehicle.id, body.sensors ?? []);
    });
    const bindings = await this.prisma.vehicleSensorBinding.findMany({
      where: { vehicleId: id },
      include: { sensorCatalog: true },
    });
    return { vehicleId: id, count: bindings.length, sensors: bindings };
  }

  @Get('vehicles/:id/qr')
  async downloadVehicleQr(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const vehicle = await this.prisma.vehicle.findUnique({
      where: { id },
      include: { gpsDevice: { select: { imei: true, protocol: true, model: true, serverAddress: true, serverPort: true } } },
    });
    if (!vehicle || vehicle.deletedAt) throw new NotFoundException('Vehicle not found.');
    await this.assertTenantAccess(user, vehicle.tenantId);

    const payload = JSON.stringify({
      app: 'FleetPulse',
      plate: vehicle.registrationNumber,
      name: vehicle.name,
      imeiMasked: vehicle.gpsDevice ? maskImei(vehicle.gpsDevice.imei) : null,
      model: vehicle.gpsDevice?.model ?? null,
      protocol: vehicle.gpsDevice?.protocol ?? null,
      server: vehicle.gpsDevice ? `${vehicle.gpsDevice.serverAddress ?? 'gps.fleetpulse.com.au'}:${vehicle.gpsDevice.serverPort ?? ''}` : null,
    });
    const png = await QRCode.toBuffer(payload, { width: 400, margin: 2 });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="fleetpulse-${vehicle.registrationNumber.replace(/[^A-Za-z0-9-_]/g, '_')}-qr.png"`);
    res.send(png);
  }
}
