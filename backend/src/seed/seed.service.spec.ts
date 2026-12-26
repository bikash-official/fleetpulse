import { VehicleStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { DashboardService } from '../dashboard/dashboard.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SeedService } from './seed.service.js';

describe('SeedService full-fleet distribution', () => {
  it('generates exact 957-object metrics matching the FleetPulse specification', () => {
    const service = new SeedService(
      {} as PrismaService,
      {} as DashboardService,
    );
    const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0);
    const dayMs = 24 * 60 * 60 * 1000;

    // Access private record builder via typed test helper
    const records = (
      service as unknown as {
        buildFullFleetRecords: (now: number) => Array<{
          registrationNumber: string;
          imei: string;
          status: VehicleStatus;
          isImmobilized: boolean;
          isFaulty: boolean;
          alertsCount: number;
          latitude: number;
          longitude: number;
          lastPositionAt: Date | null;
        }>;
      }
    ).buildFullFleetRecords(nowMs);

    expect(records).toHaveLength(957);

    const regos = new Set(records.map((r) => r.registrationNumber));
    const imeis = new Set(records.map((r) => r.imei));
    expect(regos.size).toBe(957);
    expect(imeis.size).toBe(957);

    const running = records.filter((r) => r.status === VehicleStatus.RUNNING).length;
    const idle = records.filter((r) => r.status === VehicleStatus.IDLE).length;
    const stopped = records.filter((r) => r.status === VehicleStatus.STOPPED).length;
    const inactive = records.filter((r) => r.status === VehicleStatus.INACTIVE).length;
    const noData = records.filter((r) => r.status === VehicleStatus.NO_DATA).length;

    expect(running).toBe(144);
    expect(idle).toBe(22);
    expect(stopped).toBe(611);
    expect(inactive).toBe(173);
    expect(noData).toBe(7);

    const available = running + idle + stopped;
    expect(available).toBe(777);
    expect(Number(((available / records.length) * 100).toFixed(2))).toBe(81.19);

    const immobilizedOn = records.filter((r) => r.isImmobilized).length;
    const faulty = records.filter((r) => r.isFaulty).length;
    const alertsTotal = records.reduce((sum, r) => sum + r.alertsCount, 0);

    expect(immobilizedOn).toBe(22);
    expect(faulty).toBe(4);
    expect(alertsTotal).toBe(176);

    const cutoff7d = new Date(nowMs - 7 * dayMs);
    const cutoff30d = new Date(nowMs - 30 * dayMs);
    const cutoff90d = new Date(nowMs - 90 * dayMs);

    const inactiveRecords = records.filter(
      (r) => r.status === VehicleStatus.INACTIVE,
    );
    const over7 = inactiveRecords.filter(
      (r) =>
        r.lastPositionAt !== null &&
        r.lastPositionAt < cutoff7d &&
        r.lastPositionAt >= cutoff30d,
    ).length;
    const over30 = inactiveRecords.filter(
      (r) =>
        r.lastPositionAt !== null &&
        r.lastPositionAt < cutoff30d &&
        r.lastPositionAt >= cutoff90d,
    ).length;
    const over90 = inactiveRecords.filter(
      (r) => r.lastPositionAt === null || r.lastPositionAt < cutoff90d,
    ).length;

    expect(over7).toBe(9);
    expect(over30).toBe(9);
    expect(over90).toBe(9);

    // Every vehicle sits within Greater Sydney coordinates
    for (const r of records) {
      expect(r.latitude).toBeGreaterThan(-34.2);
      expect(r.latitude).toBeLessThan(-33.6);
      expect(r.longitude).toBeGreaterThan(150.5);
      expect(r.longitude).toBeLessThan(151.4);
    }
  });
});
