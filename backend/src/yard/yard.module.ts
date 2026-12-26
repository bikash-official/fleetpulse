import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/yards')
export class YardManagementController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async listYards(@TenantId() tenantId: string) {
    const yards = await this.prisma.yard.findMany({
      where: { tenantId },
      include: {
        spots: { orderBy: { name: 'asc' } },
        gateEvents: {
          orderBy: { timestamp: 'desc' },
          take: 25,
          include: {
            vehicle: { select: { registrationNumber: true } },
            asset: { select: { name: true, serialNumber: true } },
            driver: { select: { name: true } },
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    const moves = await this.prisma.yardMove.findMany({
      where: { tenantId },
      include: { asset: { select: { name: true, serialNumber: true } } },
      orderBy: { movedAt: 'desc' },
      take: 20,
    });
    return { yards, moves };
  }

  @Patch('spots/:id')
  async toggleSpot(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { occupied: boolean; occupiedByAssetId?: string | null; chargingStatus?: string },
  ) {
    const spot = await this.prisma.parkingSpot.findFirst({ where: { id, yard: { tenantId } } });
    if (!spot) throw new NotFoundException('Parking spot not found.');
    const updated = await this.prisma.parkingSpot.update({
      where: { id },
      data: {
        occupied: Boolean(body.occupied),
        occupiedByAssetId: body.occupied ? (body.occupiedByAssetId ?? spot.occupiedByAssetId) : null,
        occupiedSince: body.occupied ? new Date() : null,
        ...(body.chargingStatus !== undefined ? { chargingStatus: body.chargingStatus } : {}),
      },
    });
    const occCount = await this.prisma.parkingSpot.count({ where: { yardId: spot.yardId, occupied: true } });
    await this.prisma.yard.update({ where: { id: spot.yardId }, data: { currentOccupancy: occCount } });
    return updated;
  }

  @Post('gate-events')
  async logGateEvent(
    @TenantId() tenantId: string,
    @Body() body: { yardId: string; type: 'ENTRY' | 'EXIT'; gateNumber?: string; vehicleId?: string; assetId?: string; photoUrl?: string },
  ) {
    const yard = await this.prisma.yard.findFirst({ where: { id: body.yardId, tenantId } });
    if (!yard) throw new NotFoundException('Yard not found.');
    return this.prisma.gateEvent.create({
      data: {
        yardId: yard.id,
        type: body.type,
        gateNumber: body.gateNumber ?? 'Gate 1',
        vehicleId: body.vehicleId || null,
        assetId: body.assetId || null,
        photoUrl: body.photoUrl || null,
      },
    });
  }
}

@Module({ controllers: [YardManagementController] })
export class YardManagementModule {}
