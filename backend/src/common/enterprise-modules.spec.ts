import { describe, expect, it, vi } from 'vitest';
import { AdminController } from '../admin/admin.module.js';
import { DeviceCompatibilityService } from '../device-compatibility/device-compatibility.module.js';
import { analyzePlaybackPoints } from '../trips/trips.module.js';
import { TroubleshootingService } from '../troubleshooting/troubleshooting.module.js';
import { TyresService } from '../tyres/tyres.module.js';

describe('Enterprise Operations & Back-Office Modules', () => {
  it('analyzes playback points safely without fabricating routes across gaps or invalid coordinates', () => {
    const base = new Date('2026-12-27T00:00:00.000Z').getTime();
    const res = analyzePlaybackPoints(
      [
        { id: '1', lat: -33.8688, lon: 151.2093, speedKmh: 50, course: 90, altitude: 10, ignition: true, valid: true, fixTime: new Date(base).toISOString(), dataSource: 'SIMULATED_MOCK', attributes: null },
        { id: 'bad', lat: 0, lon: 0, speedKmh: 0, course: 0, altitude: 0, ignition: false, valid: true, fixTime: new Date(base + 30_000).toISOString(), dataSource: 'SIMULATED_MOCK', attributes: null },
        { id: '2', lat: -33.8688, lon: 151.22, speedKmh: 112, course: 90, altitude: 12, ignition: true, valid: true, fixTime: new Date(base + 60_000).toISOString(), dataSource: 'SIMULATED_MOCK', attributes: null },
        // 45-minute GPS gap -> must split into 2 segments
        { id: '3', lat: -33.9, lon: 151.25, speedKmh: 0, course: 0, altitude: 15, ignition: false, valid: true, fixTime: new Date(base + 46 * 60_000).toISOString(), dataSource: 'SIMULATED_MOCK', attributes: null },
        { id: '4', lat: -33.9, lon: 151.25, speedKmh: 0, course: 0, altitude: 15, ignition: false, valid: true, fixTime: new Date(base + 50 * 60_000).toISOString(), dataSource: 'SIMULATED_MOCK', attributes: null },
      ],
      100,
      30,
    );

    expect(res.invalidDropped).toBe(1);
    expect(res.gapsCount).toBe(1);
    expect(res.segments.length).toBe(2);
    expect(res.speedViolations.length).toBe(1);
    expect(res.stops.length).toBe(1);
    expect(res.summary.totalDistanceKm).toBeGreaterThan(0.5);
    expect(res.summary.maxSpeedKmh).toBe(112);
  });

  it('validates diagnostic CSV rows, detects bad IMEI/coords/duplicates', () => {
    const svc = new TroubleshootingService({} as never);
    const report = svc.analyzeCsv(
      [
        'imei,timestamp,latitude,longitude,speed',
        '352093089999001,2026-12-27T01:00:00Z,-33.8688,151.2093,55',
        '352093089999001,2026-12-27T01:00:00Z,-33.8688,151.2093,55',
        'BADIMEI,not-a-date,999,151.2,400',
      ].join('\n'),
    );

    expect(report.totalRows).toBe(3);
    expect(report.validRows).toBe(1);
    expect(report.invalidRowsCount).toBe(2);
    expect(report.duplicateRows).toBe(1);
    expect(report.detectedMapping.imei).toBe('imei');
  });

  it('returns truthful read-only diagnostic findings for an offline device', async () => {
    const prismaMock = {
      gpsDevice: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'dev-1',
          imei: '352093080001234',
          model: 'FMC130',
          protocol: 'teltonika',
          isOnline: false,
          isFaulty: true,
          lastCommunicationAt: null,
          vehicle: { id: 'veh-1', registrationNumber: 'NSW-001', name: 'Truck 1', status: 'INACTIVE', lastLatitude: -33.8, lastLongitude: 151.2 },
          heartbeat: null,
          simCards: [],
        }),
      },
      position: { count: vi.fn().mockResolvedValue(0) },
      deviceErrorLog: { findMany: vi.fn().mockResolvedValue([{ id: 'e1', errorCode: 401, description: 'Bad frame', at: new Date() }]) },
      telemetryOutbox: { count: vi.fn().mockResolvedValue(2) },
    };
    const svc = new TroubleshootingService(prismaMock as never);
    const out = await svc.diagnose('tenant_a', { identifier: 'NSW-001' });

    expect(out.found).toBe(true);
    expect(out.readOnly).toBe(true);
    expect(out.device?.imeiMasked).toBe('••••1234');
    expect(out.findings.some((f) => f.category === 'DEVICE_OFFLINE' && f.severity === 'CRITICAL')).toBe(true);
    expect(out.findings.some((f) => f.category === 'NO_TELEMETRY' && f.severity === 'CRITICAL')).toBe(true);
    expect(out.findings.some((f) => f.category === 'DECODER_ERROR' && f.severity === 'WARN')).toBe(true);
  });

  it('keeps device type mappings honest including unintegrated Naturelink NL01/NL02', () => {
    const svc = new DeviceCompatibilityService({} as never);
    const mappings = svc.getMappings();
    expect(mappings.find((m) => m.manufacturer === 'Teltonika')?.decoder).toBe('NATIVE');
    expect(mappings.find((m) => m.manufacturer === 'Concox / Jimi IoT')?.decoder).toBe('NATIVE');
    const nl = mappings.find((m) => m.manufacturer === 'Naturelink');
    expect(nl?.decoder).toBe('UNINTEGRATED');
    expect(nl?.models).toEqual(['NL01', 'NL02']);
  });

  it('persists tyres cleanly via tenant-scoped Asset records and flags pressure/temp anomalies', async () => {
    const prismaMock = {
      asset: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'tyre-1',
            name: 'Michelin X Multi',
            serialNumber: 'TYR-001',
            status: 'MOUNTED',
            assignedToVehicle: { id: 'v1', registrationNumber: 'NSW-001', name: 'Rig 1' },
            lastSeenAt: new Date(),
            lastLocation: JSON.stringify({ brand: 'Michelin', size: '295/80R22.5', position: 'STEER_LEFT', pressurePsi: 82, temperatureC: 76, treadDepthMm: 9.5 }),
            movements: [],
          },
        ]),
      },
    };
    const svc = new TyresService(prismaMock as never);
    const res = await svc.list('tenant_a', {});
    expect(res.total).toBe(1);
    expect(res.summary.lowPressure).toBe(1);
    expect(res.summary.highTemp).toBe(1);
  });

  it('aggregates back-office admin overview with masked sensitive data and zero passwordHash leakage', async () => {
    const prismaMock = {
      tenant: {
        findMany: vi.fn().mockResolvedValue([
          { id: 't1', name: 'Sydney Fleet', slug: 'syd', abn: null, region: 'ap-southeast-2', currency: 'AUD', planCode: 'PLAN-BUSINESS', billingStatus: 'ACTIVE', isActive: true, createdAt: new Date(), _count: { vehicles: 10, gpsDevices: 10, users: 2 } },
        ]),
      },
      gpsDevice: { groupBy: vi.fn().mockResolvedValue([{ isOnline: true, isFaulty: false, _count: { _all: 8 } }, { isOnline: false, isFaulty: true, _count: { _all: 2 } }]) },
      auditLog: { findMany: vi.fn().mockResolvedValue([]) },
      vehicle: { groupBy: vi.fn().mockResolvedValue([{ status: 'RUNNING', _count: { _all: 6 } }, { status: 'STOPPED', _count: { _all: 4 } }]) },
      ticket: { groupBy: vi.fn().mockResolvedValue([{ status: 'OPEN', _count: { _all: 1 } }]) },
      invoice: { aggregate: vi.fn().mockResolvedValue({ _count: { _all: 2 }, _sum: { totalAud: 998 } }) },
      customer: { count: vi.fn().mockResolvedValue(4) },
      user: { findMany: vi.fn().mockResolvedValue([]) },
      technician: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const ctrl = new AdminController(prismaMock as never);
    const overview = await ctrl.getOverview({ userId: 'u1', email: 'a@b.com', role: 'SUPER_ADMIN', tenantId: 't1' });
    expect(overview.totalMrrAud).toBe(499);
    expect(overview.totalVehicles).toBe(10);
    expect(overview.outstandingInvoices.amountAud).toBe(998);
    expect(overview.totalCustomers).toBe(4);
    await ctrl.listUsers({ userId: 'u1', email: 'a@b.com', role: 'SUPER_ADMIN', tenantId: 't1' });
    const selectArg = prismaMock.user.findMany.mock.calls[0][0].select;
    expect(selectArg.passwordHash).toBeUndefined();

    // F-05: non-admin user must be denied regardless of NODE_ENV
    await expect(
      ctrl.getOverview({ userId: 'u2', email: 'c@d.com', role: 'DRIVER', tenantId: 't1' }),
    ).rejects.toThrow();
  });

  it('rejects oversized diagnostic CSV payloads (>512KB) before parsing', () => {
    const svc = new TroubleshootingService({} as never);
    const huge = 'imei,timestamp\n' + '1'.repeat(520_000);
    expect(() => svc.analyzeCsv(huge)).toThrow(/512 KB/);
  });

  it('masks nested IMEI inside admin device logs and validates reseller commission bounds', async () => {
    const prismaMock = {
      deviceErrorLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'log-1',
            tenantId: 't1',
            gpsDeviceId: 'd1',
            errorCode: 400,
            description: 'CRC mismatch',
            at: new Date(),
            gpsDevice: { imei: '352093080009999', model: 'FMC130' },
          },
        ]),
      },
    };
    const ctrl = new AdminController(prismaMock as never);
    const res = await ctrl.listLogs(
      { userId: 'u1', email: 'a@b.com', role: 'SUPER_ADMIN', tenantId: 't1' },
      'device',
    );
    const first = res.items[0] as { imeiMasked?: string; gpsDevice?: { imei?: string; imeiMasked?: string } };
    expect(first.imeiMasked).toBe('••••9999');
    expect(first.gpsDevice?.imeiMasked).toBe('••••9999');
    expect(first.gpsDevice?.imei).toBeUndefined();

    expect(() =>
      ctrl.createReseller(
        { userId: 'u1', email: 'a@b.com', role: 'SUPER_ADMIN', tenantId: 't1' },
        { name: 'Bad Pct', contactEmail: 'x@y.com', commissionPct: 150 },
      ),
    ).toThrow(/commissionPct/);
  });
});
