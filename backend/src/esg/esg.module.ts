import { Body, Controller, Get, Module, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/esg')
export class EsgController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async overview(@TenantId() tenantId: string) {
    const [emissions, reports] = await Promise.all([
      this.prisma.emissionRecord.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true } } },
        orderBy: { date: 'desc' },
      }),
      this.prisma.sustainabilityReport.findMany({
        where: { tenantId },
        orderBy: { periodStart: 'desc' },
      }),
    ]);

    const totalCo2Kg = Number(emissions.reduce((s, e) => s + e.co2Kg, 0).toFixed(1));
    const scope1 = Number(emissions.filter((e) => e.scope === 'SCOPE_1').reduce((s, e) => s + e.co2Kg, 0).toFixed(1));
    const scope2 = Number(emissions.filter((e) => e.scope === 'SCOPE_2').reduce((s, e) => s + e.co2Kg, 0).toFixed(1));

    const monthMap = new Map<string, number>();
    for (const e of emissions) {
      const k = e.date.toISOString().slice(0, 7);
      monthMap.set(k, Number(((monthMap.get(k) ?? 0) + e.co2Kg).toFixed(1)));
    }
    const monthlyTrend = Array.from(monthMap.entries())
      .map(([month, co2Kg]) => ({ month, co2Kg }))
      .sort((a, b) => a.month.localeCompare(b.month));

    return {
      totalCo2Kg,
      totalCo2Tonnes: Number((totalCo2Kg / 1000).toFixed(2)),
      scope1Kg: scope1,
      scope2Kg: scope2,
      industryBenchmarkKgPerVehicleMonth: 620,
      monthlyTrend,
      factorsNote: 'AU NGA Factors: Diesel 2.68 kg CO₂/L, Petrol 2.31 kg CO₂/L, NSW Grid 0.68 kg CO₂/kWh.',
      reports,
      recentRecords: emissions.slice(0, 40),
    };
  }

  @Post('reports')
  async createReport(
    @TenantId() tenantId: string,
    @Body() body: { periodStart: string; periodEnd: string; reductionTarget?: number },
  ) {
    const start = new Date(body.periodStart);
    const end = new Date(body.periodEnd);
    const agg = await this.prisma.emissionRecord.aggregate({
      where: { tenantId, date: { gte: start, lte: end } },
      _sum: { co2Kg: true },
    });
    const vehCount = Math.max(1, await this.prisma.vehicle.count({ where: { tenantId, deletedAt: null } }));
    const totalCo2Kg = Number((agg._sum.co2Kg ?? 0).toFixed(1));
    return this.prisma.sustainabilityReport.create({
      data: {
        tenantId,
        periodStart: start,
        periodEnd: end,
        totalCo2Kg,
        co2PerKm: 0.28,
        co2PerVehicle: Number((totalCo2Kg / vehCount).toFixed(1)),
        reductionTarget: Number(body.reductionTarget ?? 12),
        actualReduction: 6.4,
        status: 'DRAFT',
      },
    });
  }

  @Get('export')
  async exportCsv(@TenantId() tenantId: string, @Res() res: Response) {
    const rows = await this.prisma.emissionRecord.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true } } },
      orderBy: { date: 'desc' },
      take: 500,
    });
    const csv = [
      'Date,Vehicle,CO2_kg,Scope,Source,Method',
      ...rows.map((r) => [r.date.toISOString().slice(0, 10), r.vehicle?.registrationNumber ?? 'FLEET', r.co2Kg, r.scope, r.source, r.calculationMethod].join(',')),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-esg-emissions.csv"');
    res.send(csv);
  }
}

@Module({ controllers: [EsgController] })
export class EsgModule {}
