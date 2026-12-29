import 'reflect-metadata';
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { IS_PUBLIC_KEY, JwtAuthGuard, ROLES_KEY } from './jwt-auth.guard.js';
import { CanonicalRole, isPlatformOwner, isResellerOrAbove, normalizeRole } from './roles.js';
import { AdminRegistryController } from '../device-compatibility/admin-registry.controller.js';
import { ProtocolsController, DeviceModelsController, DeviceCompatibilityController } from '../device-compatibility/device-compatibility.module.js';
import { DeviceOnboardingService } from '../device-onboarding/device-onboarding.service.js';
import { DeviceOnboardingController } from '../device-onboarding/device-onboarding.controller.js';
import { AdminController } from '../admin/admin.module.js';
import { GpsSimulatorController } from '../simulator/gps-simulator.module.js';
import { TroubleshootingController } from '../troubleshooting/troubleshooting.module.js';
import { ViewModeController } from '../vehicles/view-mode.service.js';
import { VehiclesController } from '../vehicles/vehicles.module.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function makeGuardFor(targetClass: { prototype: Record<string, unknown> }, handlerName?: string) {
  const handler = handlerName ? targetClass.prototype[handlerName] : undefined;
  const reflector = new Reflector();
  const guard = new JwtAuthGuard(reflector);
  const run = (role: string, path = '/api/test') => {
    const ctx = {
      getHandler: () => (typeof handler === 'function' ? handler : (() => {})),
      getClass: () => targetClass,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          url: path,
          user: { userId: 'u1', tenantId: 'tenant_a', email: 'u@test.au', role, name: 'U' },
        }),
      }),
    } as unknown as ExecutionContext;
    return guard.canActivate(ctx);
  };
  return { run, isPublic: reflector.getAllAndOverride(IS_PUBLIC_KEY, [targetClass]), roles: reflector.getAllAndOverride(ROLES_KEY, [targetClass]) };
}

