import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { Prisma, SensorConnectionType, SensorReadingType } from '@prisma/client';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export async function resolveAuditUserId(
  tx: Prisma.TransactionClient | PrismaService,
  tenantId: string,
  userId?: string | null,
): Promise<string | null> {
  if (!userId) return null;
  const found = await tx.user.findFirst({ where: { id: userId, tenantId }, select: { id: true } });
  return found?.id ?? null;
}

export function computeCalibratedValue(
  raw: number,
  calibration?: { minVoltage?: number; maxVoltage?: number; minLiters?: number; maxLiters?: number; scale?: number; offset?: number } | null,
): number {
  if (!Number.isFinite(raw)) return 0;
  if (!calibration) return Number(raw.toFixed(3));
  if (
    calibration.minVoltage !== undefined &&
    calibration.maxVoltage !== undefined &&
    calibration.minLiters !== undefined &&
    calibration.maxLiters !== undefined &&
    calibration.maxVoltage > calibration.minVoltage
  ) {
    const ratio = (raw - calibration.minVoltage) / (calibration.maxVoltage - calibration.minVoltage);
    const clamped = Math.max(0, Math.min(1, ratio));
    return Number((calibration.minLiters + clamped * (calibration.maxLiters - calibration.minLiters) + (calibration.offset ?? 0)).toFixed(2));
  }
  const scale = calibration.scale ?? 1;
  const offset = calibration.offset ?? 0;
  return Number((raw * scale + offset).toFixed(3));
}

@Controller('api/sensors')
export class SensorCatalogController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('catalog')
  listCatalog(
    @Query('connectionType') connectionType?: string,
    @Query('category') category?: string,
    @Query('workHourCalculable') workHour?: string,
    @Query('search') search?: string,
  ) {
    const q = search?.trim();
    return this.prisma.sensorCatalog.findMany({
      where: {
        ...(connectionType ? { connectionType: connectionType.toUpperCase() as SensorConnectionType } : {}),
        ...(category ? { category: category.toUpperCase() } : {}),
        ...(workHour === 'true' ? { workHourCalculable: true } : {}),
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { code: { contains: q, mode: 'insensitive' } },
                { protocolRef: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
  }
}

@Controller('api/vehicles/:id/sensors')
export class VehicleSensorsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async getVehicleSensors(@TenantId() tenantId: string, @Param('id') vehicleId: string) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    return this.prisma.vehicleSensorBinding.findMany({
      where: { tenantId, vehicleId },
      include: { sensorCatalog: true },
      orderBy: [{ sensorCatalog: { category: 'asc' } }, { sensorCatalog: { name: 'asc' } }],
    });
  }

  @Put()
  async replaceVehicleSensors(
    @TenantId() tenantId: string,
    @Param('id') vehicleId: string,
    @Body()
    body: {
      bindings: Array<{
        sensorCatalogId: string;
        active?: boolean;
        connectionType?: SensorConnectionType;
        readingType?: SensorReadingType;
        workHourCalculation?: boolean;
        calibrationJson?: Record<string, unknown> | null;
        channelNo?: number;
        unit?: string | null;
      }>;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');
    if (!Array.isArray(body?.bindings)) {
      throw new BadRequestException('bindings array is required.');
    }

    const catalogIds = body.bindings.map((b) => b.sensorCatalogId);
    const catalogRows = await this.prisma.sensorCatalog.findMany({
      where: { id: { in: catalogIds } },
    });
    const catalogById = new Map(catalogRows.map((c) => [c.id, c]));

    await this.prisma.$transaction(async (tx) => {
      await tx.vehicleSensorBinding.deleteMany({ where: { tenantId, vehicleId } });
      for (const item of body.bindings) {
        const cat = catalogById.get(item.sensorCatalogId);
        if (!cat) continue;
        await tx.vehicleSensorBinding.create({
          data: {
            tenantId,
            vehicleId,
            sensorCatalogId: cat.id,
            active: item.active !== false,
            connectionType: item.connectionType ?? cat.connectionType,
            readingType: item.readingType ?? cat.readingType,
            workHourCalculation: Boolean(item.workHourCalculation),
            calibrationJson: (item.calibrationJson ?? undefined) as Prisma.InputJsonValue | undefined,
            channelNo: Math.max(1, Number(item.channelNo ?? 1) || 1),
            unit: item.unit ?? cat.defaultUnit ?? null,
          },
        });
      }
      const auditUserId = await resolveAuditUserId(tx, tenantId, user?.userId);
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: auditUserId,
          userEmail: user?.email ?? 'operator',
          action: 'VEHICLE_SENSORS_UPDATED',
          entity: 'Vehicle',
          entityId: vehicleId,
          meta: { count: body.bindings.length, registrationNumber: vehicle.registrationNumber },
        },
      });
    });

    return this.prisma.vehicleSensorBinding.findMany({
      where: { tenantId, vehicleId },
      include: { sensorCatalog: true },
      orderBy: [{ sensorCatalog: { name: 'asc' } }],
    });
  }
}

