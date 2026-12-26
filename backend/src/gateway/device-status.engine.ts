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
 * Separates lastCommunicationAt (any valid frame / heartbeat) from
 * lastValidPositionAt (valid GNSS fix) so stale DB coordinates can never
 * masquerade as an online tracker.
 */
export function evaluateDeviceStatus(
  input: DeviceStatusInput,
  nowMs: number = Date.now(),
): DeviceStatusResult {
  if (input.connecting) {
    return { state: 'CONNECTING', commAgeSec: null, posAgeSec: null, warnings: [] };
  }

  const commMs = input.lastCommunicationAt?.getTime() ?? null;
  const posMs = input.lastValidPositionAt?.getTime() ?? null;
  const commAgeSec = commMs !== null ? Math.max(0, Math.round((nowMs - commMs) / 1000)) : null;
  const posAgeSec = posMs !== null ? Math.max(0, Math.round((nowMs - posMs) / 1000)) : null;

  if (commAgeSec === null && posAgeSec === null) {
    return { state: 'NEVER_CONNECTED', commAgeSec: null, posAgeSec: null, warnings: [] };
  }

  const hbSec = Math.max(30, input.heartbeatIntervalSec ?? 180);
  const repSec = Math.max(10, input.reportingIntervalSec ?? 60);
  const onlineWindowSec = Math.max(hbSec * 2, 180);
  const stalePosWindowSec = Math.max(repSec * 3, 300);

  const warnings: DeviceHealthState[] = [];
  if (
    input.batteryVoltage != null &&
    input.batteryVoltage > 0 &&
    input.batteryVoltage < (input.lowBatteryThresholdV ?? 3.5)
  ) {
    warnings.push('LOW_BATTERY');
  }
  if (input.externalPowerV != null && input.externalPowerV < 1.0) {
    warnings.push('POWER_DISCONNECTED');
  }

  if (commAgeSec === null) {
    return { state: 'UNKNOWN', commAgeSec, posAgeSec, warnings };
  }

  if (commAgeSec > onlineWindowSec * 2) {
    return { state: 'OFFLINE', commAgeSec, posAgeSec, warnings };
  }
  if (commAgeSec > onlineWindowSec) {
    return { state: 'NO_RECENT_COMM', commAgeSec, posAgeSec, warnings };
  }

  // Device is communicating recently — inspect GNSS health independently
  if (input.gpsValid === false) {
    return { state: 'GPS_UNAVAILABLE', commAgeSec, posAgeSec, warnings };
  }
  if (posAgeSec === null || posAgeSec > stalePosWindowSec) {
    return { state: 'STALE_POSITION', commAgeSec, posAgeSec, warnings };
  }

  return { state: 'ONLINE', commAgeSec, posAgeSec, warnings };
}
