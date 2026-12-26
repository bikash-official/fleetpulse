import {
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
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { assertNonEmptyString, assertOptionalString, parsePagination } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/trips')
export class TripsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('driverId') driverId?: string,
    @Query('classification') classification?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
    const where = {
      tenantId,
      deletedAt: null,
      ...(vehicleId ? { vehicleId } : {}),
      ...(driverId ? { driverId } : {}),
      ...(classification ? { classification: classification.toUpperCase() } : {}),
    };
    const [total, trips, agg] = await Promise.all([
      this.prisma.trip.count({ where }),
      this.prisma.trip.findMany({
        where,
        include: {
          vehicle: { select: { registrationNumber: true, name: true } },
          driver: { select: { name: true } },
        },
        orderBy: { startAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.trip.aggregate({
        where,
        _sum: { distanceKm: true, idleMin: true },
        _avg: { avgSpeed: true },
      }),
    ]);
    return {
      tenantId,
      page,
      pageSize,
      total,
      summary: {
        totalDistanceKm: Number((agg._sum.distanceKm ?? 0).toFixed(1)),
        totalIdleMin: Math.round(agg._sum.idleMin ?? 0),
        avgSpeedKmh: Number((agg._avg.avgSpeed ?? 0).toFixed(1)),
      },
      trips,
    };
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId?: string;
      driverId?: string;
      startAddress?: string;
      endAddress?: string;
      distanceKm?: number;
      classification?: string;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const vehicleId = assertNonEmptyString(body.vehicleId, 'vehicleId', 128);
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId, deletedAt: null } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const trip = await this.prisma.trip.create({
      data: {
        tenantId,
        code: `TRP-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: vehicle.id,
        driverId: body.driverId || null,
        startAt: new Date(),
        endAt: new Date(Date.now() + 3_600_000),
        startAddress: assertOptionalString(body.startAddress, 'startAddress', 200) ?? 'Sydney Depot',
        endAddress: assertOptionalString(body.endAddress, 'endAddress', 200) ?? 'Destination TBD',
        startLat: vehicle.lastLatitude ?? -33.8688,
        startLon: vehicle.lastLongitude ?? 151.2093,
        endLat: vehicle.lastLatitude ?? -33.8688,
        endLon: vehicle.lastLongitude ?? 151.2093,
        distanceKm: Number(body.distanceKm ?? 0),
        maxSpeed: 0,
        avgSpeed: 0,
        idleMin: 0,
        classification: (body.classification ?? 'PLANNED').toUpperCase(),
      },
    });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-operator@fleetpulse.local', action: 'TRIP_CREATED', entity: 'Trip', entityId: trip.id },
    });
    return trip;
  }

  @Patch(':id/status')
  async updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { classification?: string },
  ) {
    const trip = await this.prisma.trip.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!trip) throw new NotFoundException('Trip not found.');
    const next = String(body.classification ?? 'COMPLETED').toUpperCase();
    return this.prisma.trip.update({
      where: { id: trip.id },
      data: { classification: next, ...(next === 'COMPLETED' ? { endAt: new Date() } : {}) },
    });
  }
}

@Module({ controllers: [TripsController] })
export class TripsModule {}
