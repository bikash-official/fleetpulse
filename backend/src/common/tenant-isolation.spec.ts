import type { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants.js';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { getJwtSecret, JwtAuthMiddleware } from '../auth/jwt-auth.middleware.js';
import { TenantId, type TenantRequest } from './tenant.decorator.js';

function getTenantIdFactory(): (_data: unknown, ctx: ExecutionContext) => string {
  class Probe {
    handler(@TenantId() _tid: string) {}
  }
  const meta = Reflect.getMetadata(ROUTE_ARGS_METADATA, Probe, 'handler') as Record<
    string,
    { factory: (_data: unknown, ctx: ExecutionContext) => string }
  >;
  const firstKey = Object.keys(meta)[0];
  return meta[firstKey].factory;
}

describe('JWT-claim tenant isolation', () => {
  it('ignores spoofed x-tenant-id header and query param when JWT user is authenticated', () => {
    const factory = getTenantIdFactory();
    const mw = new JwtAuthMiddleware();
    const token = jwt.sign(
      {
        sub: 'usr_tenant_a',
        tenantId: 'tenant_acme_a',
        email: 'brother@acme.test',
        role: 'OWNER',
        name: 'Brother',
      },
      getJwtSecret(),
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    const req = {
      headers: {
        authorization: `Bearer ${token}`,
        'x-tenant-id': 'tenant_beta_b',
      },
      query: { tenantId: 'tenant_beta_b' },
    } as unknown as TenantRequest;

    let nextCalled = false;
    const res = { status: () => res, json: () => res } as unknown as Parameters<JwtAuthMiddleware['use']>[1];
    mw.use(req, res, () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(true);
    expect(req.user?.tenantId).toBe('tenant_acme_a');

    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    expect(factory(undefined, ctx)).toBe('tenant_acme_a');
  });
});
