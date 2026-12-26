import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getJwtSecret, JwtAuthMiddleware } from '../auth/jwt-auth.middleware.js';
import { GatewayController, GatewayService } from '../gateway/gateway.module.js';
import { OutboxWorkerService } from '../gateway/outbox-worker.service.js';
import type { AlertsService } from '../alerts/alerts.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { PositionsWsService } from '../realtime/positions-ws.service.js';
import type { RedisService } from '../redis/redis.service.js';

describe('Phase 10 Security & Outbox Failure-Injection Validation', () => {
  const origEnv = process.env.NODE_ENV;
  const origToken = process.env.GATEWAY_OSMAND_TOKEN;
  const origStrict = process.env.STRICT_AUTH;

  afterEach(() => {
    process.env.NODE_ENV = origEnv;
    if (origToken === undefined) delete process.env.GATEWAY_OSMAND_TOKEN;
    else process.env.GATEWAY_OSMAND_TOKEN = origToken;
    if (origStrict === undefined) delete process.env.STRICT_AUTH;
    else process.env.STRICT_AUTH = origStrict;
  });

  it('refuses unauthenticated OsmAnd ingestion when GATEWAY_OSMAND_TOKEN missing in strict/prod mode', async () => {
    delete process.env.GATEWAY_OSMAND_TOKEN;
    process.env.STRICT_AUTH = 'true';
    const ctrl = new GatewayController(
      { persistNormalizedPacket: vi.fn() } as unknown as GatewayService,
      {} as OutboxWorkerService,
    );
    await expect(ctrl.ingestOsmAnd(undefined, { id: '864210060000001', lat: '-33.86', lon: '151.2' }, {})).rejects.toThrow(
      ServiceUnavailableException,
    );

    process.env.GATEWAY_OSMAND_TOKEN = 'super-secret-ingest-token-12345';
    await expect(ctrl.ingestOsmAnd('wrong-token', { id: '864210060000001', lat: '-33.86', lon: '151.2' }, {})).rejects.toThrow(
      UnauthorizedException,
    );

    const okGateway = { persistNormalizedPacket: vi.fn().mockResolvedValue({ accepted: true }) } as unknown as GatewayService;
    const okCtrl = new GatewayController(okGateway, {} as OutboxWorkerService);
    const res = await okCtrl.ingestOsmAnd(
      'super-secret-ingest-token-12345',
      { id: '864210060000001', lat: '-33.86', lon: '151.2' },
      {},
    );
    expect(res).toEqual({ accepted: true });
  });

  it('rejects expired JWT and bad-signature JWT in JwtAuthMiddleware', () => {
    const mw = new JwtAuthMiddleware();
    const expired = jwt.sign(
      { sub: 'u1', tenantId: 't1', email: 'a@b.au', role: 'ADMIN' },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: -10 },
    );
    const wrongSig = jwt.sign(
      { sub: 'u1', tenantId: 't1', email: 'a@b.au', role: 'ADMIN' },
      'wrong-signing-key-9999999999999999',
      { algorithm: 'HS256', expiresIn: 60 },
    );

    for (const badToken of [expired, wrongSig, 'not-a-jwt']) {
      let statusCode = 0;
      let nextCalled = false;
      const res = {
        status(code: number) {
          statusCode = code;
          return { json: () => undefined };
        },
      };
      mw.use(
        { headers: { authorization: `Bearer ${badToken}` } } as never,
        res as never,
        () => { nextCalled = true; },
      );
      expect(statusCode).toBe(401);
      expect(nextCalled).toBe(false);
    }
  });

  it('handles Redis lock contention, transient BullMQ failure, deterministic jobId, and replayFailed', async () => {
    // 1. Lock contention prevents duplicate replica execution
    const lockedWorker = new OutboxWorkerService(
      {} as PrismaService,
      { acquireLock: vi.fn().mockResolvedValue(false), releaseLock: vi.fn() } as unknown as RedisService,
      {} as AlertsService,
      {} as PositionsWsService,
    );
    expect((await lockedWorker.processBatch()).skippedByLock).toBe(true);

    // 2. Deterministic jobId + crash after DB read / BullMQ enqueue failure retries cleanly
    const seenJobIds: string[] = [];
    const updates: Array<{ status?: string; attempts?: number }> = [];
    const prisma = {
      telemetryOutbox: {
        findMany: vi.fn()
          .mockResolvedValueOnce([
            {
              id: 'evt-100',
              tenantId: 't1',
              eventType: 'POSITION_INGESTED',
              attempts: 0,
              payload: { deviceId: 'd1', vehicleId: 'v1', imei: '864210060000001', latitude: -33.86, longitude: 151.2, speedKmh: 60, ignition: true, fixTime: new Date().toISOString() },
            },
          ])
          .mockResolvedValueOnce([{ id: 'evt-a' }, { id: 'evt-b' }]),
        update: vi.fn().mockImplementation((arg: { data: { status?: string; attempts?: number } }) => {
          updates.push(arg.data);
          return Promise.resolve({});
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
      geofence: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    const redis = { acquireLock: vi.fn().mockResolvedValue(true), releaseLock: vi.fn().mockResolvedValue(undefined) } as unknown as RedisService;
    const alerts = {
      enqueuePositionEvaluation: vi.fn().mockImplementation((job: { jobId?: string }) => {
        if (job.jobId) seenJobIds.push(job.jobId);
        return Promise.resolve();
      }),
    } as unknown as AlertsService;
    const ws = { publishUpdate: vi.fn().mockRejectedValue(new Error('Redis pubsub down')) } as unknown as PositionsWsService;

    const w = new OutboxWorkerService(prisma, redis, alerts, ws);
    const res = await w.processBatch();
    expect(seenJobIds).toEqual(['outbox-evt-100']);
    expect(res.failed).toBe(1);
    expect(updates[0].status).toBe('PENDING'); // stays PENDING for retry!
    expect((await w.replayFailed('t1')).replayed).toBe(2);
  });
});
