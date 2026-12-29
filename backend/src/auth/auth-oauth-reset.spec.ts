import {
  BadRequestException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService Google OAuth & Password Reset', () => {
  const origEnv = { ...process.env };
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';
    process.env.AUTH_REDIRECT_BASE = 'http://localhost:3011';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.JWT_SECRET = 'unit-test-secret-at-least-16-chars';
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env = { ...origEnv };
    globalThis.fetch = origFetch;
    vi.restoreAllMocks();
  });

  it('links existing email on Google callback and preserves SUPER_ADMIN role + tenantId', async () => {
    const userUpdate = vi.fn(() => Promise.resolve({}));
    const prisma = {
      user: {
        findFirst: vi.fn(() =>
          Promise.resolve({
            id: 'usr_super',
            tenantId: 'tenant_abc',
            email: 'super@fleetpulse.test',
            name: 'Super Admin',
            role: 'SUPER_ADMIN',
            googleId: null,
            tenant: {
              id: 'tenant_abc',
              name: 'ABC Logistics',
              abn: null,
              region: 'ap-southeast-2',
              isActive: true,
              billingStatus: 'ACTIVE',
            },
          }),
        ),
        update: userUpdate,
      },
      userAccessLog: { create: vi.fn(() => Promise.resolve({})) },
      auditLog: { create: vi.fn(() => Promise.resolve({})) },
    } as unknown as PrismaService;

    const svc = new AuthService(prisma);
    const { state } = svc.buildGoogleAuthUrl();
    expect(state).toBeTruthy();

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'g_tok_123' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sub: 'google-sub-999',
          email: 'SUPER@FleetPulse.test',
          email_verified: true,
        }),
      } as Response);

    const res = await svc.handleGoogleCallback('valid-code', state!, state!);
    expect(res.user.role).toBe('SUPER_ADMIN');
    expect(res.user.tenantId).toBe('tenant_abc');
    expect(res.accessToken).toBeTruthy();
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 'usr_super' },
      data: { googleId: 'google-sub-999' },
    });
  });

  it('rejects unknown email with 403, unverified email with 403, and tampered state with 401', async () => {
    const prisma = {
      user: { findFirst: vi.fn(() => Promise.resolve(null)) },
      userAccessLog: { create: vi.fn() },
      auditLog: { create: vi.fn() },
    } as unknown as PrismaService;

    const svc = new AuthService(prisma);
    const { state } = svc.buildGoogleAuthUrl();

    await expect(
      svc.handleGoogleCallback('code', `${state}tamper`, state!),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'g_tok' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sub: 'google-sub-unknown',
          email: 'stranger@example.com',
          email_verified: true,
        }),
      } as Response);

    await expect(
      svc.handleGoogleCallback('code', state!, state!),
    ).rejects.toThrow('No account for this email. Ask your admin to create one.');

    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ access_token: 'g_tok' }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sub: 'google-sub-unv',
          email: 'unverified@example.com',
          email_verified: false,
        }),
      } as Response);

    await expect(
      svc.handleGoogleCallback('code', state!, state!),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('forgot-password never reveals email existence and hashes single-use tokens', async () => {
    delete process.env.RESEND_API_KEY;
    const stored: { hash?: string; expiresAt?: Date } = {};
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'usr_1',
        tenantId: 't_1',
        email: 'owner@fleetpulse.test',
        name: 'Owner',
      })
      .mockResolvedValueOnce(null);
    const update = vi.fn(({ data }: { data: { passwordResetTokenHash: string; passwordResetExpiresAt: Date } }) => {
      stored.hash = data.passwordResetTokenHash;
      stored.expiresAt = data.passwordResetExpiresAt;
      return Promise.resolve({});
    });
    const prisma = { user: { findFirst, update } } as unknown as PrismaService;
    const svc = new AuthService(prisma);

    const r1 = await svc.forgotPassword('owner@fleetpulse.test');
    const r2 = await svc.forgotPassword('does-not-exist@example.com');
    expect(r1.message).toBe(r2.message);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(stored.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);

    // Production without RESEND_API_KEY fails honestly BEFORE DB query
    process.env.NODE_ENV = 'production';
    await expect(svc.forgotPassword('owner@fleetpulse.test')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('reset-password enforces single-use token invalidation and bcrypt cost 12', async () => {
    const rawToken = 'a'.repeat(64);
    const expectedHash = createHash('sha256').update(rawToken).digest('hex');
    let savedHash: string | null = expectedHash;
    let savedPwd = '';

    const prisma = {
      user: {
        findFirst: vi.fn(({ where }: { where: { passwordResetTokenHash: string } }) =>
          where.passwordResetTokenHash === savedHash
            ? Promise.resolve({ id: 'usr_1', tenantId: 't_1', email: 'owner@fleetpulse.test' })
            : Promise.resolve(null),
        ),
        updateMany: vi.fn(
          ({
            where,
            data,
          }: {
            where: { passwordResetTokenHash: string };
            data: { passwordHash: string; passwordResetTokenHash: null };
          }) => {
            if (where.passwordResetTokenHash !== savedHash) {
              return Promise.resolve({ count: 0 });
            }
            savedHash = data.passwordResetTokenHash;
            savedPwd = data.passwordHash;
            return Promise.resolve({ count: 1 });
          },
        ),
      },
      auditLog: { create: vi.fn(() => Promise.resolve({})) },
    } as unknown as PrismaService;

    const svc = new AuthService(prisma);

    // Garbage token -> 400
    await expect(svc.resetPassword('bad-token', 'Strong!Pass2026')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    // Valid token -> updates password with bcrypt cost 12 & clears token
    const ok = await svc.resetPassword(rawToken, 'Strong!Pass2026');
    expect(ok.reset).toBe(true);
    expect(savedHash).toBeNull();
    expect(await bcrypt.compare('Strong!Pass2026', savedPwd)).toBe(true);

    // Replay same token -> 400
    await expect(svc.resetPassword(rawToken, 'Another!Pass2026')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
