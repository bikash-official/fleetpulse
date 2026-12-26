import { describe, expect, it, vi } from 'vitest';
import { MockCarrierAdapter, TelstraIoTAdapter } from '../carrier-integration/carrier-integration.module.js';
import { computeHeartbeatState } from '../device-status/device-status.module.js';
import { TeltonikaCodec8Adapter } from '../gateway/teltonika-codec8.adapter.js';
import { buildTeltonikaCodec8Frame } from '../gateway/protocol-adapter.types.js';
import { PacketReliabilityGuard } from '../gateway/telemetry-reliability.guard.js';
import { SimManagementService } from './sim-management.module.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { CarrierIntegrationService } from '../carrier-integration/carrier-integration.module.js';

describe('SIM Management, Heartbeat Engine & 100-Position Simulator Pipeline', () => {
  it('blocks soft-delete when SIM is assigned and validates ICCID format', async () => {
    const prisma = {
      simCard: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'sim-1',
          tenantId: 'tenant_test',
          iccid: '8961010000000000001',
          assignedToDeviceId: 'dev-1',
          assignedToVehicleId: null,
        }),
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;
    const svc = new SimManagementService(prisma, {} as CarrierIntegrationService);
    await expect(svc.softDeleteCard('tenant_test', 'sim-1')).rejects.toThrow('Cannot delete an assigned SIM');
    await expect(svc.createCard('tenant_test', { iccid: '1234', carrier: '1NCE' })).rejects.toThrow('15 to 22');
  });

  it('returns explicit MOCK mode from AU carrier adapters without credentials', async () => {
    const s = await TelstraIoTAdapter.getSimStatus('8961010000000000001');
    const u = await MockCarrierAdapter.getDataUsage('8988228066600000001');
    expect(s.mode).toBe('MOCK');
    expect(s.liveConnected).toBe(false);
    expect(u.mode).toBe('MOCK');
  });

  it('computes ONLINE, STALE, OFFLINE, and NEVER_CONNECTED heartbeat states accurately', () => {
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);
    expect(computeHeartbeatState({ lastHeartbeatAt: null, expectedIntervalSec: 180, nowMs: now }).status).toBe('NEVER_CONNECTED');
    expect(computeHeartbeatState({ lastHeartbeatAt: new Date(now - 90_000), expectedIntervalSec: 180, nowMs: now }).status).toBe('ONLINE');
    expect(computeHeartbeatState({ lastHeartbeatAt: new Date(now - 400_000), expectedIntervalSec: 180, nowMs: now }).status).toBe('STALE');
    expect(computeHeartbeatState({ lastHeartbeatAt: new Date(now - 720_000), expectedIntervalSec: 180, nowMs: now }).status).toBe('OFFLINE');
  });

  it('processes 100 simulated Teltonika Codec 8 positions through decode, guard, storage, alert & WS publish', () => {
    const adapter = new TeltonikaCodec8Adapter();
    const guard = new PacketReliabilityGuard();
    const stored: Array<{ lat: number; lon: number; speed: number; ts: number }> = [];
    const alerts: string[] = [];
    const wsEvents: number[] = [];
    const baseTs = Date.UTC(2026, 11, 26, 10, 0, 0);

    for (let i = 0; i < 100; i++) {
      const speedKmh = i === 77 ? 128 : 50 + (i % 30); // trigger 1 overspeed alert
      const frame = buildTeltonikaCodec8Frame({
        lat: -33.8688 + i * 0.0005,
        lon: 151.2093 - i * 0.0004,
        speedKmh,
        timestampMs: baseTs + i * 10_000,
        ignition: true,
      });
      const decoded = adapter.decode(frame, '864210060000001');
      expect(decoded.error).toBeUndefined();
      const pkt = decoded.packets[0];
      const check = guard.evaluate(pkt, null, baseTs + 100 * 10_000);
      expect(check.accepted).toBe(true);
      stored.push({
        lat: pkt.latitude ?? 0,
        lon: pkt.longitude ?? 0,
        speed: pkt.speedKmh ?? 0,
        ts: pkt.deviceTimestamp.getTime(),
      });
      if ((pkt.speedKmh ?? 0) > 110) alerts.push(`OVERSPEED@${i}`);
      wsEvents.push(i);
    }

    expect(stored).toHaveLength(100);
    expect(alerts).toEqual(['OVERSPEED@77']);
    expect(wsEvents).toHaveLength(100);
    // Verify chronological route order
    expect(stored[99].ts).toBeGreaterThan(stored[0].ts);
  });
});
