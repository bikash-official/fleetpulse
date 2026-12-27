import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryEngineService } from './telemetry-engine.service.js';

function makePrisma(overrides: { speed?: number; online?: boolean; found?: boolean } = {}) {
  const found = overrides.found !== false;
  return {
    vehicle: {
      findFirst: vi.fn(() =>
        Promise.resolve(
          found
            ? {
                id: 'veh-1',
                tenantId: 'tenant-a',
                registrationNumber: 'NSW-100',
                lastSpeedKmh: overrides.speed ?? 0,
                gpsDevice: {
                  id: 'dev-1',
                  imei: '352093080001234',
                  isOnline: overrides.online ?? false,
                  traccarDeviceId: null,
                },
              }
            : null,
        ),
      ),
    },
    user: {
      findFirst: vi.fn(() => Promise.resolve(null)),
    },
    commandLog: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve(data)),
    },
    auditLog: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve(data)),
    },
  } as unknown as PrismaService;
}

describe('Tracking Security & OTP Controls', () => {
  it('blocks engineStop on moving vehicles without explicit override', async () => {
    const svc = new TelemetryEngineService(makePrisma({ speed: 65 }));
    await expect(
      svc.sendCommand('tenant-a', 'veh-1', 'engineStop', 'test', 'op@fleetpulse.local'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('issues single-use OTP challenge, verifies it, and rejects replay', async () => {
    const svc = new TelemetryEngineService(makePrisma({ speed: 0, online: false }));
    const otp = await svc.issueCommandOtp('tenant-a', 'veh-1', 'engineStop', {
      userId: 'synth-1',
      email: 'op@fleetpulse.local',
    });
    expect(otp.challengeId).toMatch(/^otp_/);
    expect(otp.devPreviewCode).toMatch(/^\d{6}$/);

    // Wrong OTP fails
    await expect(
      svc.sendCommand('tenant-a', 'veh-1', 'engineStop', 'bad', 'op@fleetpulse.local', {
        challengeId: otp.challengeId,
        otpCode: '000000' === otp.devPreviewCode ? '111111' : '000000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Valid OTP succeeds honestly as ACCEPTED_LOCAL_QUEUE with executedConfirmed=false
    const res = await svc.sendCommand('tenant-a', 'veh-1', 'engineStop', 'parked depot', 'op@fleetpulse.local', {
      challengeId: otp.challengeId,
      otpCode: otp.devPreviewCode,
    });
    expect(res.otpVerified).toBe(true);
    expect(res.lifecycleStage).toBe('ACCEPTED_LOCAL_QUEUE');
    expect(res.executedConfirmed).toBe(false);
    expect(res.imei).toBe('••••1234');

    // Replay fails
    await expect(
      svc.sendCommand('tenant-a', 'veh-1', 'engineStop', 'replay', 'op@fleetpulse.local', {
        challengeId: otp.challengeId,
        otpCode: otp.devPreviewCode,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('denies cross-tenant OTP and command requests', async () => {
    const svc = new TelemetryEngineService(makePrisma({ found: false }));
    await expect(svc.issueCommandOtp('tenant-b', 'veh-1', 'engineStop')).rejects.toBeInstanceOf(NotFoundException);
    await expect(svc.sendCommand('tenant-b', 'veh-1', 'engineStop')).rejects.toBeInstanceOf(NotFoundException);
  });
});
