import { BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { CarrierIntegrationService } from '../carrier-integration/carrier-integration.module.js';
import type { GatewayService } from '../gateway/gateway.module.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { PositionsWsService } from '../realtime/positions-ws.service.js';
import type { RedisService } from '../redis/redis.service.js';
import type { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';
import { AdminController } from './admin.module.js';

const adminUser = {
  userId: 'u-admin',
  tenantId: 'tenant_a',
  email: 'admin@fleetpulse.local',
  name: 'Admin',
  role: 'SUPER_ADMIN',
};

const viewerUser = {
  userId: 'u-view',
  tenantId: 'tenant_a',
  email: 'viewer@fleetpulse.local',
  name: 'Viewer',
  role: 'VIEWER',
};

function makeController(overrides: Partial<Record<string, unknown>> = {}) {
  const prisma = {
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    telemetryOutbox: { groupBy: vi.fn().mockResolvedValue([]) },
    tenant: { findMany: vi.fn().mockResolvedValue([{ id: 't1', name: 'Sydney Co', _count: { vehicles: 957, users: 3, customers: 2 } }]) },
    customer: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(2) },
    eLogUnlockRequest: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'u1', tenantId: 't1', name: 'A', email: 'a@b.au', role: 'SUPER_ADMIN', deletedAt: null, createdAt: new Date(), tenant: { name: 'Sydney Co' } }]) },
    technician: { findMany: vi.fn().mockResolvedValue([]) },
    reseller: { findMany: vi.fn().mockResolvedValue([{ id: 'r1', code: 'RES-1', name: 'Partner AU', _count: { tenants: 1 } }]) },
    auditLog: { findMany: vi.fn().mockResolvedValue([]) },
    tariffPlan: { findMany: vi.fn().mockResolvedValue([]) },
    invoice: { findMany: vi.fn().mockResolvedValue([]) },
    ticket: { findMany: vi.fn().mockResolvedValue([{ id: 'tk1', code: 'T-1', subject: 'Help', status: 'OPEN', tenant: { name: 'Sydney Co' } }]) },
    gpsDevice: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    deviceErrorLog: { findMany: vi.fn().mockResolvedValue([]) },
    ...overrides,
  } as unknown as PrismaService;
  const redis = { ping: vi.fn().mockResolvedValue({ ok: true, latencyMs: 1.2 }) } as unknown as RedisService;
  const gateway = { getMetrics: vi.fn().mockReturnValue({ enabled: true, listeners: [], connectedSockets: 0, packetsReceived: 0, malformedFrames: 0, avgProcessingLatencyMs: 0 }) } as unknown as GatewayService;
  const ws = { getStats: vi.fn().mockReturnValue({ activeConnections: 0, uniqueTenants: 0, redisAvailable: true }) } as unknown as PositionsWsService;
  const engine = { checkHealth: vi.fn().mockResolvedValue({ status: 'CONNECTED', version: '6.18.1', authReady: true, latencyMs: 3.1, detail: 'ok' }) } as unknown as TelemetryEngineService;
  const carriers = { listProviders: vi.fn().mockReturnValue([]) } as unknown as CarrierIntegrationService;
  return new AdminController(prisma, redis, gateway, ws, engine, carriers);
}

