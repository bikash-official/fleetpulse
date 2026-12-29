import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ServerAddressService } from './server-address.service.js';
import { VehiclesController } from './vehicles.module.js';
import { resolveEffectiveViewMode } from './view-mode.service.js';
import { computeCalibratedValue } from './workspace-sub.controllers.js';

describe('Vehicle Workspace Backend Suite', () => {
  it('computes protocol-specific server endpoints without hardcoding secrets', () => {
    const svc = new ServerAddressService();
    const tel = svc.computeEndpoint('teltonika');
    expect(tel.tcpPort).toBe(5027);
    expect(tel.displayUrl).toContain(': 5027 (TCP)');

    const cnx = svc.computeEndpoint('concox');
    expect(cnx.protocol).toBe('gt06');
    expect(cnx.tcpPort).toBe(5023);
    expect(cnx.nativeDevPort).toBe(6023);

    const que = svc.computeEndpoint('queclink');
    expect(que.protocol).toBe('gl200');
    expect(que.tcpPort).toBe(5004);

    const cal = svc.computeEndpoint('calamp');
    expect(cal.protocol).toBe('calamp');
    expect(cal.udpPort).toBe(5082);
    expect(cal.transport).toBe('UDP');
    expect(cal.displayUrl).toContain('(UDP)');

    const custom = svc.computeEndpoint('teltonika', 6099);
    expect(custom.tcpPort).toBe(6099);
  });

  it('resolves effective ViewMode across user override, tenant default, and role', () => {
    expect(resolveEffectiveViewMode({ role: 'DISPATCHER', tenantDefault: 'FULL' })).toEqual({
      mode: 'CUSTOMER_SIMPLE',
      source: 'ROLE',
    });
    expect(resolveEffectiveViewMode({ role: 'DISPATCHER', userOverride: 'FULL', tenantDefault: 'CUSTOMER_SIMPLE' })).toEqual({
      mode: 'FULL',
      source: 'USER',
    });
    expect(resolveEffectiveViewMode({ role: 'OPERATOR', tenantDefault: 'CUSTOMER_SIMPLE' })).toEqual({
      mode: 'CUSTOMER_SIMPLE',
      source: 'TENANT',
    });
    expect(resolveEffectiveViewMode({ role: 'ADMIN', tenantDefault: 'CUSTOMER_SIMPLE' })).toEqual({
      mode: 'CUSTOMER_SIMPLE',
      source: 'TENANT',
    });
    expect(resolveEffectiveViewMode({ role: 'OWNER', tenantDefault: 'FULL' })).toEqual({
      mode: 'FULL',
      source: 'TENANT',
    });
  });

  it('computes calibrated sensor readings accurately and clamps out-of-range voltages', () => {
    expect(
      computeCalibratedValue(2.5, { minVoltage: 0.5, maxVoltage: 4.5, minLiters: 0, maxLiters: 200 }),
    ).toBe(100);
    expect(
      computeCalibratedValue(10, { minVoltage: 0.5, maxVoltage: 4.5, minLiters: 0, maxLiters: 200 }),
    ).toBe(200);
    expect(computeCalibratedValue(50, { scale: 0.5, offset: -5 })).toBe(20);
  });

  it('validates LBS radius <= 5000 and 15-digit IMEI during atomic workspace save', async () => {
    const prisma = {
      vehicle: {
        findFirst: vi.fn().mockResolvedValue({ id: 'v1', tenantId: 't1', registrationNumber: 'NSW-001', gpsDevice: null }),
      },
    };
    const ctrl = new VehiclesController(prisma as never);
    await expect(
      ctrl.saveWorkspace('t1', 'v1', { general: { lbsDetectionRadiusM: 6000 } }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      ctrl.saveWorkspace('t1', 'v1', { general: { imei: '12345' } }),
    ).rejects.toThrow(/15 numeric digits/);
  });

  it('blocks pairing an IMEI already bound to another vehicle', async () => {
    const prisma = {
      vehicle: {
        findFirst: vi.fn().mockResolvedValue({ id: 'v1', tenantId: 't1', registrationNumber: 'NSW-001', gpsDevice: null }),
      },
      gpsDevice: {
        findMany: vi.fn().mockResolvedValue([{ id: 'd1', tenantId: 't1', vehicleId: 'v-other', imei: '352093080001232' }]),
        findUnique: vi.fn().mockResolvedValue({ id: 'd1', vehicleId: 'v-other', imei: '352093080001232' }),
      },
    };
    const ctrl = new VehiclesController(prisma as never);
    await expect(
      ctrl.pairDevice('t1', 'v1', { imei: '352093080001232', protocol: 'teltonika' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects copying config from self', async () => {
    const ctrl = new VehiclesController({} as never);
    await expect(ctrl.copyFrom('t1', 'v1', 'v1')).rejects.toThrow(BadRequestException);
  });

  it('generates safe masked QR payload without raw secrets', async () => {
    const prisma = {
      vehicle: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'v1',
          registrationNumber: 'NSW-001',
          gpsDevice: { imei: '352093080001234', protocol: 'teltonika', deviceModel: { defaultPort: 5027 } },
        }),
      },
    };
    const ctrl = new VehiclesController(prisma as never);
    const out = await ctrl.generateQr('t1', 'v1');
    expect(out.payload.imeiMasked).toBe('••••1234');
    expect(out.payload.port).toBe(5027);
    expect(out.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
  });
});
