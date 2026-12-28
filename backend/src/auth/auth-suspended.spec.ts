import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService — Suspended Tenant Enforcement', () => {
  const testPassword = 'ValidTestPassword!2026';
  let passwordHash = '';

  beforeAll(async () => {
    process.env.JWT_SECRET = 'vitest-ephemeral-secret-value-for-suspended-tenant-check';
    passwordHash = await bcrypt.hash(testPassword, 4);
  });

  function makeAuth(tenantOverrides: { isActive: boolean; billingStatus: string }) {
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'u-1',
          tenantId: 't-1',
          email: 'owner@suspended.au',
          name: 'Suspended Owner',
          role: 'OWNER',
          passwordHash,
          tenant: {
            id: 't-1',
            name: 'Suspended Co',
            abn: null,
            region: 'ap-southeast-2',
            ...tenantOverrides,
          },
        }),
      },
      userAccessLog: { create: vi.fn().mockResolvedValue({ id: 'log-1' }) },
    } as unknown as PrismaService;
    return new AuthService(prisma);
  }

  it('rejects suspended tenant with ForbiddenException(ACCOUNT_SUSPENDED) when password matches', async () => {
    const svc = makeAuth({ isActive: false, billingStatus: 'SUSPENDED' });
    let caught: unknown;
    try {
      await svc.login({ email: 'owner@suspended.au', password: testPassword });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ForbiddenException);
    const body = (caught as ForbiddenException).getResponse() as { error: string; message: string };
    expect(body.error).toBe('ACCOUNT_SUSPENDED');
    expect(body.message).toContain('Account Suspended');
  });

  it('rejects billingStatus=SUSPENDED even if isActive remained true', async () => {
    const svc = makeAuth({ isActive: true, billingStatus: 'SUSPENDED' });
    await expect(
      svc.login({ email: 'owner@suspended.au', password: testPassword }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('still returns UnauthorizedException for wrong password (no tenant status enumeration)', async () => {
    const svc = makeAuth({ isActive: false, billingStatus: 'SUSPENDED' });
    await expect(
      svc.login({ email: 'owner@suspended.au', password: 'WrongPassword!123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('allows login when tenant is active', async () => {
    const svc = makeAuth({ isActive: true, billingStatus: 'ACTIVE' });
    const res = await svc.login({ email: 'owner@suspended.au', password: testPassword });
    expect(res.accessToken).toBeTruthy();
    expect(res.user.email).toBe('owner@suspended.au');
  });
});
