import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { assertNonEmptyString } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface TyreMeta {
  brand: string;
  size: string;
  position: string;
  pressurePsi: number | null;
  temperatureC: number | null;
  treadDepthMm: number | null;
  dotCode?: string | null;
  notes?: string | null;
}

function parseMeta(raw: string | null): TyreMeta {
  if (!raw) {
    return { brand: 'Unknown', size: '295/80R22.5', position: 'SPARE', pressurePsi: null, temperatureC: null, treadDepthMm: null };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<TyreMeta>;
    return {
      brand: parsed.brand ?? 'Unknown',
      size: parsed.size ?? '295/80R22.5',
      position: parsed.position ?? 'SPARE',
      pressurePsi: typeof parsed.pressurePsi === 'number' ? parsed.pressurePsi : null,
      temperatureC: typeof parsed.temperatureC === 'number' ? parsed.temperatureC : null,
      treadDepthMm: typeof parsed.treadDepthMm === 'number' ? parsed.treadDepthMm : null,
      dotCode: parsed.dotCode ?? null,
      notes: parsed.notes ?? null,
    };
  } catch {
    return { brand: 'Unknown', size: '295/80R22.5', position: raw, pressurePsi: null, temperatureC: null, treadDepthMm: null };
  }
}

/**
 * TyreManagementModule persists tyres inside the existing `assets` table (`type='TYRE'`)
 * and tyre lifecycle/rotation/pressure history inside `asset_movements`, requiring zero
 * destructive or unapplied schema migrations on existing deployments.
 */
