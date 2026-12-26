import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { OPENAPI_3_1_SPEC, signWebhookPayload } from './developer.module.js';

describe('Developer Portal OpenAPI & HMAC Signing', () => {
  it('signs webhook payloads with deterministic HMAC-SHA256 sha256= prefix', () => {
    const payload = JSON.stringify({ event: 'alert.created', vehicle: 'NSW-001' });
    const secret = 'whsec_test_secret_123';
    const expected = `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
    expect(signWebhookPayload(payload, secret)).toBe(expected);
  });

  it('exposes OpenAPI 3.1.0 covering all 8 required sections', () => {
    expect(OPENAPI_3_1_SPEC.openapi).toBe('3.1.0');
    const tags = OPENAPI_3_1_SPEC.tags.map((t) => t.name);
    expect(tags).toEqual(
      expect.arrayContaining([
        'Auth',
        'Devices',
        'Positions',
        'Commands',
        'Geofences',
        'Alerts',
        'Reports',
        'Webhooks',
      ]),
    );
  });
});
