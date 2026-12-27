import type { NormalizedTelemetryPacket } from './protocol-adapter.types.js';

export type TelemetryProvenance = 'MEASURED' | 'DERIVED' | 'UNAVAILABLE';

export interface TelemetryField<T> {
  value: T | null;
  provenance: TelemetryProvenance;
  source?: string;
}

/**
 * Canonical Phase 14.2 normalized internal telemetry contract.
 * Every field carries explicit provenance and availability — unavailable
 * measurements MUST be null with provenance 'UNAVAILABLE' (never fabricated).
 */
export interface CanonicalTelemetryEnvelope {
  deviceImei: string;
  protocol: string;
  packetType: NormalizedTelemetryPacket['packetType'];
  gpsTimestamp: TelemetryField<string>;
  serverReceivedAt: TelemetryField<string>;
  latitude: TelemetryField<number>;
  longitude: TelemetryField<number>;
  speedKmh: TelemetryField<number>;
  course: TelemetryField<number>;
  altitudeM: TelemetryField<number>;
  ignition: TelemetryField<boolean>;
  movement: TelemetryField<boolean>;
  odometerKm: TelemetryField<number>;
  batteryVoltage: TelemetryField<number>;
  externalVoltage: TelemetryField<number>;
  gsmSignal: TelemetryField<number>;
  fuelLevel: TelemetryField<number>;
  rpm: TelemetryField<number>;
  temperatureC: TelemetryField<number>;
  digitalInputs: TelemetryField<Record<string, boolean>>;
  digitalOutputs: TelemetryField<Record<string, boolean>>;
  driverId: TelemetryField<string>;
  canData: TelemetryField<Record<string, unknown>>;
  evBattery: TelemetryField<{ socPct: number | null; sohPct: number | null; packVoltageV: number | null }>;
  tyrePressurePsi: TelemetryField<number>;
  tyreTemperatureC: TelemetryField<number>;
}

function measured<T>(value: T | null | undefined, source?: string): TelemetryField<T> {
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
    return { value: null, provenance: 'UNAVAILABLE' };
  }
  return source ? { value, provenance: 'MEASURED', source } : { value, provenance: 'MEASURED' };
}

function derived<T>(value: T | null | undefined, source: string): TelemetryField<T> {
  if (value === null || value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
    return { value: null, provenance: 'UNAVAILABLE' };
  }
  return { value, provenance: 'DERIVED', source };
}

function unavailable<T>(): TelemetryField<T> {
  return { value: null, provenance: 'UNAVAILABLE' };
}

