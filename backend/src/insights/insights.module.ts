import { Controller, Get, Module } from '@nestjs/common';
import { VehicleStatus } from '@prisma/client';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Computes executive AI-style operational insights (Fleet Health Score 0-100,
 * predictive alerts, and driver coaching tips) from live tenant telemetry.
 */
@Controller('api/insights')
export class InsightsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health-score')
  async getHealthScore(@TenantId() tenantId: string) {
    const [totalVehicles, activeVehicles, faultyCount, openAlerts, dvirTotal, dvirPass, highPreds, drivers] =
      await Promise.all([
        this.prisma.vehicle.count({ where: { tenantId } }),
        this.prisma.vehicle.count({
          where: {
            tenantId,
            status: { in: [VehicleStatus.RUNNING, VehicleStatus.IDLE, VehicleStatus.STOPPED] },
          },
        }),
        this.prisma.vehicle.count({ where: { tenantId, isFaulty: true } }),
        this.prisma.alert.count({ where: { tenantId, isAcknowledged: false, deletedAt: null } }),
        this.prisma.dvirReport.count({ where: { tenantId } }),
        this.prisma.dvirReport.count({ where: { tenantId, status: 'PASS' } }),
        this.prisma.maintenancePrediction.findMany({
          where: { tenantId, status: 'OPEN' },
          include: { vehicle: { select: { registrationNumber: true } } },
          orderBy: { predictedFailureDate: 'asc' },
          take: 3,
        }),
        this.prisma.driver.findMany({
          where: { tenantId, deletedAt: null },
          orderBy: { safetyScore: 'desc' },
          take: 3,
          select: { name: true, safetyScore: true },
        }),
      ]);

    const availRatio = totalVehicles > 0 ? activeVehicles / totalVehicles : 1;
    const alertPenalty = Math.min(25, Math.round(openAlerts * 0.12));
    const maintPenalty = Math.min(20, highPreds.length * 4 + faultyCount * 2);
    const dvirBonus = dvirTotal > 0 ? (dvirPass / dvirTotal) * 15 : 12;

    const score = Math.max(
      0,
      Math.min(100, Math.round(availRatio * 40 + (25 - alertPenalty) + (20 - maintPenalty) + dvirBonus)),
    );

    const topDriver = drivers[0];
    return {
      tenantId,
      score,
      band: score >= 80 ? 'EXCELLENT' : score >= 60 ? 'GOOD' : 'ATTENTION',
      breakdown: {
        availabilityContribution: Math.round(availRatio * 40),
        alertHealth: 25 - alertPenalty,
        maintenanceHealth: 20 - maintPenalty,
        dvirCompliance: Math.round(dvirBonus),
      },
      predictiveAlerts: highPreds.map((p) => ({
        vehicle: p.vehicle.registrationNumber,
        component: p.component,
        message: `Vehicle ${p.vehicle.registrationNumber} is likely to need ${p.component.toLowerCase()} service around ${p.predictedFailureDate.toISOString().slice(0, 10)}.`,
        confidence: p.confidence,
      })),
      coachingTips: topDriver
        ? [
            {
              driver: topDriver.name,
              tip: `${topDriver.name} leads safety compliance at ${Math.round(topDriver.safetyScore)}/100 — ideal benchmark for driver coaching.`,
            },
          ]
        : [],
    };
  }
}

@Module({ controllers: [InsightsController] })
export class InsightsModule {}
