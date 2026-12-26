import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/assets')
export class AssetTrackingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.asset.findMany({
      where: { tenantId },
      include: {
        assignedToVehicle: { select: { id: true, registrationNumber: true, name: true } },
        beacons: true,
        movements: { orderBy: { movedAt: 'desc' }, take: 5 },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name: string;
      type: string;
      serialNumber: string;
      lastLocation?: string;
      assignedToVehicleId?: string;
    },
  ) {
    return this.prisma.asset.create({
      data: {
        tenantId,
        name: body.name,
        type: (body.type || 'TRAILER').toUpperCase(),
        serialNumber: body.serialNumber,
        status: body.assignedToVehicleId ? 'IN_USE' : 'AVAILABLE',
        lastLocation: body.lastLocation ?? 'Sydney Metro Depot',
        lastLatitude: -33.8688,
        lastLongitude: 151.03,
        lastSeenAt: new Date(),
        assignedToVehicleId: body.assignedToVehicleId || null,
      },
    });
  }

  @Patch(':id/move')
  async recordMove(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { toLocation: string; movedBy?: string; status?: string },
  ) {
    const asset = await this.prisma.asset.findFirst({ where: { id, tenantId } });
    if (!asset) throw new NotFoundException('Asset not found.');
    const move = await this.prisma.assetMovement.create({
      data: {
        assetId: id,
        fromLocation: asset.lastLocation ?? 'Unknown',
        toLocation: body.toLocation,
        movedBy: body.movedBy ?? 'manager',
      },
    });
    const updated = await this.prisma.asset.update({
      where: { id },
      data: { lastLocation: body.toLocation, lastSeenAt: new Date(), ...(body.status ? { status: body.status } : {}) },
    });
    return { asset: updated, move };
  }

  @Get('beacons')
  listBeacons(@TenantId() tenantId: string) {
    return this.prisma.bLEBeacon.findMany({
      where: { tenantId },
      include: { asset: { select: { name: true, serialNumber: true, status: true } } },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  @Post('beacons/scan')
  async recordScan(
    @TenantId() tenantId: string,
    @Body() body: { uuid: string; major?: number; minor?: number; rssi?: number; batteryLevel?: number },
  ) {
    const existing = await this.prisma.bLEBeacon.findFirst({ where: { tenantId, uuid: body.uuid } });
    if (existing) {
      return this.prisma.bLEBeacon.update({
        where: { id: existing.id },
        data: { rssi: body.rssi ?? -62, batteryLevel: body.batteryLevel ?? existing.batteryLevel, lastSeenAt: new Date() },
      });
    }
    return this.prisma.bLEBeacon.create({
      data: {
        tenantId,
        uuid: body.uuid,
        major: body.major ?? 1,
        minor: body.minor ?? 1,
        rssi: body.rssi ?? -68,
        batteryLevel: body.batteryLevel ?? 95,
        lastSeenAt: new Date(),
      },
    });
  }
}

@Module({ controllers: [AssetTrackingController] })
export class AssetTrackingModule {}
