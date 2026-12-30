import { describe, expect, it, vi } from 'vitest';
import { toSydneyIsoString } from '../common/sydney-timezone.interceptor.js';
import { OutboxWorkerService } from '../gateway/outbox-worker.service.js';
import { DeviceCompatibilityService } from '../device-compatibility/device-compatibility.module.js';

describe('Enterprise Device & Vehicle Overhaul', () => {
  it('converts UTC timestamps to Australia/Sydney ISO offsets across DST boundaries', () => {
    // December is AEDT (+11:00)
    const summer = toSydneyIsoString(new Date('2026-12-30T03:45:00.000Z'));
    expect(summer).toBe('2026-12-30T14:45:00.000+11:00');
    expect(new Date(summer).getTime()).toBe(new Date('2026-12-30T03:45:00.000Z').getTime());

    // July is AEST (+10:00)
    const winter = toSydneyIsoString(new Date('2026-07-15T03:45:00.000Z'));
    expect(winter).toBe('2026-07-15T13:45:00.000+10:00');
    expect(new Date(winter).getTime()).toBe(new Date('2026-07-15T03:45:00.000Z').getTime());
  });

  it('OutboxWorkerService queries valid Geofence columns (no invalid shape field) and replays DLQ events', async () => {
    const geofenceFindMany = vi.fn().mockResolvedValue([]);
    const updateMock = vi.fn().mockResolvedValue({ id: 'evt1', status: 'PENDING' });
    const auditCreate = vi.fn().mockResolvedValue({});
    const outboxFindMany = vi.fn().mockResolvedValue([
      {
        id: 'evt1',
        tenantId: 't1',
        eventType: 'POSITION_INGESTED',
        dedupeKey: 'k1',
        status: 'PENDING',
        attempts: 0,
        lastError: null,
        payload: { deviceId: 'd1', vehicleId: 'v1', imei: '••••4113', speedKmh: 40, fixTime: '2026-12-30T03:45:00.000Z', latitude: -33.8688, longitude: 151.2093 },
        createdAt: new Date(),
        processedAt: null,
      },
    ]);
    const prisma = {
      telemetryOutbox: {
        findMany: outboxFindMany,
        findUnique: vi.fn().mockResolvedValue({ id: 'evt1', tenantId: 't1', status: 'FAILED', attempts: 5 }),
        update: updateMock,
        count: vi.fn().mockResolvedValue(1),
        groupBy: vi.fn().mockResolvedValue([{ status: 'FAILED', _count: { _all: 1 } }]),
      },
      geofence: { findMany: geofenceFindMany },
      auditLog: { create: auditCreate },
    };
    const redis = { acquireLock: vi.fn().mockResolvedValue(true), releaseLock: vi.fn().mockResolvedValue(undefined) };
    const alerts = { enqueuePositionEvaluation: vi.fn().mockResolvedValue(undefined) };
    const ws = { publishUpdate: vi.fn().mockResolvedValue(undefined) };

    const worker = new OutboxWorkerService(prisma as never, redis as never, alerts as never, ws as never);
    const res = await worker.processBatch(10);
    expect(res.processed).toBe(1);
    expect(res.failed).toBe(0);
    const callArg = geofenceFindMany.mock.calls[0]?.[0] as { select: Record<string, boolean> };
    expect(callArg.select.shape).toBeUndefined();
    expect(callArg.select.type).toBe(true);
    expect(callArg.select.radiusMeters).toBe(true);

    const replay = await worker.replayEventById('evt1', 'super@fleetpulse.test');
    expect(replay.replayed).toBe(true);
    expect(auditCreate).toHaveBeenCalledTimes(1);
  });

  it('returns auto-fill host/port & SMS commands for FMC130 and honest SMS note for NL02', async () => {
    const prisma = {
      gpsDeviceModel: {
        findFirst: vi.fn().mockImplementation(({ where }: { where: { OR: Array<{ id?: string }> } }) => {
          const id = where.OR[0]?.id;
          if (id === 'fmc130') {
            return Promise.resolve({
              id: 'fmc130',
              brand: 'Teltonika',
              model: 'FMC130',
              protocol: 'teltonika',
              defaultServerHost: 'gps.fleetpulse.com.au',
              defaultPort: 6027,
              supportedSensors: ['adblue_level', 'axle_1_load'],
              smsTemplates: [],
              wiringDiagram: null,
              lifecycleStatus: 'SERVER_PROTOCOL_VERIFIED',
              auBand28: true,
              manufacturer: { name: 'Teltonika' },
              protocolFamily: { defaultTransport: 'TCP', endpoints: [{ environment: 'PROD', transport: 'TCP', host: 'gps.fleetpulse.com.au', port: 5027 }] },
            });
          }
          return Promise.resolve({
            id: 'nl02',
            brand: 'Naturelink',
            model: 'NL02',
            protocol: 'jt808',
            defaultServerHost: 'gps.fleetpulse.com.au',
            defaultPort: 6015,
            supportedSensors: ['ignition'],
            smsTemplates: [],
            wiringDiagram: null,
            lifecycleStatus: 'UNVERIFIED_ON_BENCH',
            auBand28: true,
            manufacturer: { name: 'Naturelink' },
            protocolFamily: { defaultTransport: 'TCP', endpoints: [{ environment: 'PROD', transport: 'TCP', host: 'gps.fleetpulse.com.au', port: 5015 }] },
          });
        }),
      },
    };
    const gateway = {
      adapterRegistry: {
        getInternalListenerPort: (proto: string) => (proto === 'teltonika' ? 6027 : proto === 'jt808' ? 6015 : null),
      },
    };
    const svc = new DeviceCompatibilityService(prisma as never, gateway as never);

    const fmc = await svc.getDeviceModelConfig('fmc130');
    expect(fmc.defaultServerHost).toBe('gps.fleetpulse.com.au');
    expect(fmc.defaultServerPort).toBe(6027);
    expect(fmc.smsCommands.length).toBeGreaterThan(0);
    expect(fmc.smsNote).toBeNull();

    const nl02 = await svc.getDeviceModelConfig('nl02');
    expect(nl02.smsCommands).toEqual([]);
    expect(nl02.smsNote).toContain('does not publish SMS command syntax');
  });
});
