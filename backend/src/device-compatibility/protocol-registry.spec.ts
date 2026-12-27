import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DeviceOnboardingService } from '../device-onboarding/device-onboarding.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ServerAddressService } from '../vehicles/server-address.service.js';
import { DeviceCompatibilityService } from './device-compatibility.module.js';

describe('Phase 4 Dynamic Protocol Registry', () => {
  it('lists protocol families and resolves aliases (concox->gt06, queclink->gl200, huabao->jt808)', async () => {
    const mockFindMany = vi.fn().mockResolvedValue([
      { id: 'pf-1', code: 'jt808', engine: 'NATIVE', defaultPort: 5015, endpoints: [], _count: { models: 2 } },
    ]);
    const mockFindFirst = vi.fn().mockResolvedValue({
      id: 'pf-gt06',
      code: 'gt06',
      aliases: ['concox'],
      engine: 'NATIVE',
      defaultPort: 5023,
      endpoints: [{ environment: 'PROD', host: 'gps.fleetpulse.com.au', port: 5023, transport: 'TCP' }],
      models: [],
    });
    const svc = new DeviceCompatibilityService({
      protocolFamily: { findMany: mockFindMany, findFirst: mockFindFirst },
    } as unknown as PrismaService);

    const list = await svc.listProtocols({ engine: 'NATIVE', env: 'PROD' });
    expect(list).toHaveLength(1);
    const resolved = await svc.getProtocol('concox');
    expect(resolved.code).toBe('gt06');
    expect(mockFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ code: 'gt06' }, { code: 'concox' }, { aliases: { has: 'concox' } }] },
      }),
    );

    const missingSvc = new DeviceCompatibilityService({
      protocolFamily: { findFirst: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService);
    await expect(missingSvc.getProtocol('unknown-proto')).rejects.toThrow(NotFoundException);
  });

  it('filters device models dynamically by canonical protocol, auBand28, and lifecycleStatus', async () => {
    const findMany = vi.fn().mockResolvedValue([
      { id: 'm1', brand: 'Naturelink', model: 'NL02', protocol: 'jt808', auBand28: true, lifecycleStatus: 'UNVERIFIED_ON_BENCH' },
    ]);
    const svc = new DeviceCompatibilityService({
      gpsDeviceModel: { findMany },
    } as unknown as PrismaService);

    const rows = await svc.listDeviceModels({
      protocol: 'huabao',
      auBand28: 'true',
      lifecycleStatus: 'UNVERIFIED_ON_BENCH',
    });
    expect(rows).toHaveLength(1);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          protocol: 'jt808',
          auBand28: true,
          lifecycleStatus: 'UNVERIFIED_ON_BENCH',
        }),
      }),
    );
  });

  it('resolves ServerAddressService endpoints dynamically from IngestionEndpoint rows', async () => {
    const prevHost = process.env.PUBLIC_TELEMETRY_HOST;
    process.env.PUBLIC_TELEMETRY_HOST = 'telemetry.example.au';
    try {
      const svc = new ServerAddressService({
        protocolFamily: {
          findFirst: vi.fn().mockResolvedValue({
            code: 'calamp',
            engine: 'TRACCAR_BRIDGE',
            defaultTransport: 'UDP',
            defaultPort: 5082,
            endpoints: [
              { environment: 'PROD', host: 'gps.fleetpulse.com.au', port: 5082, transport: 'UDP', notes: 'UDP-only LM Direct' },
            ],
          }),
        },
      } as unknown as PrismaService);

      const ep = await svc.resolveEndpoint('calamp');
      expect(ep.host).toBe('telemetry.example.au');
      expect(ep.tcpPort).toBe(5082);
      expect(ep.transport).toBe('UDP');
      expect(ep.displayUrl).toBe('telemetry.example.au : 5082 (UDP)');
      expect(ep.engine).toBe('TRACCAR_BRIDGE');
    } finally {
      if (prevHost === undefined) delete process.env.PUBLIC_TELEMETRY_HOST;
      else process.env.PUBLIC_TELEMETRY_HOST = prevHost;
    }
  });

  it('generates Naturelink NL02 install card PDF dynamically from ProtocolFamily + wiringDiagram without leaking APN password', async () => {
    const prisma = {
      gpsDevice: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'dev-nl02',
          imei: '864210060009999',
          serialNumber: 'NL02-SN-01',
          model: 'NL02',
          protocol: 'jt808',
          deviceModel: {
            brand: 'Naturelink',
            model: 'NL02',
            protocol: 'jt808',
            defaultPort: 5015,
            lifecycleStatus: 'UNVERIFIED_ON_BENCH',
            verificationNote: 'PENDING_PROTOCOL_CONFIRMATION',
            smsTemplates: ['Point device to <HOST>:<PORT>'],
            wiringDiagram: [
              { wire: 'DOUT1', color: 'Yellow', connectTo: 'Relay coil (12V/24V)', note: 'Safe fuel cut-off' },
              { wire: 'RS232-RX', color: 'White', connectTo: 'RFID reader TX', note: 'Default RFID' },
              { wire: 'AIN1 / DIN4', color: 'Blue', connectTo: 'Analog fuel sensor (0–30V)', note: 'Fuel level' },
            ],
            protocolFamily: {
              code: 'jt808',
              engine: 'NATIVE',
              defaultTransport: 'TCP',
              defaultPort: 5015,
              endpoints: [
                { environment: 'PROD', host: 'gps.fleetpulse.com.au', port: 5015, transport: 'TCP' },
              ],
            },
          },
          vehicle: { registrationNumber: 'NSW-NL2', name: 'Pilot Truck', branchName: 'Sydney' },
          simCards: [{ iccid: '8961010000000001234', carrier: 'Telstra IoT', apn: 'telstra.m2m', apnUser: 'u1', apnPassword: 'SUPER_SECRET_PASSWORD' }],
        }),
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const svc = new DeviceOnboardingService(prisma as unknown as PrismaService);
    const pdf = await svc.generateConfigCardPdf('tenant_a', 'dev-nl02');
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.toString('latin1')).not.toContain('SUPER_SECRET_PASSWORD');
  });
});
