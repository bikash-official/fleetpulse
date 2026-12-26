import { describe, expect, it } from 'vitest';
import { evaluateDeviceStatus } from './device-status.engine.js';

describe('evaluateDeviceStatus', () => {
  const now = Date.UTC(2026, 11, 20, 12, 0, 0);

  it('distinguishes all core health states cleanly', () => {
    expect(evaluateDeviceStatus({ lastCommunicationAt: null, lastValidPositionAt: null, connecting: true }, now).state).toBe('CONNECTING');
    expect(evaluateDeviceStatus({ lastCommunicationAt: null, lastValidPositionAt: null }, now).state).toBe('NEVER_CONNECTED');
    expect(evaluateDeviceStatus({ lastCommunicationAt: null, lastValidPositionAt: new Date(now - 60_000) }, now).state).toBe('UNKNOWN');

    expect(
      evaluateDeviceStatus(
        { lastCommunicationAt: new Date(now - 30_000), lastValidPositionAt: new Date(now - 45_000) },
        now,
      ).state,
    ).toBe('ONLINE');

    expect(
      evaluateDeviceStatus(
        { lastCommunicationAt: new Date(now - 400_000), lastValidPositionAt: new Date(now - 400_000) },
        now,
      ).state,
    ).toBe('NO_RECENT_COMM');

    expect(
      evaluateDeviceStatus(
        { lastCommunicationAt: new Date(now - 1200_000), lastValidPositionAt: new Date(now - 1200_000) },
        now,
      ).state,
    ).toBe('OFFLINE');
  });

  it('flags STALE_POSITION and GPS_UNAVAILABLE when heartbeat is alive but GNSS is missing/old', () => {
    expect(
      evaluateDeviceStatus(
        {
          lastCommunicationAt: new Date(now - 10_000),
          lastValidPositionAt: new Date(now - 900_000),
          gpsValid: true,
        },
        now,
      ).state,
    ).toBe('STALE_POSITION');

    expect(
      evaluateDeviceStatus(
        {
          lastCommunicationAt: new Date(now - 10_000),
          lastValidPositionAt: new Date(now - 10_000),
          gpsValid: false,
        },
        now,
      ).state,
    ).toBe('GPS_UNAVAILABLE');
  });

  it('attaches LOW_BATTERY and POWER_DISCONNECTED warnings independently', () => {
    const res = evaluateDeviceStatus(
      {
        lastCommunicationAt: new Date(now - 15_000),
        lastValidPositionAt: new Date(now - 15_000),
        batteryVoltage: 3.1,
        externalPowerV: 0.2,
      },
      now,
    );
    expect(res.state).toBe('ONLINE');
    expect(res.warnings).toContain('LOW_BATTERY');
    expect(res.warnings).toContain('POWER_DISCONNECTED');
  });
});
