import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/eld')
export class EldController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('logs')
  async logs(@TenantId() tenantId: string) {
    const [records, violations, ifta] = await Promise.all([
      this.prisma.eLDRecord.findMany({
        where: { tenantId },
        include: {
          driver: { select: { name: true, licenseNumber: true } },
          vehicle: { select: { registrationNumber: true } },
        },
        orderBy: { startAt: 'desc' },
        take: 120,
      }),
      this.prisma.hOSViolation.findMany({
        where: { tenantId },
        include: { driver: { select: { name: true } } },
        orderBy: { occurredAt: 'desc' },
      }),
      this.prisma.iFTARecord.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true } } },
        orderBy: [{ quarter: 'desc' }, { jurisdiction: 'asc' }],
      }),
    ]);

    return {
      rules: {
        drivingLimitHours: 11,
        onDutyWindowHours: 14,
        cycleLimit7DayHours: 60,
        mandatoryBreakAfterHours: 8,
      },
      summary: {
        recordsCount: records.length,
        openViolations: violations.filter((v) => !v.resolvedAt).length,
        iftaQuarters: new Set(ifta.map((q) => q.quarter)).size,
      },
      records,
      violations,
      ifta,
    };
  }

  @Post('duty-status')
  changeStatus(
    @TenantId() tenantId: string,
    @Body()
    body: {
      driverId: string;
      vehicleId?: string;
      dutyStatus: 'OFF_DUTY' | 'SLEEPER_BERTH' | 'DRIVING' | 'ON_DUTY_NOT_DRIVING';
      locationStart?: string;
      editReason?: string;
    },
  ) {
    const now = new Date();
    return this.prisma.eLDRecord.create({
      data: {
        tenantId,
        driverId: body.driverId,
        vehicleId: body.vehicleId || null,
        date: now,
        dutyStatus: body.dutyStatus,
        startAt: now,
        locationStart: body.locationStart ?? 'Sydney Depot',
        editReason: body.editReason ?? null,
      },
    });
  }

  @Patch('violations/:id/resolve')
  async resolveViolation(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { resolution: string },
  ) {
    const row = await this.prisma.hOSViolation.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Violation not found.');
    return this.prisma.hOSViolation.update({
      where: { id },
      data: { resolvedAt: new Date(), resolution: body.resolution || 'Reviewed by safety manager' },
    });
  }

  @Get('export/fmcsa')
  async exportFmcsa(@TenantId() tenantId: string, @Res() res: Response) {
    const records = await this.prisma.eLDRecord.findMany({
      where: { tenantId },
      include: { driver: { select: { name: true, licenseNumber: true } } },
      orderBy: { startAt: 'desc' },
      take: 200,
    });
    const csv = [
      'Driver,License,Date,DutyStatus,StartUTC,EndUTC,LocationStart,OdometerStart',
      ...records.map((r) => [r.driver.name, r.driver.licenseNumber, r.date.toISOString().slice(0, 10), r.dutyStatus, r.startAt.toISOString(), r.endAt?.toISOString() ?? '', r.locationStart ?? '', r.odometerStart ?? ''].join(',')),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-fmcsa-eld.csv"');
    res.send(csv);
  }
}

@Module({ controllers: [EldController] })
export class EldModule {}
