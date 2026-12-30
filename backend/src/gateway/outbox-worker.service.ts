import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AlertsService } from '../alerts/alerts.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PositionsWsService } from '../realtime/positions-ws.service.js';
import { RedisService } from '../redis/redis.service.js';
import { evaluateGeofenceTransitions, type GeofenceShape } from './geofence-evaluator.js';

const MAX_OUTBOX_ATTEMPTS = 5;

export interface OutboxPositionPayload {
  deviceId: string;
  vehicleId: string;
  imei: string;
  registrationNumber?: string;
  source?: string;
  dataSource?: string;
  latitude?: number;
  longitude?: number;
  heading?: number;
  ignition?: boolean;
  speedKmh: number;
  fixTime: string;
  isOutOfOrder?: boolean;
}

/**
 * Database-authoritative Transactional Outbox worker.
 * Claims PENDING telemetry_outbox rows under a Redis mutex (multi-replica safe),
 * runs geofence + alert + WebSocket fan-out idempotently, retries failures,
 * and promotes permanently failing rows to FAILED (dead-letter) with lastError.
 */
@Injectable()
export class OutboxWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxWorkerService.name);
  private readonly insideByVehicle = new Map<string, Set<string>>();
  private timer: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly alertsService: AlertsService,
    private readonly wsService: PositionsWsService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_OUTBOX_WORKER === 'true') {
      return;
    }
    this.timer = setInterval(() => {
      void this.processBatch();
    }, 3000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processBatch(limit = 50): Promise<{ processed: number; failed: number; skippedByLock?: boolean }> {
    if (this.processing) return { processed: 0, failed: 0, skippedByLock: true };
    const lockKey = 'fleetpulse:lock:outbox-worker';
    const token = randomUUID();
    const locked = await this.redis.acquireLock(lockKey, token, 15);
    if (!locked) return { processed: 0, failed: 0, skippedByLock: true };

    this.processing = true;
    let processed = 0;
    let failed = 0;
    try {
      const pending = await this.prisma.telemetryOutbox.findMany({
        where: { status: 'PENDING', attempts: { lt: MAX_OUTBOX_ATTEMPTS } },
        orderBy: { createdAt: 'asc' },
        take: limit,
      });

      for (const evt of pending) {
        try {
          if (evt.eventType === 'POSITION_INGESTED') {
            await this.handlePositionIngested(evt.id, evt.tenantId, evt.payload as unknown as OutboxPositionPayload);
          }
          await this.prisma.telemetryOutbox.update({
            where: { id: evt.id },
            data: { status: 'PROCESSED', processedAt: new Date(), attempts: { increment: 1 }, lastError: null },
          });
          processed += 1;
        } catch (err) {
          failed += 1;
          const nextAttempts = evt.attempts + 1;
          const isDeadLetter = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
          await this.prisma.telemetryOutbox.update({
            where: { id: evt.id },
            data: {
              attempts: nextAttempts,
              status: isDeadLetter ? 'FAILED' : 'PENDING',
              lastError: err instanceof Error ? err.message.slice(0, 500) : String(err),
            },
          });
          if (isDeadLetter) {
            this.logger.error(`Outbox dead-lettered event ${evt.id} after ${nextAttempts} attempts.`);
          }
        }
      }
      return { processed, failed };
    } finally {
      this.processing = false;
      await this.redis.releaseLock(lockKey, token);
    }
  }

  async getStats(tenantId: string) {
    const groups = await this.prisma.telemetryOutbox.groupBy({
      by: ['status'],
      where: { tenantId },
      _count: { _all: true },
    });
    const counts = { PENDING: 0, PROCESSED: 0, FAILED: 0 };
    for (const g of groups) {
      if (g.status in counts) counts[g.status as keyof typeof counts] = g._count._all;
    }
    return { tenantId, ...counts, maxAttempts: MAX_OUTBOX_ATTEMPTS };
  }

  async replayFailed(tenantId: string, actorEmail = 'operator', requestedLimit = 50) {
    const limit = Math.min(100, Math.max(1, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 50));
    const lockKey = `fleetpulse:lock:outbox-replay:${tenantId}`;
    const token = randomUUID();
    const locked = await this.redis.acquireLock(lockKey, token, 15);
    if (!locked) {
      return { tenantId, replayed: 0, limit, skippedByLock: true };
    }
    try {
      const failedRows = await this.prisma.telemetryOutbox.findMany({
        where: { tenantId, status: 'FAILED' },
        orderBy: { createdAt: 'asc' },
        take: limit,
        select: { id: true },
      });
      if (failedRows.length === 0) {
        return { tenantId, replayed: 0, limit, skippedByLock: false };
      }
      const ids = failedRows.map((r) => r.id);
      const res = await this.prisma.telemetryOutbox.updateMany({
        where: { tenantId, id: { in: ids }, status: 'FAILED' },
        data: { status: 'PENDING', attempts: 0, lastError: null },
      });
      await this.prisma.auditLog.create({
        data: {
          tenantId,
          userEmail: actorEmail,
          action: 'OUTBOX_FAILED_REPLAYED',
          entity: 'TelemetryOutbox',
          entityId: tenantId,
          meta: { replayedCount: res.count, limit },
        },
      });
      return { tenantId, replayed: res.count, limit, skippedByLock: false };
    } finally {
      await this.redis.releaseLock(lockKey, token);
    }
  }

  async getDeadLetters(opts: { tenantId?: string; status?: string; page?: number; pageSize?: number }) {
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(opts.pageSize ?? 25)));
    const statusFilter = opts.status?.toUpperCase();
    const validStatus =
      statusFilter === 'PENDING' || statusFilter === 'PROCESSED' || statusFilter === 'FAILED'
        ? statusFilter
        : statusFilter === 'ALL'
          ? undefined
          : 'FAILED';
    const where = {
      ...(opts.tenantId ? { tenantId: opts.tenantId } : {}),
      ...(validStatus ? { status: validStatus } : {}),
    };
    const [total, rows, grouped] = await Promise.all([
      this.prisma.telemetryOutbox.count({ where }),
      this.prisma.telemetryOutbox.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.telemetryOutbox.groupBy({
        by: ['status'],
        ...(opts.tenantId ? { where: { tenantId: opts.tenantId } } : {}),
        _count: { _all: true },
      }),
    ]);
    const counts = { PENDING: 0, PROCESSED: 0, FAILED: 0 };
    for (const g of grouped) {
      if (g.status in counts) counts[g.status as keyof typeof counts] = g._count._all;
    }
    return {
      page,
      pageSize,
      total,
      counts,
      maxAttempts: MAX_OUTBOX_ATTEMPTS,
      items: rows.map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        eventType: r.eventType,
        dedupeKey: r.dedupeKey,
        status: r.status,
        attempts: r.attempts,
        lastError: r.lastError,
        payload: r.payload,
        createdAt: r.createdAt,
        processedAt: r.processedAt,
      })),
    };
  }

  async replayEventById(id: string, actorEmail = 'operator') {
    const existing = await this.prisma.telemetryOutbox.findUnique({ where: { id } });
    if (!existing) return { found: false, replayed: false, id };
    const updated = await this.prisma.telemetryOutbox.update({
      where: { id },
      data: { status: 'PENDING', attempts: 0, lastError: null },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId: existing.tenantId,
        userEmail: actorEmail,
        action: 'OUTBOX_EVENT_REPLAYED',
        entity: 'TelemetryOutbox',
        entityId: id,
        meta: { previousStatus: existing.status, previousAttempts: existing.attempts },
      },
    });
    return { found: true, replayed: true, id: updated.id, status: updated.status };
  }

  private async handlePositionIngested(eventId: string, tenantId: string, p: OutboxPositionPayload): Promise<void> {
    if (!p.vehicleId) return;

    // 1. Evaluate geofences when coordinates are present (DB-authoritative fences)
    if (typeof p.latitude === 'number' && typeof p.longitude === 'number') {
      const rawFences = await this.prisma.geofence.findMany({
        where: { tenantId, deletedAt: null, isActive: true },
        select: {
          id: true,
          name: true,
          type: true,
          centerLat: true,
          centerLon: true,
          radiusM: true,
          radiusMeters: true,
          pointsJson: true,
          coordinates: true,
        },
      });
      const fences: GeofenceShape[] = rawFences.map((f) => {
        const polygonRaw = Array.isArray(f.pointsJson) ? f.pointsJson : Array.isArray(f.coordinates) ? f.coordinates : undefined;
        const isCircle = String(f.type ?? '').toUpperCase() === 'CIRCLE' || (typeof f.centerLat === 'number' && typeof f.centerLon === 'number');
        return {
          id: f.id,
          name: f.name,
          shape: isCircle ? 'CIRCLE' : 'POLYGON',
          centerLat: f.centerLat ?? undefined,
          centerLon: f.centerLon ?? undefined,
          radiusM: f.radiusMeters ?? f.radiusM ?? undefined,
          polygon: polygonRaw as Array<[number, number]> | undefined,
        };
      });

      const prev = this.insideByVehicle.get(p.vehicleId) ?? new Set<string>();
      const res = evaluateGeofenceTransitions({ lat: p.latitude, lon: p.longitude, fences, previousInsideIds: prev });
      this.insideByVehicle.set(p.vehicleId, res.insideIds);

      for (const transition of res.events) {
        await this.prisma.geofenceEvent.create({
          data: {
            tenantId,
            vehicleId: p.vehicleId,
            geofenceId: transition.geofenceId,
            eventType: transition.type,
            occurredAt: new Date(p.fixTime),
            latitude: p.latitude,
            longitude: p.longitude,
          },
        });
      }
    }

    // 2. Skip live alert/WS broadcast for out-of-order historical packets
    if (p.isOutOfOrder) return;

    await this.alertsService.enqueuePositionEvaluation({
      tenantId,
      vehicleId: p.vehicleId,
      speedKmh: p.speedKmh,
      ignition: Boolean(p.ignition),
      jobId: `outbox-${eventId}`,
    });

    if (typeof p.latitude === 'number' && typeof p.longitude === 'number') {
      const normalizedSource =
        p.dataSource === 'SIMULATOR' || p.source === 'SIMULATOR'
          ? 'SIMULATOR'
          : p.source === 'TRACCAR_BRIDGE'
            ? 'TRACCAR_BRIDGE'
            : 'LIVE';
      await this.wsService.publishUpdate({
        tenantId,
        vehicleId: p.vehicleId,
        registrationNumber: p.registrationNumber ?? p.imei,
        latitude: p.latitude,
        longitude: p.longitude,
        speedKmh: p.speedKmh,
        heading: p.heading ?? 0,
        status: p.speedKmh > 3 ? 'RUNNING' : p.ignition ? 'IDLE' : 'STOPPED',
        dataSource: normalizedSource,
        fixTime: p.fixTime,
        timestamp: p.fixTime,
      });
    }
  }
}