@Injectable()
export class TyresService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string, filters: { status?: string; vehicleId?: string; search?: string }) {
    const q = filters.search?.trim();
    const rows = await this.prisma.asset.findMany({
      where: {
        tenantId,
        type: 'TYRE',
        ...(filters.status ? { status: filters.status.toUpperCase() } : {}),
        ...(filters.vehicleId ? { assignedToVehicleId: filters.vehicleId } : {}),
        ...(q
          ? {
              OR: [
                { serialNumber: { contains: q, mode: 'insensitive' } },
                { name: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        assignedToVehicle: { select: { id: true, registrationNumber: true, name: true } },
        movements: { orderBy: { movedAt: 'desc' }, take: 5 },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const items = rows.map((r) => {
      const meta = parseMeta(r.lastLocation);
      return {
        id: r.id,
        name: r.name,
        serialNumber: r.serialNumber,
        status: r.status,
        vehicle: r.assignedToVehicle,
        lastSeenAt: r.lastSeenAt?.toISOString() ?? null,
        ...meta,
        history: r.movements.map((m) => ({
          id: m.id,
          fromLocation: m.fromLocation,
          toLocation: m.toLocation,
          movedAt: m.movedAt.toISOString(),
          movedBy: m.movedBy,
        })),
      };
    });

    return {
      total: items.length,
      summary: {
        inStock: items.filter((i) => i.status === 'AVAILABLE').length,
        mounted: items.filter((i) => i.status === 'MOUNTED').length,
        lowPressure: items.filter((i) => i.pressurePsi !== null && i.pressurePsi < 90).length,
        highTemp: items.filter((i) => i.temperatureC !== null && i.temperatureC > 70).length,
      },
      items,
    };
  }

  async create(
    tenantId: string,
    body: {
      serialNumber?: string;
      name?: string;
      brand?: string;
      size?: string;
      position?: string;
      pressurePsi?: number | null;
      temperatureC?: number | null;
      treadDepthMm?: number | null;
      dotCode?: string;
      vehicleId?: string | null;
    },
    user?: AuthenticatedUser,
  ) {
    const serialNumber = assertNonEmptyString(body.serialNumber, 'serialNumber', 64).toUpperCase();
    const exists = await this.prisma.asset.findUnique({
      where: { tenantId_serialNumber: { tenantId, serialNumber } },
    });
    if (exists) throw new BadRequestException(`Tyre serial ${serialNumber} already exists.`);

    let vehicleId: string | null = null;
    if (body.vehicleId) {
      const v = await this.prisma.vehicle.findFirst({ where: { id: body.vehicleId, tenantId, deletedAt: null } });
      if (!v) throw new NotFoundException('Assigned vehicle not found.');
      vehicleId = v.id;
    }

    const meta: TyreMeta = {
      brand: body.brand?.trim() || 'Michelin',
      size: body.size?.trim() || '295/80R22.5',
      position: body.position?.trim() || (vehicleId ? 'STEER_LEFT' : 'WAREHOUSE'),
      pressurePsi: typeof body.pressurePsi === 'number' ? body.pressurePsi : null,
      temperatureC: typeof body.temperatureC === 'number' ? body.temperatureC : null,
      treadDepthMm: typeof body.treadDepthMm === 'number' ? body.treadDepthMm : null,
      dotCode: body.dotCode?.trim() || null,
    };

    const created = await this.prisma.asset.create({
      data: {
        tenantId,
        type: 'TYRE',
        serialNumber,
        name: body.name?.trim() || `${meta.brand} ${meta.size}`,
        status: vehicleId ? 'MOUNTED' : 'AVAILABLE',
        assignedToVehicleId: vehicleId,
        lastLocation: JSON.stringify(meta),
        lastSeenAt: meta.pressurePsi !== null || meta.temperatureC !== null ? new Date() : null,
      },
    });
    await this.prisma.assetMovement.create({
      data: {
        assetId: created.id,
        fromLocation: 'NEW_INVENTORY',
        toLocation: vehicleId ? `MOUNTED:${meta.position}` : 'WAREHOUSE',
        movedBy: user?.email ?? 'operator@fleetpulse.local',
      },
    });
    return created;
  }

  async update(
    tenantId: string,
    id: string,
    body: Partial<TyreMeta> & { vehicleId?: string | null; status?: string },
    user?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.asset.findFirst({ where: { id, tenantId, type: 'TYRE' } });
    if (!existing) throw new NotFoundException('Tyre not found.');

    const prevMeta = parseMeta(existing.lastLocation);
    const nextMeta: TyreMeta = {
      brand: body.brand?.trim() || prevMeta.brand,
      size: body.size?.trim() || prevMeta.size,
      position: body.position?.trim() || prevMeta.position,
      pressurePsi: body.pressurePsi !== undefined ? body.pressurePsi : prevMeta.pressurePsi,
      temperatureC: body.temperatureC !== undefined ? body.temperatureC : prevMeta.temperatureC,
      treadDepthMm: body.treadDepthMm !== undefined ? body.treadDepthMm : prevMeta.treadDepthMm,
      dotCode: body.dotCode !== undefined ? body.dotCode : prevMeta.dotCode,
      notes: body.notes !== undefined ? body.notes : prevMeta.notes,
    };

    const nextVehicleId = body.vehicleId !== undefined ? (body.vehicleId || null) : existing.assignedToVehicleId;
    const nextStatus = body.status?.toUpperCase() || (nextVehicleId ? 'MOUNTED' : 'AVAILABLE');

    const updated = await this.prisma.asset.update({
      where: { id: existing.id },
      data: {
        assignedToVehicleId: nextVehicleId,
        status: nextStatus,
        lastLocation: JSON.stringify(nextMeta),
        lastSeenAt: new Date(),
      },
    });

    await this.prisma.assetMovement.create({
      data: {
        assetId: existing.id,
        fromLocation: `${prevMeta.position} (${existing.status})`,
        toLocation: `${nextMeta.position} (${nextStatus})${nextMeta.pressurePsi !== null ? ` · ${nextMeta.pressurePsi} PSI` : ''}${nextMeta.temperatureC !== null ? ` · ${nextMeta.temperatureC}°C` : ''}`,
        movedBy: user?.email ?? 'operator@fleetpulse.local',
      },
    });
    return updated;
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.asset.findFirst({ where: { id, tenantId, type: 'TYRE' } });
    if (!existing) throw new NotFoundException('Tyre not found.');
    await this.prisma.asset.delete({ where: { id: existing.id } });
    return { deleted: true, id };
  }
}

@Controller('api/tyres')
export class TyresController {
  constructor(private readonly service: TyresService) {}

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('search') search?: string,
  ) {
    return this.service.list(tenantId, { status, vehicleId, search });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.service.create(tenantId, body as Parameters<TyresService['create']>[1], user);
  }

  @Patch(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.service.update(tenantId, id, body as Parameters<TyresService['update']>[2], user);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }
}

@Module({
  controllers: [TyresController],
  providers: [TyresService],
  exports: [TyresService],
})
export class TyreManagementModule {}