function readNum(attrs: Record<string, unknown>, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = attrs[k];
    if (v === null || v === undefined || v === '') continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function readStr(attrs: Record<string, unknown>, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = attrs[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

export function normalizeFromPacket(pkt: NormalizedTelemetryPacket): CanonicalTelemetryEnvelope {
  const attrs = (pkt.attributes ?? {}) as Record<string, unknown>;
  const hasFix = pkt.gpsValid !== false && pkt.latitude !== undefined && pkt.longitude !== undefined;
  const speed = pkt.speedKmh ?? null;
  const validCourse =
    pkt.heading !== undefined && Number.isFinite(pkt.heading) && pkt.heading >= 0 && pkt.heading <= 360
      ? pkt.heading === 360
        ? 0
        : pkt.heading
      : null;

  const socPct = readNum(attrs, 'socPct', 'evSoc', 'batterySoc');
  const sohPct = readNum(attrs, 'sohPct', 'evSoh');
  const packVoltageV = readNum(attrs, 'packVoltage', 'evVoltage');
  const hasEv = socPct !== null || sohPct !== null || packVoltageV !== null;

  return {
    deviceImei: pkt.deviceImei,
    protocol: pkt.protocol,
    packetType: pkt.packetType,
    gpsTimestamp: measured(pkt.deviceTimestamp?.toISOString() ?? null, pkt.protocol),
    serverReceivedAt: measured(pkt.serverReceivedAt?.toISOString() ?? null, 'fleetpulse-gateway'),
    latitude: hasFix ? measured(pkt.latitude ?? null, pkt.protocol) : unavailable(),
    longitude: hasFix ? measured(pkt.longitude ?? null, pkt.protocol) : unavailable(),
    speedKmh: measured(speed, pkt.protocol),
    course: validCourse !== null ? measured(validCourse, pkt.protocol) : unavailable(),
    altitudeM: measured(pkt.altitudeM ?? null, pkt.protocol),
    ignition: measured(pkt.ignition ?? null, pkt.protocol),
    movement: speed !== null ? derived(speed > 1, 'speedKmh > 1') : unavailable(),
    odometerKm: measured(readNum(attrs, 'odometerKm', 'totalDistanceKm'), pkt.protocol),
    batteryVoltage: measured(pkt.batteryVoltage ?? null, pkt.protocol),
    externalVoltage: measured(pkt.externalPowerV ?? null, pkt.protocol),
    gsmSignal: measured(pkt.gsmSignal ?? null, pkt.protocol),
    fuelLevel: measured(readNum(attrs, 'fuelLevel', 'fuelLiters', 'fuelPct'), pkt.protocol),
    rpm: measured(readNum(attrs, 'rpm', 'engineRpm'), pkt.protocol),
    temperatureC: measured(readNum(attrs, 'temperatureC', 'tempC', 'bleTemp1'), pkt.protocol),
    digitalInputs: attrs.digitalInputs && typeof attrs.digitalInputs === 'object'
      ? measured(attrs.digitalInputs as Record<string, boolean>, pkt.protocol)
      : unavailable(),
    digitalOutputs: attrs.digitalOutputs && typeof attrs.digitalOutputs === 'object'
      ? measured(attrs.digitalOutputs as Record<string, boolean>, pkt.protocol)
      : unavailable(),
    driverId: measured(readStr(attrs, 'driverId', 'rfid', 'ibutton'), pkt.protocol),
    canData: attrs.canData && typeof attrs.canData === 'object'
      ? measured(attrs.canData as Record<string, unknown>, pkt.protocol)
      : unavailable(),
    evBattery: hasEv
      ? measured({ socPct, sohPct, packVoltageV }, pkt.protocol)
      : unavailable(),
    tyrePressurePsi: measured(readNum(attrs, 'tyrePressurePsi', 'tpmsPsi'), pkt.protocol),
    tyreTemperatureC: measured(readNum(attrs, 'tyreTemperatureC', 'tpmsTempC'), pkt.protocol),
  };
}

/**
 * Naturelink NL01 / NL02 integration stub — strictly UNINTEGRATED.
 * Do NOT implement frame decoding until official Communication Protocol PDF
 * or verified raw TCP hex captures from physical hardware are received.
 */
export const NATURELINK_INTEGRATION_CONTRACT = {
  manufacturer: 'Naturelink',
  models: ['NL01', 'NL02'] as const,
  status: 'UNINTEGRATED' as const,
  transport: 'TCP' as const,
  documentedExamplePort: 3899,
  requiredEvidence: [
    'Official Naturelink Communication Protocol PDF (from info@naturelinktech.com)',
    'Verified packet framing, header/footer bytes, escaping, and CRC/checksum algorithm',
    'Login, heartbeat, location, alarm, and command ACK hex frame captures from a physical NL01 or NL02',
    'Exact hardware/firmware SKU & Australian RCM/Band 28 cellular compatibility confirmation',
  ],
  fixtureValidationChecklist: [
    'Login frame extracts valid IMEI and builds exact protocol ACK',
    'Heartbeat frame refreshes lastCommunicationAt without creating fake GPS fix',
    'Position frame validates lat/lon/timestamp/checksum and drops malformed frames',
    'Partial TCP chunk reassembly & concatenated frames handled cleanly',
    'Unknown/corrupted checksum rejected and counted in malformedFrames metric',
  ],
} as const;
