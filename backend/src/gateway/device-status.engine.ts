import { evaluateCanonicalDeviceStatus } from '../device-status/canonical-device-status.js';

export type DeviceHealthState =
  | 'ONLINE'
  | 'OFFLINE'
  | 'CONNECTING'
  | 'NEVER_CONNECTED'
  | 'NO_RECENT_COMM'
  | 'GPS_UNAVAILABLE'
  | 'STALE_POSITION'
  | 'LOW_BATTERY'
  | 'POWER_DISCONNECTED'
  | 'UNKNOWN';

export interface DeviceStatusInput {
  lastCommunicationAt: Date | null;
  lastValidPositionAt: Date | null;
  reportingIntervalSec?: number;
  heartbeatIntervalSec?: number;
  batteryVoltage?: number | null;
  externalPowerV?: number | null;
  lowBatteryThresholdV?: number;
  connecting?: boolean;
  gpsValid?: boolean;
}

export interface DeviceStatusResult {
  state: DeviceHealthState;
  commAgeSec: number | null;
  posAgeSec: number | null;
  warnings: DeviceHealthState[];
}

/**
 * Compatibility facade delegating to canonical 4-dimension evaluateCanonicalDeviceStatus
 * so GatewayModule and DeviceStatusService never compute conflicting device health states.
 */
export function evaluateDeviceStatus(
  input: DeviceStatusInput,
  nowMs: number = Date.now(),
): DeviceStatusResult {
  if (input.connecting) {
    return { state: 'CONNECTING', commAgeSec: null, posAgeSec: null, warnings: [] };
  }
  const canonical = evaluateCanonicalDeviceStatus({
    lastHeartbeatAt: input.lastCommunicationAt,
    lastValidPositionAt: input.lastValidPositionAt,
    expectedIntervalSec: input.heartbeatIntervalSec ?? 180,
    reportingIntervalSec: input.reportingIntervalSec ?? 60,
    gpsFixReportedValid: input.gpsValid,
    batteryVoltage: input.batteryVoltage,
    externalPowerV: input.externalPowerV,
    nowMs,
  });

  const warnings: DeviceHealthState[] = [];
  if (canonical.lowBatteryWarning) warnings.push('LOW_BATTERY');
  if (canonical.power === 'POWER_LOSS') warnings.push('POWER_DISCONNECTED');

  let state: DeviceHealthState = 'ONLINE';
  if (input.lastCommunicationAt === null && input.lastValidPositionAt === null) {
    state = 'NEVER_CONNECTED';
  } else if (input.lastCommunicationAt === null) {
    state = 'UNKNOWN';
  } else if (canonical.communication === 'OFFLINE') {
    state = 'OFFLINE';
  } else if (canonical.communication === 'STALE') {
    state = 'NO_RECENT_COMM';
  } else if (canonical.gps === 'NO_FIX') {
    state = 'GPS_UNAVAILABLE';
  } else if (canonical.gps === 'STALE_FIX' || canonical.gps === 'NEVER_RECEIVED') {
    state = 'STALE_POSITION';
  }

  return {
    state,
    commAgeSec: canonical.commAgeSec,
    posAgeSec: canonical.posAgeSec,
    warnings,
  };
}
