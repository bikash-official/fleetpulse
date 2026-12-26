import type { NormalizedTelemetryPacket } from './protocol-adapter.types.js';

const KNOTS_TO_KMH = 1.852;

function safeText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/**
 * Normalizes HTTP/query payloads (OsmAnd / smartphone / modern HTTP trackers)
 * into FleetPulse's canonical internal telemetry format.
 */
export function parseOsmAndPayload(input: Record<string, unknown>): NormalizedTelemetryPacket | { error: string } {
  const id = safeText(input.id ?? input.deviceId ?? input.imei);
  if (!id) return { error: 'Missing device identifier (id / imei).' };

  const lat = Number(input.lat ?? input.latitude);
  const lon = Number(input.lon ?? input.lng ?? input.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { error: 'Missing or non-numeric latitude/longitude.' };
  }

  let speedKmh = 0;
  if (input.speedKmh !== undefined) {
    speedKmh = Number(input.speedKmh);
  } else if (input.speed !== undefined) {
    // Classic OsmAnd HTTP sends speed in knots
    speedKmh = Number(input.speed) * KNOTS_TO_KMH;
  }

  let ts = new Date();
  if (input.timestamp !== undefined) {
    const rawText = safeText(input.timestamp);
    if (rawText && /^\d+$/.test(rawText)) {
      const num = Number(rawText);
      ts = new Date(num > 1e12 ? num : num * 1000);
    } else if (rawText) {
      ts = new Date(rawText);
    }
  }

  const ignitionRaw = input.ignition;
  const ignition =
    ignitionRaw === true || ignitionRaw === 'true' || ignitionRaw === 1 || ignitionRaw === '1'
      ? true
      : ignitionRaw === false || ignitionRaw === 'false' || ignitionRaw === 0 || ignitionRaw === '0'
        ? false
        : undefined;

  const alarmText = safeText(input.alarm);

  return {
    protocol: 'osmand',
    protocolVersion: 'HTTP_V1',
    deviceImei: id,
    packetType: alarmText ? 'ALARM' : 'POSITION',
    deviceTimestamp: ts,
    serverReceivedAt: new Date(),
    latitude: lat,
    longitude: lon,
    altitudeM: input.altitude !== undefined ? Number(input.altitude) : undefined,
    speedKmh: Number.isFinite(speedKmh) ? Number(speedKmh.toFixed(2)) : 0,
    heading: input.bearing !== undefined ? Number(input.bearing) : input.heading !== undefined ? Number(input.heading) : undefined,
    satellites: input.sat !== undefined ? Number(input.sat) : undefined,
    accuracyM: input.hdop !== undefined ? Number(input.hdop) : input.accuracy !== undefined ? Number(input.accuracy) : undefined,
    batteryVoltage: input.batt !== undefined ? Number(input.batt) : undefined,
    externalPowerV: input.extBatt !== undefined ? Number(input.extBatt) : undefined,
    gsmSignal: input.gsm !== undefined ? Number(input.gsm) : undefined,
    ignition,
    motion: speedKmh > 3,
    gpsValid: input.valid !== false && input.valid !== 'false' && !(lat === 0 && lon === 0),
    alarm: alarmText || undefined,
    attributes: { source: 'osmand-http' },
    packetId: `${id}:${ts.getTime()}`,
  };
}
