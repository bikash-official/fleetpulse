import { describe, expect, it, vi } from 'vitest';
import { GatewayService } from '../gateway/gateway.module.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';
import { PositionPollerService } from './position-poller.service.js';

describe('PositionPollerService & TRACCAR_BRIDGE canonical dedupe', () => {
  it('routes bridged positions through GatewayService.persistNormalizedPacket with source=TRACCAR_BRIDGE and drops duplicates across native + bridge', async () => {
    const outboxKeys = new Set<string>();
    const createdPositions: Array<{ data: { attributes: Record<string, unknown> } }> = [];
    const createdOutbox: Array<{ data: { dedupeKey: string; payload: Record<string, unknown> } }> = [];

    const tx = {
      telemetryOutbox: {
        findUnique: vi.fn().mockImplementation(({ where }: { where: { dedupeKey: string } }) =>
          Promise.resolve(outboxKeys.has(where.dedupeKey) ? { id: 'existing' } : null),
        ),
        create: vi.fn().mockImplementation((arg: { data: { dedupeKey: string; payload: Record<string, unknown> } }) => {
          outboxKeys.add(arg.data.dedupeKey);
          createdOutbox.push(arg);
          return Promise.resolve({ id: `evt-${createdOutbox.length}` });
        }),
      },
      position: {
        create: vi.fn().mockImplementation((arg: { data: { attributes: Record<string, unknown> } }) => {
          createdPositions.push(arg);
          return Promise.resolve({ id: `pos-${createdPositions.length}` });
        }),
      },
    };

    const mockPrisma = {
      tenant: { findMany: vi.fn().mockResolvedValue([{ id: 'tenant_a' }]) },
      gpsDevice: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'dev-1',
          tenantId: 'tenant_a',
          imei: '864210060000123',
          vehicleId: 'veh-1',
          vehicle: { id: 'veh-1', registrationNumber: 'NSW-123', lastPositionAt: null },
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      vehicle: { update: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn().mockImplementation((cb: (client: typeof tx) => Promise<boolean>) => cb(tx)),
    } as unknown as PrismaService;

    const tsIso = new Date(Date.now() - 10_000).toISOString();
    const mockEngine = {
      checkHealth: vi.fn().mockResolvedValue({ online: true, authReady: true, status: 'CONNECTED' }),
      getLivePositions: vi.fn().mockResolvedValue([
        {
          deviceId: 'dev-1',
          vehicleId: 'veh-1',
          imei: '864210060000123',
          latitude: -33.86881,
          longitude: 151.20931,
          altitude: 12,
          speedKmh: 48,
          course: 90,
          ignition: true,
          fixTime: tsIso,
          source: 'live-engine',
        },
      ]),
    } as unknown as TelemetryEngineService;

    const gateway = new GatewayService(mockPrisma);
    const poller = new PositionPollerService(mockPrisma, mockEngine, gateway);

    // 1. First poll ingests via canonical outbox + sets source=TRACCAR_BRIDGE
    const first = await poller.pollOnce();
    expect(first).toEqual({ routed: 1, dropped: 0 });
    expect(createdPositions).toHaveLength(1);
    expect(createdOutbox).toHaveLength(1);
    expect(createdPositions[0].data.attributes.source).toBe('TRACCAR_BRIDGE');
    expect(createdOutbox[0].data.payload.source).toBe('TRACCAR_BRIDGE');
    expect(createdOutbox[0].data.payload.registrationNumber).toBe('NSW-123');
    expect(createdOutbox[0].data.dedupeKey).toBe(
      `dev-1:${new Date(tsIso).getTime()}:-33.86881:151.20931`,
    );

    // 2. Same IMEI+ts+lat+lon arriving again (via bridge or native gateway replica) MUST be dropped by DB dedupeKey
    const secondGateway = new GatewayService(mockPrisma);
    const dupRes = await secondGateway.persistNormalizedPacket({
      protocol: 'teltonika',
      deviceImei: '864210060000123',
      packetType: 'POSITION',
      deviceTimestamp: new Date(tsIso),
      serverReceivedAt: new Date(),
      latitude: -33.86881,
      longitude: 151.20931,
      speedKmh: 48,
      heading: 90,
      ignition: true,
      gpsValid: true,
      attributes: {},
    });
    expect(dupRes).toEqual({ accepted: false, reason: 'DUPLICATE' });
    expect(createdPositions).toHaveLength(1);
    expect(createdOutbox).toHaveLength(1);
    expect(secondGateway.getMetrics().duplicatesDropped).toBe(1);
  });

  it('idles quietly when Traccar bridge auth is not ready', async () => {
    const getLivePositions = vi.fn();
    const mockEngine = {
      checkHealth: vi.fn().mockResolvedValue({ online: true, authReady: false, status: 'AUTHENTICATION_REQUIRED' }),
      getLivePositions,
    } as unknown as TelemetryEngineService;
    const poller = new PositionPollerService({} as PrismaService, mockEngine, {} as GatewayService);
    const res = await poller.pollOnce();
    expect(res).toEqual({ routed: 0, dropped: 0 });
    expect(getLivePositions).not.toHaveBeenCalled();
  });
});
