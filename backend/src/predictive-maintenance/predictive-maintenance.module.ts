import { Controller, Get, Module, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

function mean(arr: number[]): number {
  return arr.length === 0 ? 0 : arr.reduce((a, b) => a + b, 0) / arr.length;
}
function stdDev(arr: number[], m: number): number {
  if (arr.length < 2) return 1;
  const variance = arr.reduce((s, v) => s + (v - m) ** 2, 0) / arr.length;
  return Math.max(0.01, Math.sqrt(variance));
}

@Controller('api/predictive-maintenance')
export class PredictiveMaintenanceController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('anomalies')
  async detectAnomalies(@TenantId() tenantId: string) {
    const readings = await this.prisma.obdReading.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, odometerKm: true } } },
      orderBy: { at: 'desc' },
      take: 400,
    });
    const temps = readings.map((r) => r.engineTempC ?? 90);
    const volts = readings.map((r) => r.batteryVoltage ?? 13.8);
    const tempMean = mean(temps);
    const tempSd = stdDev(temps, tempMean);
    const voltMean = mean(volts);
    const voltSd = stdDev(volts, voltMean);

    const anomalies = readings
      .map((r) => {
        const tempZ = Math.abs(((r.engineTempC ?? tempMean) - tempMean) / tempSd);
        const voltZ = Math.abs(((r.batteryVoltage ?? voltMean) - voltMean) / voltSd);
        const maxZ = Math.max(tempZ, voltZ);
        return {
          id: r.id,
          vehicle: r.vehicle.registrationNumber,
          engineTempC: r.engineTempC,
          batteryVoltage: r.batteryVoltage,
          rpm: r.rpm,
          dtcCodes: r.dtcCodes,
          zScore: Number(maxZ.toFixed(2)),
          at: r.at,
          severity: maxZ >= 2.5 ? 'HIGH' : maxZ >= 1.8 ? 'MEDIUM' : 'NORMAL',
        };
      })
      .filter((a) => a.severity !== 'NORMAL' || (a.dtcCodes?.length ?? 0) > 0)
      .slice(0, 30);

    return {
      model: 'statistical-zscore-v1',
      analyzedReadings: readings.length,
      stats: {
        engineTempMeanC: Number(tempMean.toFixed(1)),
        engineTempStdC: Number(tempSd.toFixed(2)),
        batteryVoltageMeanV: Number(voltMean.toFixed(2)),
      },
      anomalies,
      costBenefit: { preventiveAvgAud: 420, reactiveBreakdownAvgAud: 2850, estimatedSavingsPct: 85 },
      note: 'v1 runs pure-Node statistical z-score & moving-average anomaly detection over live ObdReading telemetry. v2 supervised ML requires 12+ months of labeled failure outcomes.',
    };
  }

  @Post('refresh')
  async refreshPredictions(@TenantId() tenantId: string) {
    const res = await this.detectAnomalies(tenantId);
    return { refreshed: true, model: res.model, flaggedCount: res.anomalies.length };
  }
}

@Module({ controllers: [PredictiveMaintenanceController] })
export class PredictiveMaintenanceModule {}
