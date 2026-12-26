import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/obd')
export class ObdController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('vehicleId') vehicleId?: string) {
    return this.prisma.obdReading.findMany({
      where: { tenantId, ...(vehicleId ? { vehicleId } : {}) },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { at: 'desc' },
      take: 120,
    });
  }

  @Get('latest/:vehicleId')
  latest(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.prisma.obdReading.findFirst({
      where: { tenantId, vehicleId },
      orderBy: { at: 'desc' },
    });
  }

  @Get('history/:vehicleId')
  history(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.prisma.obdReading.findMany({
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
      engineTempC: number;
      rpm: number;
      batteryVoltage: number;
      dtcCodes?: string[];
    },
  ) {
    return this.prisma.obdReading.create({
      data: {
        tenantId,
        code: `OBD-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        engineTempC: Number(body.engineTempC),
        rpm: Math.round(Number(body.rpm)),
        batteryVoltage: Number(body.batteryVoltage),
        dtcCodes: body.dtcCodes ?? [],
        at: new Date(),
      },
    });
  }
}

@Module({ controllers: [ObdController] })
export class ObdModule {}
