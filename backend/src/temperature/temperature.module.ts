import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/temperature')
export class TemperatureController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('vehicleId') vehicleId?: string) {
    return this.prisma.temperatureReading.findMany({
      where: { tenantId, ...(vehicleId ? { vehicleId } : {}) },
      include: { vehicle: { select: { registrationNumber: true, name: true, branchName: true } } },
      orderBy: { at: 'desc' },
      take: 100,
    });
  }

  @Get('latest/:vehicleId')
  latest(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.prisma.temperatureReading.findFirst({
      where: { tenantId, vehicleId },
      orderBy: { at: 'desc' },
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: { vehicleId: string; probeId: string; tempC: number; thresholdMaxC?: number },
  ) {
    const max = body.thresholdMaxC ?? 5;
    return this.prisma.temperatureReading.create({
      data: {
        tenantId,
        code: `TEMP-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        probeId: body.probeId || 'PROBE-A',
        tempC: Number(body.tempC),
        thresholdMaxC: max,
        isExcursion: Number(body.tempC) > max || Number(body.tempC) < 0,
        at: new Date(),
      },
    });
  }
}

@Module({ controllers: [TemperatureController] })
export class TemperatureModule {}
