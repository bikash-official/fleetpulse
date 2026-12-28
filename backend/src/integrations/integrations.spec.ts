import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { ROLES_KEY } from '../auth/jwt-auth.guard.js';
import { assertSafeWebhookUrl, isPrivateOrReservedIp, maskCardNumber } from '../common/ssrf-guard.js';
import { DeveloperController } from '../developer/developer.module.js';
import { AccountingController, MyobAdapter, XeroAdapter } from '../enterprise/tier1.module.js';
import { FuelCardsController } from '../fuel-cards/fuel-cards.module.js';
import { IntegrationsController } from './integrations.module.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

function createMockPrisma() {
  return {
    fuelCardTransaction: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'fc1' }),
      update: vi.fn().mockResolvedValue({ id: 'fc1', cardNumber: '7082-0041-1000', matchedStatus: 'RECONCILED' }),
      count: vi.fn().mockResolvedValue(0),
    },
    tollTransaction: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 't1' }),
      count: vi.fn().mockResolvedValue(0),
    },
    zapierSubscription: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => Promise.resolve({ id: 'z1', ...data })),
      delete: vi.fn().mockResolvedValue({ id: 'z1' }),
      count: vi.fn().mockResolvedValue(0),
    },
    fuelCardMapping: {
      findMany: vi.fn().mockResolvedValue([{ id: 'm1', cardNumber: '7082-0041-1000', registrationNumber: 'NSW-001' }]),
      upsert: vi.fn().mockResolvedValue({ id: 'm1', cardNumber: '****-1000' }),
      count: vi.fn().mockResolvedValue(1),
    },
    fuelRecord: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { liters: 0, costAud: 0 } }),
    },
    accountingConnection: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    driver: { count: vi.fn().mockResolvedValue(12) },
    vehicle: { findFirst: vi.fn().mockResolvedValue({ id: 'v1' }) },
    invoice: { findFirst: vi.fn().mockResolvedValue({ id: 'inv1', invoiceNumber: 'INV-1', totalAud: 110, gstAud: 10 }) },
    webhookEndpoint: { create: vi.fn(), findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'a1' }) },
  };
}

