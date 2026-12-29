export type CommunicationStatus = 'ONLINE' | 'STALE' | 'OFFLINE' | 'NEVER_CONNECTED';
export type GpsFixStatus = 'VALID_FIX' | 'NO_FIX' | 'STALE_FIX' | 'NEVER_RECEIVED';
export type PowerStatus = 'EXTERNAL_POWER' | 'BATTERY' | 'POWER_LOSS' | 'UNKNOWN';
export type CellularStatus = 'CONNECTED' | 'NO_SERVICE' | 'SIM_ERROR' | 'UNKNOWN';
export type DeviceProfile = 'CONTINUOUS' | 'SLEEPING_ASSET' | 'BUFFERED';

/** Canonical 11-state device monitoring lifecycle. */
export type ConnectionLifecycleState =
  | 'NOT_CONFIGURED'
  | 'AWAITING_CONNECTION'
  | 'CONNECTED'
  | 'REGISTERED'
  | 'AUTHENTICATED'
  | 'GPS_FIX_RECEIVED'
  | 'ONLINE'
  | 'STALE'
  | 'OFFLINE'
  | 'AUTH_FAILED'
  | 'PROTOCOL_ERROR';

export interface CanonicalStatusInput {
  lastHeartbeatAt: Date | null;
  lastValidPositionAt: Date | null;
  /** Per-device/model expectation for heartbeat or wake-up interval (seconds). */
  expectedIntervalSec?: number;
  reportingIntervalSec?: number;
  /** Optional explicit per-model offline threshold override (seconds). */
  offlineThresholdSec?: number | null;
  gpsStaleThresholdSec?: number;
  deviceProfile?: DeviceProfile;
  /** Evidence explicitly reported by the device (never guessed). */
  gpsFixReportedValid?: boolean;
  externalPowerV?: number | null;
  batteryVoltage?: number | null;
  batteryPct?: number | null;
  gsmSignal?: number | null;
  simErrorReported?: boolean;
  nowMs?: number;
}

export interface CanonicalDeviceStatus {
  communication: CommunicationStatus;
  gps: GpsFixStatus;
  power: PowerStatus;
  cellular: CellularStatus;
  deviceProfile: DeviceProfile;
  expectedIntervalSec: number;
  offlineThresholdSec: number;
  commAgeSec: number | null;
  posAgeSec: number | null;
  missedHeartbeats: number;
  lowBatteryWarning: boolean;
}

export function resolveConnectionLifecycleState(input: {
  hasModelAndProtocol: boolean;
  tcpConnected: boolean;
  registeredAt?: Date | null;
  authenticatedAt?: Date | null;
  lastPacketAt?: Date | null;
  lastGpsFixAt?: Date | null;
  lastError?: string | null;
  communication: CommunicationStatus;
  gps: GpsFixStatus;
}): ConnectionLifecycleState {
  if (!input.hasModelAndProtocol) return 'NOT_CONFIGURED';
  if (input.lastError === 'AUTH_FAILED' || input.lastError === 'AMBIGUOUS_IMEI_OWNERSHIP') {
    return 'AUTH_FAILED';
  }
  if (input.lastError?.startsWith('PROTOCOL_ERROR')) {
    return 'PROTOCOL_ERROR';
  }
  if (input.communication === 'OFFLINE') return 'OFFLINE';
  if (input.communication === 'STALE') return 'STALE';
  if (input.tcpConnected) {
    if (input.gps === 'VALID_FIX' && input.lastGpsFixAt) return 'ONLINE';
    if (input.lastGpsFixAt) return 'GPS_FIX_RECEIVED';
    if (input.authenticatedAt) return 'AUTHENTICATED';
    if (input.registeredAt) return 'REGISTERED';
    return 'CONNECTED';
  }
  if (input.communication === 'ONLINE') return 'ONLINE';
  if (input.lastGpsFixAt) return 'GPS_FIX_RECEIVED';
  if (input.authenticatedAt) return 'AUTHENTICATED';
  if (input.registeredAt) return 'REGISTERED';
  if (input.lastPacketAt) return 'OFFLINE';
  return 'AWAITING_CONNECTION';
}

