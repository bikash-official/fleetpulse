import { describe, expect, it, vi } from 'vitest';
import { OnboardingController } from '../enterprise/tier3.module.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { VehiclesController } from './vehicles.module.js';

function makePairFixture() {
  const createdDevices: Array<Record<string, unknown>> = [];
  const prisma = {
    vehicle: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'veh-1',
        tenantId: 'tenant_a',
        registrationNumber: 'NSW-100',
        installationDate: null,
        gpsDevice: null,
      }),
      update: vi.fn().mockResolvedValue({}),
    },
    gpsDeviceModel: {
      findFirst: vi.fn().mockResolvedValue({
        id: 'mdl-nl02',
        model: 'NL02',
        protocol: 'jt808',
        defaultPort: 5015,
        protocolFamily: {
          code: 'jt808',
          endpoints: [{ environment: 'PROD', port: 5015, transport: 'TCP' }],
        },
      }),
    },
    gpsDevice: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        createdDevices.push(data);
        return Promise.resolve({ id: 'dev-1', ...data });
      }),
      update: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        createdDevices.push(data);
        return Promise.resolve({ id: 'dev-1', ...data });
      }),
    },
    user: { findFirst: vi.fn().mockResolvedValue(null) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
  } as unknown as PrismaService;

  const ctrl = new VehiclesController(prisma);
  return { ctrl, createdDevices };
}

describe('Phase 2 — pair-device port-injection guard & tour persistence', () => {
  it('ignores client-supplied protocol/port for OWNER and legacy ADMIN (resolves from model registry)', async () => {
    const ownerFixture = makePairFixture();
    const resOwner = await ownerFixture.ctrl.pairDevice(
      'tenant_a',
      'veh-1',
      { imei: '352093080001232', model: 'NL02', protocol: 'teltonika', port: 5027 },
      { userId: 'u-own', tenantId: 'tenant_a', email: 'owner@t.au', role: 'OWNER', name: 'Owner' },
    );
    expect(ownerFixture.createdDevices[0]?.protocol).toBe('jt808');
    expect(resOwner.serverAddress.tcpPort).toBe(5015);
    expect(resOwner.friendlySetupText).toContain('port 5015');

    const adminFixture = makePairFixture();
    const resAdmin = await adminFixture.ctrl.pairDevice(
      'tenant_a',
      'veh-1',
      { imei: '352093080001232', model: 'NL02', protocol: 'teltonika', port: 5027 },
      { userId: 'u-adm', tenantId: 'tenant_a', email: 'admin@t.au', role: 'ADMIN', name: 'Legacy Admin' },
    );
    expect(adminFixture.createdDevices[0]?.protocol).toBe('jt808');
    expect(resAdmin.serverAddress.tcpPort).toBe(5015);
  });

  it('honors protocol/port override when caller is SUPER_ADMIN', async () => {
    const saFixture = makePairFixture();
    const res = await saFixture.ctrl.pairDevice(
      'tenant_a',
      'veh-1',
      { imei: '352093080001232', model: 'NL02', protocol: 'teltonika', port: 5027 },
      { userId: 'u-sa', tenantId: 'tenant_a', email: 'sa@fp.au', role: 'SUPER_ADMIN', name: 'Platform Owner' },
    );
    expect(saFixture.createdDevices[0]?.protocol).toBe('teltonika');
    expect(res.serverAddress.tcpPort).toBe(5027);
  });

  it('persists users.preferences.tour without clobbering existing preferences', async () => {
    const savedPayloads: Array<Record<string, unknown>> = [];
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'u-owner',
          preferences: { tooltipFields: ['speed', 'ignition'] },
        }),
        update: vi.fn(({ data }: { data: Record<string, unknown> }) => {
          savedPayloads.push(data);
          return Promise.resolve(data);
        }),
      },
    } as unknown as PrismaService;
    const ctrl = new OnboardingController(prisma);

    const saved = await ctrl.saveTour(
      'tenant_a',
      { step: 2, completed: false, skipped: false },
      { userId: 'u-owner', tenantId: 'tenant_a', email: 'o@t.au', role: 'OWNER', name: 'Owner' },
    );
    expect(saved.persisted).toBe(true);
    expect(saved.step).toBe(2);
    const prefs = savedPayloads[0]?.preferences as Record<string, unknown>;
    expect(prefs.tooltipFields).toEqual(['speed', 'ignition']);
    expect((prefs.tour as { step: number; completed: boolean }).step).toBe(2);
    expect((prefs.tour as { step: number; completed: boolean }).completed).toBe(false);
  });
});