describe('Integrations Marketplace Security, Validation & Honesty', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.XERO_CLIENT_ID;
    delete process.env.XERO_CLIENT_SECRET;
    delete process.env.XERO_REDIRECT_URI;
    delete process.env.MYOB_CLIENT_ID;
    delete process.env.MYOB_CLIENT_SECRET;
    delete process.env.MYOB_REDIRECT_URI;
  });

  it('blocks SSRF bypass vectors including IPv6-mapped, decimal, hex, CGNAT, and HTTP URLs', () => {
    const blocked = [
      'http://hooks.zapier.com/hooks/catch/1/2',
      'https://127.0.0.1/hook',
      'https://0.0.0.0/hook',
      'https://localhost/hook',
      'https://sub.localhost/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/internal',
      'https://172.16.0.5/internal',
      'https://192.168.1.1/admin',
      'https://100.64.0.1/cgnat',
      'https://[::1]/hook',
      'https://[::ffff:127.0.0.1]/hook',
      'https://2130706433/hook',
      'https://0x7f000001/hook',
      'https://user:pass@hooks.zapier.com/hook',
      'https://svc.internal/hook',
      'https://printer.local/hook',
    ];
    for (const url of blocked) {
      expect(() => assertSafeWebhookUrl(url), url).toThrow(BadRequestException);
    }
    expect(isPrivateOrReservedIp('::ffff:169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(assertSafeWebhookUrl('https://hooks.zapier.com/hooks/catch/123/abc').hostname).toBe('hooks.zapier.com');
  });

  it('enforces SSRF protection on DeveloperController.createWebhook too', async () => {
    const prisma = createMockPrisma();
    const dev = new DeveloperController(prisma as never, {} as never);
    await expect(dev.createWebhook('tenant_a', { url: 'http://169.254.169.254/latest/meta-data' })).rejects.toThrow(BadRequestException);
    await expect(dev.createWebhook('tenant_a', { url: 'https://[::ffff:127.0.0.1]/hook' })).rejects.toThrow(BadRequestException);
  });

  it('masks legacy unmasked fuel card numbers on read and caps pagination', async () => {
    const prisma = createMockPrisma();
    prisma.fuelCardTransaction.findMany.mockResolvedValueOnce([
      { id: 'fc1', provider: 'AMPOL', cardNumber: '7082-0041-1000', liters: 50, amountAud: 100 },
    ]);
    const ctrl = new IntegrationsController(prisma as never);
    const rows = await ctrl.listFuelCards('tenant_a', '9999', '-5');
    expect(rows[0].cardNumber).toBe('****-1000');
    expect(prisma.fuelCardTransaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant_a' }, take: 200, skip: 0 }),
    );
    expect(maskCardNumber('12')).toBe('****');
    expect(maskCardNumber('****-1234')).toBe('****-1234');
  });

  it('prevents duplicate fuel card and toll imports and validates bad inputs', async () => {
    const prisma = createMockPrisma();
    const ctrl = new IntegrationsController(prisma as never);

    await expect(ctrl.importFuelCards('tenant_a', undefined, { rows: [] })).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.importFuelCards('tenant_a', undefined, {
        rows: [{ provider: 'AMPOL', cardNumber: '7082-0041-1000', liters: -10, amountAud: 50 }],
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.fuelCardTransaction.findFirst.mockResolvedValueOnce({ id: 'existing' });
    const fcRes = await ctrl.importFuelCards('tenant_a', { userId: 'u1', tenantId: 'tenant_a', email: 'owner@test.au', role: 'OWNER', name: 'Owner' }, {
      rows: [{ provider: 'AMPOL', cardNumber: '7082-0041-1000', liters: 50, amountAud: 100, transactionAt: '2026-12-26T00:00:00.000Z' }],
    });
    expect(fcRes).toEqual({ created: 0, matched: 0, unmatched: 0, skippedDuplicates: 1 });
    expect(prisma.fuelCardTransaction.create).not.toHaveBeenCalled();

    prisma.tollTransaction.findFirst.mockResolvedValueOnce({ id: 'existing' });
    const tollRes = await ctrl.importTolls('tenant_a', undefined, {
      rows: [{ provider: 'LINKT', tagNumber: 'TAG-1', gantry: 'M4', amountAud: 9.5, crossedAt: '2026-12-26T00:00:00.000Z' }],
    });
    expect(tollRes).toEqual({ created: 0, skippedDuplicates: 1 });
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it('scopes FuelCards mappings & masks card numbers with tenant isolation', async () => {
    const prisma = createMockPrisma();
    const ctrl = new FuelCardsController(prisma as never);
    const mappings = await ctrl.listMappings('tenant_b');
    expect(mappings[0].cardNumber).toBe('****-1000');
    expect(prisma.fuelCardMapping.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant_b' } }),
    );
  });

  it('reports honest unconfigured Xero/MYOB status and never fabricates OAuth or invoice sync', async () => {
    const prisma = createMockPrisma();
    const ctrl = new AccountingController(prisma as never);
    const status = await ctrl.status('tenant_a');
    expect(status.connections.every((c) => !c.connected && c.mode === 'PENDING_CONFIGURATION')).toBe(true);
    expect(status.chartsOfAccounts).toEqual({ XERO: [], MYOB: [] });

    await expect(ctrl.connect('tenant_a', { provider: 'XERO' })).rejects.toThrow(ServiceUnavailableException);
    await expect(ctrl.syncInvoice('tenant_a', 'inv1', { provider: 'MYOB' })).rejects.toThrow(ServiceUnavailableException);
    expect(new XeroAdapter().isConfigured()).toBe(false);
    expect(new MyobAdapter().isConfigured()).toBe(false);
  });

  it('rejects Zapier cross-tenant deletion and writes audit log on valid create', async () => {
    const prisma = createMockPrisma();
    const ctrl = new IntegrationsController(prisma as never);
    await expect(ctrl.deleteZapier('tenant_b', 'z_owned_by_tenant_a')).rejects.toThrow(/not found/i);

    const created = await ctrl.subscribeZapier('tenant_a', {
      eventType: 'NEW_ALERT',
      targetUrl: 'https://hooks.zapier.com/hooks/catch/12345/abcdef',
    });
    expect(created.tenantId).toBe('tenant_a');
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ action: 'ZAPIER_SUBSCRIPTION_CREATED', tenantId: 'tenant_a' }) }),
    );
  });

  it('declares RBAC @Roles metadata on integration, fuel card, accounting, and webhook controllers', () => {
    const importFuelCardsFn = Object.getOwnPropertyDescriptor(IntegrationsController.prototype, 'importFuelCards')?.value as object;
    const connectFn = Object.getOwnPropertyDescriptor(AccountingController.prototype, 'connect')?.value as object;
    const createWebhookFn = Object.getOwnPropertyDescriptor(DeveloperController.prototype, 'createWebhook')?.value as object;
    expect(Reflect.getMetadata(ROLES_KEY, IntegrationsController)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER']);
    expect(Reflect.getMetadata(ROLES_KEY, importFuelCardsFn)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER']);
    expect(Reflect.getMetadata(ROLES_KEY, FuelCardsController)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER']);
    expect(Reflect.getMetadata(ROLES_KEY, AccountingController)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER']);
    expect(Reflect.getMetadata(ROLES_KEY, connectFn)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER']);
    expect(Reflect.getMetadata(ROLES_KEY, createWebhookFn)).toEqual(['SUPER_ADMIN', 'RESELLER', 'OWNER']);
  });
});
