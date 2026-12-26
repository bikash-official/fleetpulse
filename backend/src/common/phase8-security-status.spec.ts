import { describe, expect, it } from 'vitest';
import { MockCarrierAdapter, TelstraIoTAdapter } from '../carrier-integration/carrier-integration.module.js';
import { evaluateCanonicalDeviceStatus } from '../device-status/canonical-device-status.js';
import {
  decryptSecret,
  encryptSecret,
  maskIccid,
  maskImsi,
  maskPhone,
  sanitizeCsvCell,
} from './secret-box.js';

describe('Phase 8 Security, Provenance, Canonical Status & Carrier Truthfulness', () => {
  it('encrypts/decrypts APN secrets via AES-256-GCM and masks identifiers cleanly', () => {
    const plain = 'carrier-apn-pass-9876!';
    const enc = encryptSecret(plain);
    expect(enc.startsWith('enc:v1:')).toBe(true);
    expect(enc).not.toContain(plain);
    expect(decryptSecret(enc)).toBe(plain);
    expect(encryptSecret(enc)).toBe(enc); // idempotent on already-encrypted strings

    expect(maskIccid('8961010000000010011')).toBe('896101••••0011');
    expect(maskImsi('505011234567890')).toBe('50501••••890');
    expect(maskPhone('+61499100100')).toBe('+614•••100');
  });

  it('neutralizes CSV spreadsheet formula injection (CWE-1236)', () => {
    expect(sanitizeCsvCell('=cmd|"/C calc"!A0')).toBe('"\'=cmd|""/C calc""!A0"');
    expect(sanitizeCsvCell('+61499100100')).toBe("'+61499100100");
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell('Telstra IoT')).toBe('Telstra IoT');
  });

  it('evaluates canonical 4-dimension status and respects SLEEPING_ASSET trackers', () => {
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);

    // Sleeping asset tracker that woke 4 hours ago must remain ONLINE (NOT false OFFLINE!)
    const asset = evaluateCanonicalDeviceStatus({
      lastHeartbeatAt: new Date(now - 4 * 3600_000),
      lastValidPositionAt: new Date(now - 4 * 3600_000),
      deviceProfile: 'SLEEPING_ASSET',
      batteryVoltage: 3.9,
      nowMs: now,
    });
    expect(asset.communication).toBe('ONLINE');
    expect(asset.gps).toBe('VALID_FIX');
    expect(asset.power).toBe('BATTERY');
    expect(asset.cellular).toBe('CONNECTED');

    // Continuous tracker missing 5 heartbeats with power loss & no GPS fix
    const veh = evaluateCanonicalDeviceStatus({
      lastHeartbeatAt: new Date(now - 900_000),
      lastValidPositionAt: new Date(now - 10_000),
      gpsFixReportedValid: false,
      externalPowerV: 0.1,
      batteryVoltage: 3.2,
      gsmSignal: 0,
      nowMs: now,
    });
    expect(veh.communication).toBe('OFFLINE');
    expect(veh.gps).toBe('NO_FIX');
    expect(veh.power).toBe('POWER_LOSS');
    expect(veh.lowBatteryWarning).toBe(true);
    expect(veh.cellular).toBe('NO_SERVICE');
  });

  it('ensures MOCK carrier adapters never claim live execution or invent byte counts', async () => {
    const s = await TelstraIoTAdapter.suspendSim('8961010000000010011');
    expect(s.executionMode).toBe('MOCK');
    expect(s.providerExecuted).toBe(false);
    expect(s.carrierReportedStatus).toBeNull();
    expect(s.data.providerActionCompleted).toBe(false);

    const u = await MockCarrierAdapter.getDataUsage('8988228066600000001');
    expect(u.executionMode).toBe('MOCK');
    expect(u.data.usedMb).toBeNull();
    expect(u.data.limitMb).toBeNull();
  });
});
