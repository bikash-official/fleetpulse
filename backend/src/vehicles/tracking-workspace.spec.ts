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
    expect(link.shareUrl.startsWith('http://localhost:3000/tracking?share=')).toBe(true);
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
});