/**
 * Single canonical 4-dimension device status evaluator shared across GatewayModule
 * and DeviceStatusService. Never infers fake states without device evidence and
 * supports sleeping battery-powered asset trackers and per-model thresholds.
 */
export function evaluateCanonicalDeviceStatus(input: CanonicalStatusInput): CanonicalDeviceStatus {
  const nowMs = input.nowMs ?? Date.now();
  const profile: DeviceProfile = input.deviceProfile ?? 'CONTINUOUS';

  const defaultInterval = profile === 'SLEEPING_ASSET' ? 43_200 : profile === 'BUFFERED' ? 1_800 : 180;
  const expectedIntervalSec = Math.max(30, input.expectedIntervalSec ?? defaultInterval);
  const reportingSec = Math.max(10, input.reportingIntervalSec ?? (profile === 'SLEEPING_ASSET' ? 43_200 : 60));
  const gpsStaleSec = Math.max(reportingSec * 3, input.gpsStaleThresholdSec ?? (profile === 'SLEEPING_ASSET' ? 86_400 : 300));
  const offlineThresholdSec =
    input.offlineThresholdSec && input.offlineThresholdSec >= expectedIntervalSec
      ? input.offlineThresholdSec
      : profile === 'CONTINUOUS'
        ? Math.min(3600, expectedIntervalSec * 3)
        : expectedIntervalSec * 3;

  const commMs = input.lastHeartbeatAt?.getTime() ?? null;
  const posMs = input.lastValidPositionAt?.getTime() ?? null;
  const commAgeSec = commMs !== null ? Math.max(0, Math.round((nowMs - commMs) / 1000)) : null;
  const posAgeSec = posMs !== null ? Math.max(0, Math.round((nowMs - posMs) / 1000)) : null;

  // 1. Communication dimension
  let communication: CommunicationStatus = 'NEVER_CONNECTED';
  let missedHeartbeats = 0;
  if (commAgeSec !== null) {
    missedHeartbeats = Math.floor(commAgeSec / expectedIntervalSec);
    if (commAgeSec <= expectedIntervalSec) {
      communication = 'ONLINE';
      missedHeartbeats = 0;
    } else if (commAgeSec <= offlineThresholdSec) {
      communication = 'STALE';
    } else {
      communication = 'OFFLINE';
    }
  }

  // 2. GPS dimension (independent of cellular communication)
  let gps: GpsFixStatus = 'NEVER_RECEIVED';
  if (input.gpsFixReportedValid === false) {
    gps = 'NO_FIX';
  } else if (posAgeSec !== null) {
    gps = posAgeSec <= gpsStaleSec ? 'VALID_FIX' : 'STALE_FIX';
  }

  // 3. Power dimension (evidence-only)
  let power: PowerStatus = 'UNKNOWN';
  if (input.externalPowerV !== undefined && input.externalPowerV !== null) {
    if (input.externalPowerV < 1.0) power = 'POWER_LOSS';
    else if (input.externalPowerV >= 9.0) power = 'EXTERNAL_POWER';
    else power = 'BATTERY';
  } else if (
    (input.batteryVoltage !== undefined && input.batteryVoltage !== null && input.batteryVoltage > 0) ||
    (input.batteryPct !== undefined && input.batteryPct !== null)
  ) {
    power = 'BATTERY';
  }

  const lowBatteryWarning =
    (input.batteryVoltage != null && input.batteryVoltage > 0 && input.batteryVoltage < 3.5) ||
    (input.batteryPct != null && input.batteryPct >= 0 && input.batteryPct < 20);

  // 4. Cellular dimension (evidence-only)
  let cellular: CellularStatus = 'UNKNOWN';
  if (input.simErrorReported) {
    cellular = 'SIM_ERROR';
  } else if (input.gsmSignal !== undefined && input.gsmSignal !== null) {
    cellular = input.gsmSignal > 0 ? 'CONNECTED' : 'NO_SERVICE';
  } else if (communication === 'ONLINE') {
    cellular = 'CONNECTED';
  }

  return {
    communication,
    gps,
    power,
    cellular,
    deviceProfile: profile,
    expectedIntervalSec,
    offlineThresholdSec,
    commAgeSec,
    posAgeSec,
    missedHeartbeats,
    lowBatteryWarning,
  };
}