@Controller('api/vehicle-groups')
export class VehicleGroupsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.vehicleGroup.findMany({
      where: { tenantId },
      include: {
        _count: { select: { members: true } },
        members: {
          include: { vehicle: { select: { id: true, registrationNumber: true, name: true, status: true } } },
          take: 50,
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body() body: { name?: string; description?: string; color?: string },
  ) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('Group name is required.');
    return this.prisma.vehicleGroup.create({
      data: {
        tenantId,
        name,
        description: body.description?.trim() || null,
        color: body.color?.trim() || '#1D4ED8',
      },
    });
  }

  @Patch(':id')
  async update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { name?: string; description?: string; color?: string },
  ) {
    const existing = await this.prisma.vehicleGroup.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Vehicle group not found.');
    return this.prisma.vehicleGroup.update({
      where: { id },
      data: {
        ...(body.name?.trim() ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined ? { description: body.description?.trim() || null } : {}),
        ...(body.color?.trim() ? { color: body.color.trim() } : {}),
      },
    });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    const existing = await this.prisma.vehicleGroup.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Vehicle group not found.');
    await this.prisma.vehicleGroup.delete({ where: { id } });
    return { deleted: true, id };
  }

  @Put(':id/members')
  async setMembers(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { vehicleIds: string[] },
  ) {
    const existing = await this.prisma.vehicleGroup.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Vehicle group not found.');
    const validVehicles = await this.prisma.vehicle.findMany({
      where: { tenantId, deletedAt: null, id: { in: Array.isArray(body?.vehicleIds) ? body.vehicleIds : [] } },
      select: { id: true },
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.vehicleGroupMember.deleteMany({ where: { groupId: id } });
      if (validVehicles.length > 0) {
        await tx.vehicleGroupMember.createMany({
          data: validVehicles.map((v) => ({ groupId: id, vehicleId: v.id })),
          skipDuplicates: true,
        });
      }
    });
    return { groupId: id, memberCount: validVehicles.length };
  }
}

@Controller('api/shifts')
export class ShiftsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('groups')
  listGroups(@TenantId() tenantId: string) {
    return this.prisma.shiftGroup.findMany({
      where: { tenantId },
      include: { shifts: { orderBy: { startAt: 'asc' } }, _count: { select: { devices: true } } },
      orderBy: { name: 'asc' },
    });
  }

  @Post('groups')
  async createGroup(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name?: string;
      description?: string;
      shifts?: Array<{ name: string; startAt: string; endAt: string; daysMask?: number }>;
    },
  ) {
    const name = body.name?.trim();
    if (!name) throw new BadRequestException('Shift group name is required.');
    return this.prisma.shiftGroup.create({
      data: {
        tenantId,
        name,
        description: body.description?.trim() || null,
        shifts: {
          create: (body.shifts ?? []).map((s) => ({
            name: s.name.trim(),
            startAt: s.startAt,
            endAt: s.endAt,
            daysMask: Number(s.daysMask ?? 127),
          })),
        },
      },
      include: { shifts: true },
    });
  }

  @Delete('groups/:id')
  async deleteGroup(@TenantId() tenantId: string, @Param('id') id: string) {
    const existing = await this.prisma.shiftGroup.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Shift group not found.');
    await this.prisma.shiftGroup.delete({ where: { id } });
    return { deleted: true, id };
  }
}
