import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import {
  assertNonEmptyString,
  assertOptionalString,
  parsePagination,
} from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/vehicles')
export class VehiclesController {
  constructor(private readonly prisma: PrismaService) {}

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

  @Get('groups')
  async groups(@TenantId() tenantId: string) {
    const groups = await this.prisma.vehicle.groupBy({
      by: ['vehicleGroup', 'branchName'],
      where: { tenantId, deletedAt: null, archivedAt: null },
      _count: { _all: true },
    });
    return { tenantId, groups };
  }

  @Get(':id')
  async detail(@TenantId() tenantId: string, @Param('id') id: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        gpsDevice: true,
        simResources: { include: { carrier: true } },
        drivers: true,
        driverAssignments: { include: { driver: true }, orderBy: { assignedAt: 'desc' }, take: 10 },
        fuelRecords: { where: { deletedAt: null, voidedAt: null }, orderBy: { at: 'desc' }, take: 10 },
        alerts: { where: { deletedAt: null }, orderBy: { occurredAt: 'desc' }, take: 10 },
        technicianTasks: { where: { deletedAt: null }, orderBy: { scheduledFor: 'desc' }, take: 10 },
        trips: { where: { deletedAt: null }, orderBy: { startAt: 'desc' }, take: 10 },
      },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    const [documents, auditLogs] = await Promise.all([
      this.prisma.document.findMany({ where: { tenantId, ownerType: 'VEHICLE', ownerId: vehicle.id, deletedAt: null } }),
      this.prisma.auditLog.findMany({ where: { tenantId, entity: 'Vehicle', entityId: vehicle.id }, orderBy: { at: 'desc' }, take: 20 }),
    ]);
    return { vehicle, documents, auditLogs };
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
        vehicleType: assertOptionalString(body.vehicleType, 'vehicleType', 60) ?? 'RIGID',
        vin: assertOptionalString(body.vin, 'vin', 40) ?? null,
        fuelType: assertOptionalString(body.fuelType, 'fuelType', 30) ?? 'DIESEL',
        isEv: Boolean(body.isEv),
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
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
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user?.userId ?? null,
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

@Module({ controllers: [VehiclesController] })
export class VehiclesModule {}