describe('Phase 1 — 5-Rung Role Ladder & Default-Deny Enforcement', () => {
  it('maps legacy roles safely onto the canonical 5-rung ladder (ADMIN -> OWNER)', () => {
    expect(normalizeRole('SUPER_ADMIN')).toBe(CanonicalRole.SUPER_ADMIN);
    expect(normalizeRole('BACK_OFFICE_ADMIN')).toBe(CanonicalRole.SUPER_ADMIN);
    expect(normalizeRole('RESELLER')).toBe(CanonicalRole.RESELLER);
    expect(normalizeRole('PARTNER')).toBe(CanonicalRole.RESELLER);
    expect(normalizeRole('OWNER')).toBe(CanonicalRole.OWNER);
    expect(normalizeRole('ADMIN')).toBe(CanonicalRole.OWNER);
    expect(normalizeRole('BRANCH_MANAGER')).toBe(CanonicalRole.OWNER);
    expect(normalizeRole('DISPATCHER')).toBe(CanonicalRole.MANAGER);
    expect(normalizeRole('OPERATOR')).toBe(CanonicalRole.MANAGER);
    expect(normalizeRole('VIEWER')).toBe(CanonicalRole.MANAGER);
    expect(normalizeRole('DRIVER')).toBe(CanonicalRole.DRIVER);
    expect(normalizeRole('UNKNOWN_FUTURE_ROLE')).toBe(CanonicalRole.MANAGER);

    expect(isPlatformOwner('SUPER_ADMIN')).toBe(true);
    expect(isPlatformOwner('ADMIN')).toBe(false);
    expect(isResellerOrAbove('RESELLER')).toBe(true);
    expect(isResellerOrAbove('OWNER')).toBe(false);
  });

  it('locks /api/protocols, /api/device-models, and /api/device-compatibility to SUPER_ADMIN & RESELLER (OWNER/ADMIN/DRIVER -> 403)', () => {
    for (const ctrl of [ProtocolsController, DeviceModelsController, DeviceCompatibilityController, TroubleshootingController]) {
      const g = makeGuardFor(ctrl);
      expect(g.run('SUPER_ADMIN')).toBe(true);
      expect(g.run('RESELLER')).toBe(true);
      expect(() => g.run('OWNER')).toThrow(ForbiddenException);
      expect(() => g.run('ADMIN')).toThrow(ForbiddenException);
      expect(() => g.run('DISPATCHER')).toThrow(ForbiddenException);
      expect(() => g.run('DRIVER')).toThrow(ForbiddenException);
    }
  });

  it('locks /api/admin/{protocols,device-models,endpoints} CRUD and /api/simulator strictly to SUPER_ADMIN', () => {
    for (const ctrl of [AdminRegistryController, GpsSimulatorController]) {
      const g = makeGuardFor(ctrl);
      expect(g.run('SUPER_ADMIN')).toBe(true);
      expect(() => g.run('RESELLER')).toThrow(ForbiddenException);
      expect(() => g.run('OWNER')).toThrow(ForbiddenException);
      expect(() => g.run('ADMIN')).toThrow(ForbiddenException);
      expect(() => g.run('DRIVER')).toThrow(ForbiddenException);
    }
  });

  it('locks /api/admin/** to SUPER_ADMIN & RESELLER read-only, rejecting OWNER/ADMIN/DRIVER', () => {
    const g = makeGuardFor(AdminController);
    expect(g.run('SUPER_ADMIN', '/api/admin/overview')).toBe(true);
    expect(g.run('RESELLER', '/api/admin/overview')).toBe(true);
    expect(() => g.run('OWNER', '/api/admin/overview')).toThrow(ForbiddenException);
    expect(() => g.run('ADMIN', '/api/admin/overview')).toThrow(ForbiddenException);
    expect(() => g.run('DRIVER', '/api/admin/overview')).toThrow(ForbiddenException);
  });

  it('strips ports, protocols, engines, and transports from GET /api/onboarding/device-choices', async () => {
    const prisma = {
      gpsDeviceModel: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'm1', brand: 'Teltonika', model: 'FMC130', cellular: '4G LTE Cat-1', auBand28: true, lifecycleStatus: 'SERVER_PROTOCOL_VERIFIED' },
        ]),
      },
    } as unknown as PrismaService;
    const svc = new DeviceOnboardingService(prisma);
    const choices = await svc.listCustomerDeviceChoices();
    expect(choices).toHaveLength(1);
    expect(Object.keys(choices[0]).sort()).toEqual(['brand', 'friendlyLabel', 'hasBand28', 'id', 'lifecycleStatus', 'model']);
    expect(choices[0].friendlyLabel).toContain('4G vehicle GPS tracker');
    expect(choices[0]).not.toHaveProperty('protocol');
    expect(choices[0]).not.toHaveProperty('defaultPort');
  });

  it('blocks DISPATCHER/DRIVER from self-escalating ViewMode to FULL', () => {
    const ctrl = new ViewModeController({ setUserMode: vi.fn().mockResolvedValue({ mode: 'FULL' }) } as never);
    expect(() =>
      ctrl.setUserMode('t1', { mode: 'FULL' }, { userId: 'u1', tenantId: 't1', email: 'd@t.au', role: 'DRIVER', name: 'D' }),
    ).toThrow(ForbiddenException);
    expect(() =>
      ctrl.setUserMode('t1', { mode: 'FULL' }, { userId: 'u2', tenantId: 't1', email: 'm@t.au', role: 'DISPATCHER', name: 'M' }),
    ).toThrow(ForbiddenException);
  });

  it('allows SUPER_ADMIN on Device Integration endpoints while rejecting legacy ADMIN (-> OWNER) with 403', () => {
    const g = makeGuardFor(AdminRegistryController);
    expect(g.run('SUPER_ADMIN', '/api/admin/protocols')).toBe(true);
    expect(() => g.run('ADMIN', '/api/admin/protocols')).toThrow(ForbiddenException);
    expect(() => g.run('OWNER', '/api/admin/protocols')).toThrow(ForbiddenException);
    expect(() => g.run('DISPATCHER', '/api/admin/protocols')).toThrow(ForbiddenException);
    expect(() => g.run('DRIVER', '/api/admin/protocols')).toThrow(ForbiddenException);
  });

  it('locks pair-device APIs strictly to SUPER_ADMIN and RESELLER (OWNER/ADMIN/MANAGER/DRIVER -> 403)', () => {
    const choicesGuard = makeGuardFor(DeviceOnboardingController, 'listDeviceChoices');
    const pairGuard = makeGuardFor(VehiclesController, 'pairDevice');
    for (const guard of [choicesGuard, pairGuard]) {
      expect(guard.run('SUPER_ADMIN')).toBe(true);
      expect(guard.run('RESELLER')).toBe(true);
      expect(() => guard.run('OWNER')).toThrow(ForbiddenException);
      expect(() => guard.run('ADMIN')).toThrow(ForbiddenException);
      expect(() => guard.run('MANAGER')).toThrow(ForbiddenException);
      expect(() => guard.run('DISPATCHER')).toThrow(ForbiddenException);
      expect(() => guard.run('DRIVER')).toThrow(ForbiddenException);
    }
  });
});
