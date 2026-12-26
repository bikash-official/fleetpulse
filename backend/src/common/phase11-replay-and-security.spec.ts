import { describe, expect, it, vi } from 'vitest';
import { AlertsService } from '../alerts/alerts.service.js';
import { OutboxWorkerService } from '../gateway/outbox-worker.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { PositionsWsService } from '../realtime/positions-ws.service.js';
import type { RedisService } from '../redis/redis.service.js';

describe('Phase 11 BullMQ Retained jobId Replay & Bounded Replay API', () => {
  it('removes retained failed BullMQ job before re-enqueueing same deterministic jobId', async () => {
    const removeFn = vi.fn().mockResolvedValue(undefined);
    const addFn = vi.fn().mockResolvedValue(undefined);
    const svc = new AlertsService(
      {} as PrismaService,
      {} as RedisService,
      {} as NotificationsService,
    );
    (svc as unknown as { queue: unknown }).queue = {
      getJob: vi.fn().mockResolvedValue({
        getState: vi.fn().mockResolvedValue('failed'),
        remove: removeFn,
      }),
      add: addFn,
    };

    await svc.enqueuePositionEvaluation({
      tenantId: 't1',
      vehicleId: 'v1',
      speedKmh: 95,
      ignition: true,
      jobId: 'outbox-evt-99',
    });

    expect(removeFn).toHaveBeenCalledTimes(1);
    expect(addFn).toHaveBeenCalledWith(
      'evaluate',
      expect.objectContaining({ jobId: 'outbox-evt-99' }),
      expect.objectContaining({ jobId: 'outbox-evt-99' }),
    );
  });

  it('skips duplicate enqueue when matching jobId is still active or waiting', async () => {
    const removeFn = vi.fn();
    const addFn = vi.fn();
    const svc = new AlertsService(
      {} as PrismaService,
      {} as RedisService,
      {} as NotificationsService,
    );
    (svc as unknown as { queue: unknown }).queue = {
      getJob: vi.fn().mockResolvedValue({
        getState: vi.fn().mockResolvedValue('active'),
        remove: removeFn,
      }),
      add: addFn,
    };

    await svc.enqueuePositionEvaluation({
      tenantId: 't1',
      vehicleId: 'v1',
      speedKmh: 95,
      ignition: true,
      jobId: 'outbox-evt-100',
    });

    expect(removeFn).not.toHaveBeenCalled();
    expect(addFn).not.toHaveBeenCalled();
  });

  it('bounds replayFailed batch to <=100, logs AuditLog, and prevents concurrent replay race', async () => {
    const auditLogs: unknown[] = [];
    const findMany = vi.fn().mockResolvedValue([{ id: 'e1' }, { id: 'e2' }]);
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const prisma = {
      telemetryOutbox: { findMany, updateMany },
      auditLog: {
        create: vi.fn().mockImplementation((arg: unknown) => {
          auditLogs.push(arg);
          return Promise.resolve({});
        }),
      },
    } as unknown as PrismaService;

    const redis = {
      acquireLock: vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
      releaseLock: vi.fn().mockResolvedValue(undefined),
    } as unknown as RedisService;

    const worker = new OutboxWorkerService(
      prisma,
      redis,
      {} as AlertsService,
      {} as PositionsWsService,
    );

    const raced = await worker.replayFailed('t1', 'admin@test.au', 50);
    expect(raced.skippedByLock).toBe(true);

    const ok = await worker.replayFailed('t1', 'admin@test.au', 99999);
    expect(ok.limit).toBe(100);
    expect(ok.replayed).toBe(2);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 100 }));
    expect(auditLogs).toHaveLength(1);
  });
});
