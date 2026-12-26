import { describe, expect, it } from 'vitest';
import { parseOsmAndPayload } from './osmand-http.adapter.js';
import type { NormalizedTelemetryPacket } from './protocol-adapter.types.js';
import { PacketReliabilityGuard } from './telemetry-reliability.guard.js';

function makePos(overrides: Partial<NormalizedTelemetryPacket> = {}): NormalizedTelemetryPacket {
  return {
    protocol: 'test',
    deviceImei: '864210060000001',
    packetType: 'POSITION',
    deviceTimestamp: new Date(Date.UTC(2026, 11, 20, 12, 0, 0)),
    serverReceivedAt: new Date(Date.UTC(2026, 11, 20, 12, 0, 2)),
    latitude: -33.8688,
    longitude: 151.2093,
    speedKmh: 50,
    gpsValid: true,
    attributes: {},
    ...overrides,
  };
}

describe('PacketReliabilityGuard & parseOsmAndPayload', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 5);

  it('accepts valid packet and detects duplicate replay', () => {
    const guard = new PacketReliabilityGuard();
    const first = guard.evaluate(makePos(), null, now);
    expect(first).toEqual({
      accepted: true,
      isOutOfOrder: false,
      normalizedUtcIso: '2026-12-20T12:00:00.000Z',
    });
    const dup = guard.evaluate(makePos(), null, now);
    expect(dup).toEqual({ accepted: false, reason: 'DUPLICATE' });
  });

  it('rejects out-of-range coordinates, null-island, and gpsValid=false', () => {
    const guard = new PacketReliabilityGuard();
    expect(guard.evaluate(makePos({ latitude: 95 }), null, now)).toEqual({
      accepted: false,
      reason: 'INVALID_COORDS',
    });
    expect(guard.evaluate(makePos({ latitude: 0, longitude: 0 }), null, now)).toEqual({
      accepted: false,
      reason: 'NULL_ISLAND',
    });
    expect(guard.evaluate(makePos({ gpsValid: false }), null, now)).toEqual({
      accepted: false,
      reason: 'GPS_INVALID',
    });
  });

  it('rejects ancient and far-future timestamps', () => {
    const guard = new PacketReliabilityGuard();
    expect(
      guard.evaluate(makePos({ deviceTimestamp: new Date(Date.UTC(2010, 0, 1)) }), null, now),
    ).toEqual({ accepted: false, reason: 'ANCIENT_TIMESTAMP' });
    expect(
      guard.evaluate(makePos({ deviceTimestamp: new Date(now + 15 * 60_000) }), null, now),
    ).toEqual({ accepted: false, reason: 'FUTURE_TIMESTAMP' });
  });

  it('flags out-of-order historical packet as accepted=true, isOutOfOrder=true', () => {
    const guard = new PacketReliabilityGuard();
    const liveAt = new Date(Date.UTC(2026, 11, 20, 12, 0, 0));
    const older = makePos({ deviceTimestamp: new Date(Date.UTC(2026, 11, 20, 11, 50, 0)) });
    const res = guard.evaluate(older, liveAt, now);
    expect(res.accepted).toBe(true);
    if (res.accepted) expect(res.isOutOfOrder).toBe(true);
  });

  it('converts OsmAnd speed from knots to km/h and validates identifiers', () => {
    const bad = parseOsmAndPayload({ lat: -33.86, lon: 151.2 });
    expect('error' in bad).toBe(true);

    const parsed = parseOsmAndPayload({
      id: '864210060000001',
      lat: '-33.8688',
      lon: '151.2093',
      speed: '20',
      ignition: '1',
      timestamp: '1797768000',
    });
    expect('error' in parsed).toBe(false);
    if (!('error' in parsed)) {
      expect(parsed.speedKmh).toBeCloseTo(37.04, 2);
      expect(parsed.ignition).toBe(true);
      expect(parsed.gpsValid).toBe(true);
    }
  });
});
