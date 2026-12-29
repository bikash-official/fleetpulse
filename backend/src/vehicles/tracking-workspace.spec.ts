import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardService } from '../dashboard/dashboard.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { MAX_TOOLTIP_WIDGETS, TrackingWorkspaceController } from './tracking-workspace.controller.js';
import type { ViewModeService } from './view-mode.service.js';

describe('TrackingWorkspaceController', () => {
  it('computes real status-bar percentages from DB metrics without hardcoding', async () => {
    const dashboard = {
      getFleetMetrics: vi.fn(() =>
        Promise.resolve({
          tenantId: 't-au',
          totalVehicles: 957,
          availableVehicles: 777,
          availabilityPercentage: 81.19,
          running: 144,
          idle: 22,
          stopped: 611,
          inactive: 173,
          noData: 7,
          immobilizedOn: 22,
          immobilizedOff: 935,
          faultyDevices: 4,
          alertsCount: 176,
          inactiveBreakdown: { over7Days: 9, over30Days: 9, over90Days: 9 },
          updatedAt: '2026-12-27T00:00:00.000Z',
        }),
      ),
    } as unknown as DashboardService;
    const ctrl = new TrackingWorkspaceController({} as PrismaService, dashboard, {} as ViewModeService);
    const bar = await ctrl.statusBar('t-au');
    expect(bar.total).toBe(957);
    expect(bar.cards.find((c) => c.key === 'RUNNING')?.count).toBe(144);
    expect(bar.cards.find((c) => c.key === 'RUNNING')?.pct).toBe(15);
  });

  it('signs expiring share links and rejects tampered tokens', async () => {
    const prisma = {
      vehicle: {
        findFirst: vi.fn(() =>
          Promise.resolve({
            id: 'v-1',
            registrationNumber: 'NSW-001',
            name: 'Truck 1',
            status: 'RUNNING',
            lastLatitude: -33.86,
            lastLongitude: 151.2,
            lastSpeedKmh: 50,
            lastHeading: 90,
            lastPositionAt: new Date(),
            companyName: 'FleetPulse',
            branchName: 'Sydney',
            drivers: [{ name: 'Alex', phone: '+61400111222' }],
            trips: [],
          }),
        ),
      },
      user: { findFirst: vi.fn(() => Promise.resolve(null)) },
      auditLog: { create: vi.fn(() => Promise.resolve({})) },
    } as unknown as PrismaService;
    const ctrl = new TrackingWorkspaceController(prisma, {} as DashboardService, {} as ViewModeService);
    process.env.FRONTEND_ORIGIN = 'http://localhost:3000,https://example.invalid';
    const link = await ctrl.createShareLink('t-au', 'v-1', { expiresHours: 4, include: { location: true, driver: true, mobile: false } });
    expect(link.shareUrl.startsWith('http://localhost:3000/share/')).toBe(true);
    expect(link.shareUrl.includes(',')).toBe(false);
    expect(link.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);

    const resolved = await ctrl.resolveShareLink(link.token);
    expect(resolved.plate).toBe('NSW-001');
    expect((resolved as { driver?: { phone?: string } }).driver?.phone).toBeUndefined();

    await expect(ctrl.resolveShareLink(`${link.token}tamper`)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('enforces max tooltip widget space limit and cross-tenant rail 404', async () => {
    const prisma = {
      vehicle: { findFirst: vi.fn(() => Promise.resolve(null)) },
      user: { findFirst: vi.fn(() => Promise.resolve(null)) },
    } as unknown as PrismaService;
    const ctrl = new TrackingWorkspaceController(prisma, {} as DashboardService, {} as ViewModeService);
    await expect(
      ctrl.savePreferences('t-au', {
        tooltipWidgets: Array.from({ length: MAX_TOOLTIP_WIDGETS + 1 }, (_, i) => `f${i}`),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(ctrl.vehicleRail('t-other', 'v-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns real trip replay points, distance, duration, and rejects invalid dates / cross-tenant', async () => {
    const positions = [
      { latitude: -33.8688, longitude: 151.2093, speedKmh: 0, course: 0, fixTime: new Date('2026-12-29T01:00:00.000Z') },
      { latitude: -33.8588, longitude: 151.2093, speedKmh: 45, course: 360, fixTime: new Date('2026-12-29T01:10:00.000Z') },
      { latitude: -33.8488, longitude: 151.2193, speedKmh: 55, course: 45, fixTime: new Date('2026-12-29T01:20:00.000Z') },
      { latitude: 0, longitude: 0, speedKmh: 0, course: 0, fixTime: new Date('2026-12-29T01:25:00.000Z') },
    ];
    const findFirst = vi.fn(({ where }: { where: { tenantId: string; id: string } }) =>
      where.tenantId === 't-au' && where.id === 'v-car'
        ? Promise.resolve({ id: 'v-car', name: 'Sydney Fleet Car', registrationNumber: 'EMO-CAR', vehicleType: 'CAR' })
        : Promise.resolve(null),
    );
    const findMany = vi.fn(() => Promise.resolve(positions));
    const prisma = { vehicle: { findFirst }, position: { findMany } } as unknown as PrismaService;
    const ctrl = new TrackingWorkspaceController(prisma, {} as DashboardService, {} as ViewModeService);

    const res = await ctrl.trips('t-au', 'v-car', '2026-12-29');
    expect(res.plate).toBe('EMO-CAR');
    expect(res.date).toBe('2026-12-29');
    expect(res.points).toHaveLength(3); // (0,0) null-island point filtered out
    expect(res.duration).toBe(1200);
    expect(res.totalDistance).toBeGreaterThan(2);
    expect(res.maxSpeed).toBe(55);
    expect(res.points[1].heading).toBe(0);

    await expect(ctrl.trips('t-au', 'v-car', '2026-13-01')).rejects.toBeInstanceOf(BadRequestException);
    await expect(ctrl.trips('t-other', 'v-car', '2026-12-29')).rejects.toBeInstanceOf(NotFoundException);

    const summary = await ctrl.tripsSummary('t-au', 'v-car');
    expect(summary.dates).toHaveLength(1);
    expect(summary.dates[0].date).toBe('2026-12-29');
    expect(summary.dates[0].pointCount).toBe(3);
    expect(summary.dates[0].tripCount).toBe(1);
    await expect(ctrl.tripsSummary('t-other', 'v-car')).rejects.toBeInstanceOf(NotFoundException);
  });
});
