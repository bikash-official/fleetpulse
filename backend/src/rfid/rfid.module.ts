import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/rfid')
export class RfidController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('vehicleId') vehicleId?: string) {
    return this.prisma.rfidScan.findMany({
      where: { tenantId, ...(vehicleId ? { vehicleId } : {}) },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
        driver: { select: { name: true, licenseNumber: true } },
      },
      orderBy: { at: 'desc' },
      take: 100,
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: { vehicleId: string; driverId?: string; tagId: string; eventType?: string },
  ) {
    return this.prisma.rfidScan.create({
      data: {
        tenantId,
        code: `RFID-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        driverId: body.driverId || null,
        tagId: body.tagId,
        eventType: body.eventType ?? 'CHECK_IN',
        at: new Date(),
      },
    });
  }
}

@Module({ controllers: [RfidController] })
export class RfidModule {}
