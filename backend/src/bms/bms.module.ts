import { BadRequestException, Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/bms')
export class BmsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('vehicles')
  async listEvVehicles(@TenantId() tenantId: string) {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { tenantId, isEv: true, deletedAt: null },
      orderBy: { registrationNumber: 'asc' },
      include: {
        bmsReadings: { orderBy: { at: 'desc' }, take: 1 },
      },
    });
    return {
      tenantId,
      vehicles: vehicles.map((v) => ({
        id: v.id,
        registrationNumber: v.registrationNumber,
        name: v.name,
        companyName: v.companyName,
        branchName: v.branchName,
        vehicleGroup: v.vehicleGroup ?? 'Electric Fleet',
        make: v.make,
        model: v.model,
        status: v.status,
        latestBms: v.bmsReadings[0] ?? null,
      })),
    };
  }

  @Get('latest')
  async latestAll(@TenantId() tenantId: string, @Query('vehicleId') vehicleId?: string) {
    if (vehicleId) {
      return this.prisma.bmsReading.findFirst({
        where: { tenantId, vehicleId },
        orderBy: { at: 'desc' },
        include: { vehicle: { select: { registrationNumber: true, name: true, make: true, model: true } } },
      });
    }
    return this.prisma.bmsReading.findMany({
      where: { tenantId },
      distinct: ['vehicleId'],
      orderBy: { at: 'desc' },
      include: { vehicle: { select: { registrationNumber: true, name: true, make: true, model: true } } },
    });
  }

  @Get('history/:vehicleId')
  history(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.prisma.bmsReading.findMany({
      where: { tenantId, vehicleId },
      orderBy: { at: 'asc' },
      take: 60,
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      voltage: number;
      currentA: number;
      socPct: number;
      sohPct: number;
      capacityAh: number;
      cellVoltDiffMv: number;
      maxTempC: number;
      chargerStatus?: string;
    },
  ) {
    if (!body.vehicleId) {
      throw new BadRequestException('vehicleId is required.');
    }
    return this.prisma.bmsReading.create({
      data: {
        tenantId,
        code: `BMS-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        voltage: Number(body.voltage),
        currentA: Number(body.currentA),
        socPct: Number(body.socPct),
        sohPct: Number(body.sohPct),
        capacityAh: Number(body.capacityAh),
        cellVoltDiffMv: Number(body.cellVoltDiffMv),
        maxTempC: Number(body.maxTempC),
        chargerStatus: body.chargerStatus ?? 'DISCHARGING',
        at: new Date(),
      },
    });
  }
}

@Module({ controllers: [BmsController] })
export class BmsModule {}
