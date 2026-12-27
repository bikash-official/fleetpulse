import { afterEach, describe, expect, it, vi } from 'vitest';
import { BillingService } from '../billing/billing.service.js';
import { NATURELINK_INTEGRATION_CONTRACT, normalizeFromPacket } from '../gateway/normalized-telemetry.js';
import { IntegrationsController } from '../integrations/integrations.module.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';
import {
  REGION_PRESETS,
  computeRegionalTax,
  formatDistance,
  formatSpeed,
  formatTimestampForRegion,
  formatVolume,
} from './region-format.js';

describe('Phase 14 Production-Readiness Hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.TELEMETRY_ENGINE_USER;
    delete process.env.TELEMETRY_ENGINE_PASSWORD;
  });

  it('normalizes telemetry packets with explicit provenance and never fabricates unavailable sensors', () => {
    const env = normalizeFromPacket({
      protocol: 'teltonika',
      deviceImei: '352093080000123',
      packetType: 'POSITION',
      deviceTimestamp: new Date('2026-12-27T01:00:00.000Z'),
      serverReceivedAt: new Date('2026-12-27T01:00:02.000Z'),
      latitude: -33.8688,
      longitude: 151.2093,
      speedKmh: 0,
      heading: 0,
      gpsValid: true,
      attributes: {},
    });

    expect(env.latitude).toEqual({ value: -33.8688, provenance: 'MEASURED', source: 'teltonika' });
    expect(env.course).toEqual({ value: 0, provenance: 'MEASURED', source: 'teltonika' });
    expect(env.movement).toEqual({ value: false, provenance: 'DERIVED', source: 'speedKmh > 1' });
    expect(env.fuelLevel).toEqual({ value: null, provenance: 'UNAVAILABLE' });
    expect(env.rpm).toEqual({ value: null, provenance: 'UNAVAILABLE' });
    expect(env.evBattery).toEqual({ value: null, provenance: 'UNAVAILABLE' });
    expect(env.tyrePressurePsi).toEqual({ value: null, provenance: 'UNAVAILABLE' });
    expect(NATURELINK_INTEGRATION_CONTRACT.status).toBe('UNINTEGRATED');
  });

  it('formats multi-region timestamps, units, and configurable non-AU tax rates', () => {
    expect(formatDistance(100, 'METRIC')).toEqual({ value: 100, unit: 'km' });
    expect(formatDistance(100, 'IMPERIAL').unit).toBe('mi');
    expect(formatSpeed(100, 'IMPERIAL').unit).toBe('mph');
    expect(formatVolume(10, 'IMPERIAL').unit).toBe('gal');
    expect(computeRegionalTax(100, REGION_PRESETS.NP.taxRate, 'VAT')).toEqual({
      subtotal: 100,
      taxRate: 0.13,
      taxLabel: 'VAT',
      taxAmount: 13,
      total: 113,
    });
    expect(computeRegionalTax(100, REGION_PRESETS.US.taxRate, 'Tax').taxAmount).toBe(0);
    const ktm = formatTimestampForRegion('2026-12-27T00:00:00.000Z', REGION_PRESETS.NP);
    expect(ktm).toContain('05:45');
  });

  it('rejects unconfigured or unsigned billing webhooks without defaulting tenantId', async () => {
    const svc = new BillingService({} as never, {} as never);
    await expect(
      svc.handleWebhook({ type: 'invoice.payment_succeeded', planCode: 'PLAN-ENTERPRISE' }),
    ).rejects.toThrow(/STRIPE_WEBHOOK_SECRET/);

    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_placeholder';
    await expect(
      svc.handleWebhook({ type: 'invoice.payment_succeeded', tenantId: 't1', planCode: 'PLAN-ENTERPRISE' }),
    ).rejects.toThrow(/stripe-signature/);
  });

  it('blocks SSRF targets on Zapier webhook subscriptions', async () => {
    const ctrl = new IntegrationsController({} as never);
    for (const url of [
      'https://127.0.0.1/hook',
      'https://localhost/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.5/internal',
      'https://192.168.1.1/admin',
    ]) {
      await expect(
        ctrl.subscribeZapier('tenant_a', { eventType: 'NEW_ALERT', targetUrl: url }),
      ).rejects.toThrow(/private or loopback/);
    }
  });

  it('reports truthful Traccar integration states without falsely returning CONNECTED', async () => {
    const svcUnconf = new TelemetryEngineService({} as never);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ version: '6.18.1', newServer: true, registration: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const unconf = await svcUnconf.checkHealth();
    expect(unconf.status).toBe('CONFIGURATION_ERROR');
    expect(unconf.authReady).toBe(false);

    process.env.TELEMETRY_ENGINE_USER = 'tester';
    process.env.TELEMETRY_ENGINE_PASSWORD = 'not-a-real-password';
    const svcAuthReq = new TelemetryEngineService({} as never);
    fetchSpy
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ version: '6.18.1', newServer: true, registration: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));
    const authReq = await svcAuthReq.checkHealth();
    expect(authReq.status).toBe('AUTHENTICATION_REQUIRED');
    expect(authReq.authReady).toBe(false);
    expect(authReq.version).toBe('6.18.1');
  });
});