describe('AdminController Back Office API & Resilience', () => {
  it('returns /health, /customers, /users, /partners, /logs, /subscriptions, /support, and /troubleshoot cleanly', async () => {
    const ctrl = makeController();
    const health = await ctrl.getHealth(adminUser);
    expect(health.backend).toBe('UP');
    expect(health.database.status).toBe('HEALTHY');
    expect(health.redis.status).toBe('HEALTHY');

    expect((await ctrl.listCustomers(adminUser)).tenants).toHaveLength(1);
    expect((await ctrl.listUsers(adminUser)).backOffice).toHaveLength(1);
    expect(await ctrl.listPartners(adminUser)).toHaveLength(1);
    expect((await ctrl.listLogs(adminUser, 'audit')).type).toBe('audit');
    expect((await ctrl.listSubscriptions(adminUser)).plans).toEqual([]);
    expect((await ctrl.listSupport(adminUser)).total).toBe(1);
    expect((await ctrl.getTroubleshoot(adminUser)).summary.faultyCount).toBe(0);
  });

  it('denies non-platform roles (OWNER, legacy ADMIN, VIEWER) with ForbiddenException', async () => {
    const ctrl = makeController();
    const ownerUser = { ...viewerUser, role: 'OWNER' };
    const legacyAdminUser = { ...viewerUser, role: 'ADMIN' };
    await expect(ctrl.listCustomers(viewerUser)).rejects.toThrow(ForbiddenException);
    await expect(ctrl.listCustomers(ownerUser)).rejects.toThrow(ForbiddenException);
    await expect(ctrl.listCustomers(legacyAdminUser)).rejects.toThrow(ForbiddenException);
    await expect(ctrl.listPartners(ownerUser)).rejects.toThrow(ForbiddenException);
    await expect(ctrl.getTroubleshoot(legacyAdminUser)).rejects.toThrow(ForbiddenException);
    const resellerUser = { ...viewerUser, role: 'RESELLER' };
    expect(() => ctrl.createReseller(resellerUser, { name: 'X', contactEmail: 'x@y.au' })).toThrow(ForbiddenException);
  });

  it('returns structured InternalServerErrorException with actionable message instead of silent crash on DB errors', async () => {
    const ctrl = makeController({
      tenant: { findMany: vi.fn().mockRejectedValue(new Error('DB connection refused')) },
    });
    await expect(ctrl.listCustomers(adminUser)).rejects.toThrow(InternalServerErrorException);
  });

  it('keeps overallStatus HEALTHY when telemetry engine is intentionally DISABLED (native-only mode)', async () => {
    const ctrl = makeController();
    (ctrl as unknown as { telemetryEngine: { checkHealth: ReturnType<typeof vi.fn> } }).telemetryEngine.checkHealth = vi
      .fn()
      .mockResolvedValue({
        status: 'DISABLED',
        version: null,
        authReady: false,
        latencyMs: null,
        detail: 'Disabled via DISABLE_TELEMETRY_ENGINE=true.',
      });
    const health = await ctrl.getHealth(adminUser);
    expect(health.dependencies.traccar.status).toBe('NOT_CONFIGURED');
    expect(health.overallStatus).toBe('HEALTHY');
  });

  it('marks overallStatus DEGRADED when telemetry engine reports AUTHENTICATION_REQUIRED', async () => {
    const ctrl = makeController();
    (ctrl as unknown as { telemetryEngine: { checkHealth: ReturnType<typeof vi.fn> } }).telemetryEngine.checkHealth = vi
      .fn()
      .mockResolvedValue({
        status: 'AUTHENTICATION_REQUIRED',
        version: '6.18.1',
        authReady: false,
        latencyMs: 5.0,
        detail: 'HTTP 401',
      });
    const health = await ctrl.getHealth(adminUser);
    expect(health.dependencies.traccar.status).toBe('DEGRADED');
    expect(health.overallStatus).toBe('DEGRADED');
  });

  it('provisions a new tenant + OWNER user inside a transaction (SUPER_ADMIN only, stores maxVehicles in themeJson)', async () => {
    const txTenantCreate = vi.fn().mockResolvedValue({
      id: 'tenant_acme_1',
      name: 'Acme Logistics',
      slug: 'acme-logistics-abc123',
      region: 'ap-southeast-2',
      planCode: 'PLAN-BUSINESS',
      billingStatus: 'ACTIVE',
      isActive: true,
      createdAt: new Date(),
    });
    const txUserCreate = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'u-owner-1',
      email: data.email,
      name: data.name,
      role: data.role,
      mustChangePassword: data.mustChangePassword,
    }));
    const txAuditCreate = vi.fn().mockResolvedValue({ id: 'aud-1' });
    const ctrl = makeController({
      user: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn().mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          tenant: { create: txTenantCreate },
          user: { create: txUserCreate },
          auditLog: { create: txAuditCreate },
        }),
      ),
    });

    const result = await ctrl.createTenant(adminUser, {
      companyName: 'Acme Logistics',
      ownerEmail: 'owner@acmelogistics.com.au',
      tier: 'Business',
      maxVehicles: 120,
    });

    expect(result.tenant.planCode).toBe('PLAN-BUSINESS');
    expect(result.tenant.maxVehicles).toBe(120);
    expect(result.owner.role).toBe('OWNER');
    expect(result.owner.mustChangePassword).toBe(true);
    expect(result.welcomeEmail.status).toBe('MOCK_DISPATCHED');
    expect(txTenantCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          planCode: 'PLAN-BUSINESS',
          themeJson: expect.objectContaining({ maxVehicles: 120 }),
        }),
      }),
    );
    expect(txUserCreate.mock.calls[0][0].data.passwordHash).toMatch(/^\$2/);
    expect(txAuditCreate).toHaveBeenCalledOnce();

    // Non-SUPER_ADMIN denied & invalid payloads rejected
    await expect(
      ctrl.createTenant({ ...viewerUser, role: 'OWNER' }, { companyName: 'Bad Co', ownerEmail: 'a@b.au' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      ctrl.createTenant({ ...viewerUser, role: 'RESELLER' }, { companyName: 'Bad Co', ownerEmail: 'a@b.au' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      ctrl.createTenant(adminUser, { companyName: 'Bad', ownerEmail: 'not-an-email' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.createTenant(adminUser, { companyName: 'Bad', ownerEmail: 'ok@b.au', maxVehicles: 0 }),
    ).rejects.toThrow(BadRequestException);
  }, 15000);

  it('creates a customer tenant with operator-supplied password, optional ABN, masked audit log, and strict RBAC', async () => {
    const txTenantCreate = vi.fn().mockResolvedValue({
      id: 'tenant_brother_1',
      name: 'Acme Freight',
      slug: 'acme-freight-xyz',
      abn: '51 824 753 556',
      region: 'ap-southeast-2',
      planCode: 'PLAN-STARTER',
      billingStatus: 'ACTIVE',
      isActive: true,
      createdAt: new Date(),
    });
    const txUserCreate = vi.fn().mockImplementation(async ({ data }) => ({
      id: 'u-bro-1',
      email: data.email,
      name: data.name,
      role: data.role,
      mustChangePassword: data.mustChangePassword,
    }));
    const txAuditCreate = vi.fn().mockResolvedValue({ id: 'aud-bro-1' });
    const ctrl = makeController({
      user: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn().mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          tenant: { create: txTenantCreate },
          user: { create: txUserCreate },
          auditLog: { create: txAuditCreate },
        }),
      ),
    });

    const res = await ctrl.createTenant(adminUser, {
      companyName: 'Acme Freight',
      abn: '51824753556',
      contactName: 'Brother Test',
      email: 'brother@acme.test',
      password: 'Strong!Password2026',
      region: 'ap-southeast-2',
      vehicleLimit: 25,
    });

    expect(res.tenant.abn).toBe('51 824 753 556');
    expect(res.tenant.maxVehicles).toBe(25);
    expect(res.owner.email).toBe('brother@acme.test');
    expect(res.owner.role).toBe('OWNER');
    expect(res.owner.mustChangePassword).toBe(false);
    expect(res.welcomeEmail.status).toBe('CREDENTIALS_READY');
    expect(txUserCreate.mock.calls[0][0].data.passwordHash).toMatch(/^\$2/);
    expect(txAuditCreate.mock.calls[0][0].data.meta).not.toHaveProperty('password');
    expect(txAuditCreate.mock.calls[0][0].data.meta.ownerEmailMasked).toBe('b***@acme.test');

    // Invalid ABN / weak password / non-SUPER_ADMIN denied
    await expect(
      ctrl.createTenant(adminUser, { companyName: 'Bad ABN', email: 'x@y.test', abn: '12345678901', password: 'Strong!Password2026' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.createTenant(adminUser, { companyName: 'Weak Pwd', email: 'x@y.test', password: 'weak' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.createTenant({ ...viewerUser, role: 'MANAGER' }, { companyName: 'No', email: 'x@y.test', password: 'Strong!Password2026' }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      ctrl.createTenant({ ...viewerUser, role: 'DRIVER' }, { companyName: 'No', email: 'x@y.test', password: 'Strong!Password2026' }),
    ).rejects.toThrow(ForbiddenException);
  }, 15000);
});
