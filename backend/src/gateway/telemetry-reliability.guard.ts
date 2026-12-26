import type { NormalizedTelemetryPacket } from './protocol-adapter.types.js';

export type ReliabilityOutcome =
  | { accepted: true; isOutOfOrder: boolean; normalizedUtcIso: string }
  | { accepted: false; reason: 'INVALID_COORDS' | 'NULL_ISLAND' | 'INVALID_TIMESTAMP' | 'FUTURE_TIMESTAMP' | 'ANCIENT_TIMESTAMP' | 'DUPLICATE' | 'GPS_INVALID' };

const MIN_TIMESTAMP_MS = Date.UTC(2015, 0, 1);
const MAX_FUTURE_SKEW_MS = 5 * 60_000;

/**
 * Validates incoming normalized telemetry packets against coordinate bounds,
 * null-island, clock skew, duplicate keys (bounded LRU), and out-of-order timestamps.
 */
export class PacketReliabilityGuard {
  private readonly seen = new Map<string, number>();

  constructor(private readonly maxCacheSize = 10_000) {}

  evaluate(
    packet: NormalizedTelemetryPacket,
    lastLivePositionAt?: Date | null,
    nowMs: number = Date.now(),
  ): ReliabilityOutcome {
    if (packet.packetType !== 'POSITION' && packet.packetType !== 'ALARM') {
      return {
        accepted: true,
        isOutOfOrder: false,
        normalizedUtcIso: packet.deviceTimestamp.toISOString(),
      };
    }

    const lat = packet.latitude;
    const lon = packet.longitude;
    if (lat === undefined || lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lon)) {
      return { accepted: false, reason: 'INVALID_COORDS' };
    }
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return { accepted: false, reason: 'INVALID_COORDS' };
    }
    if (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001) {
      return { accepted: false, reason: 'NULL_ISLAND' };
    }
    if (packet.gpsValid === false) {
      return { accepted: false, reason: 'GPS_INVALID' };
    }

    const tsMs = packet.deviceTimestamp.getTime();
    if (Number.isNaN(tsMs)) {
      return { accepted: false, reason: 'INVALID_TIMESTAMP' };
    }
    if (tsMs < MIN_TIMESTAMP_MS) {
      return { accepted: false, reason: 'ANCIENT_TIMESTAMP' };
    }
    if (tsMs > nowMs + MAX_FUTURE_SKEW_MS) {
      return { accepted: false, reason: 'FUTURE_TIMESTAMP' };
    }

    const dedupeKey = `${packet.deviceImei}:${tsMs}:${lat.toFixed(5)}:${lon.toFixed(5)}`;
    if (this.seen.has(dedupeKey)) {
      return { accepted: false, reason: 'DUPLICATE' };
    }
    this.seen.set(dedupeKey, nowMs);
    if (this.seen.size > this.maxCacheSize) {
      const oldestKey = this.seen.keys().next().value;
      if (oldestKey !== undefined) this.seen.delete(oldestKey);
    }

    const isOutOfOrder =
      lastLivePositionAt != null && tsMs < lastLivePositionAt.getTime();

    return {
      accepted: true,
      isOutOfOrder,
      normalizedUtcIso: new Date(tsMs).toISOString(),
    };
  }
}
