import 'reflect-metadata';
import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IS_PUBLIC_KEY, JwtAuthGuard, ROLES_KEY } from '../auth/jwt-auth.guard.js';
import { OutboxWorkerService } from '../gateway/outbox-worker.service.js';
import type { AlertsService } from '../alerts/alerts.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { PositionsWsService } from '../realtime/positions-ws.service.js';
import type { RedisService } from '../redis/redis.service.js';

function makeCtx(req: { url: string; method?: string; user?: { userId: string; tenantId: string; email: string; role: string; name: string } }): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET', ...req }),
    }),
  } as unknown as ExecutionContext;
}

describe('Phase 9 Default-Deny JwtAuthGuard & Transactional Outbox Worker', () => {
  const origStrict = process.env.STRICT_AUTH;

  afterEach(() => {
    if (origStrict === undefined) delete process.env.STRICT_AUTH;
    else process.env.STRICT_AUTH = origStrict;
  });

  it('denies anonymous requests on protected routes when STRICT_AUTH=true and allows @Public()/health', () => {
    process.env.STRICT_AUTH = 'true';
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => (key === IS_PUBLIC_KEY ? false : undefined)),
    } as unknown as Reflector;
    const guard = new JwtAuthGuard(reflector);

    expect(() => guard.canActivate(makeCtx({ url: '/api/vehicles' }))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(makeCtx({ url: '/api/sim/cards' }))).toThrow(UnauthorizedException);
    expect(guard.canActivate(makeCtx({ url: '/api/health' }))).toBe(true);
    expect(guard.canActivate(makeCtx({ url: '/api/auth/login' }))).toBe(true);
  });

  it('enforces @Roles(...) authorization and allows valid authenticated tenant users', () => {
    process.env.STRICT_AUTH = 'true';
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === ROLES_KEY) return ['ADMIN', 'OWNER'];
        return undefined;
      }),
    } as unknown as Reflector;
    const guard = new JwtAuthGuard(reflector);

    expect(() =>
      guard.canActivate(
        makeCtx({
          url: '/api/sim/cards/1/reveal-apn-password',
          user: { userId: 'u1', tenantId: 't1', email: 'driver@test.au', role: 'DRIVER', name: 'D' },
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(
      guard.canActivate(
        makeCtx({
          url: '/api/sim/cards/1/reveal-apn-password',
          user: { userId: 'u2', tenantId: 't1', email: 'admin@test.au', role: 'ADMIN', name: 'A' },
        }),
      ),
    ).toBe(true);
  });

  it('processes outbox events, fans out geofence/alert/WS, and dead-letters after 5 failures', async () => {
    const updatedRows: Array<{ where: { id: string }; data: Record<string, unknown> }> = [];
    const alertsEnqueued: unknown[] = [];
    const wsPublished: unknown[] = [];

    const prisma = {
      telemetryOutbox: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'evt-ok',
            tenantId: 't1',
            eventType: 'POSITION_INGESTED',
            attempts: 0,
            payload: {
              deviceId: 'd1',
              vehicleId: 'v1',
              imei: '864210060000001',
              latitude: -33.8688,
              longitude: 151.2093,
              speedKmh: 72,
              ignition: true,
              fixTime: new Date().toISOString(),
            },
          },
          {
            id: 'evt-fail',
            tenantId: 't1',
            eventType: 'POSITION_INGESTED',
            attempts: 4,
            payload: {
              deviceId: 'd2',
              vehicleId: 'v2',
              imei: '864210060000002',
              latitude: -33.86,
              longitude: 151.2,
              speedKmh: 90,
              ignition: true,
              fixTime: new Date().toISOString(),
            },
          },
        ]),
        update: vi.fn().mockImplementation((arg: { where: { id: string }; data: Record<string, unknown> }) => {
          updatedRows.push(arg);
          return Promise.resolve({});
        }),
      },
      geofence: {
        findMany: vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('DB transient failure')),
      },
      geofenceEvent: { create: vi.fn() },
    } as unknown as PrismaService;

    const redis = {
      acquireLock: vi.fn().mockResolvedValue(true),
      releaseLock: vi.fn().mockResolvedValue(undefined),
    } as unknown as RedisService;

    const alerts = {
      enqueuePositionEvaluation: vi.fn().mockImplementation((p: unknown) => {
        alertsEnqueued.push(p);
        return Promise.resolve();
      }),
    } as unknown as AlertsService;

    const ws = {
      publishUpdate: vi.fn().mockImplementation((p: unknown) => {
        wsPublished.push(p);
        return Promise.resolve();
      }),
    } as unknown as PositionsWsService;

    const worker = new OutboxWorkerService(prisma, redis, alerts, ws);
    const res = await worker.processBatch();

    expect(res.processed).toBe(1);
    expect(res.failed).toBe(1);
    expect(alertsEnqueued).toHaveLength(1);
    expect(wsPublished).toHaveLength(1);
    expect(updatedRows.find((r) => r.where.id === 'evt-ok')?.data.status).toBe('PROCESSED');
    expect(updatedRows.find((r) => r.where.id === 'evt-fail')?.data.status).toBe('FAILED');
    expect(updatedRows.find((r) => r.where.id === 'evt-fail')?.data.attempts).toBe(5);
  });
});
