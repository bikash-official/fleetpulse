import {
  BadRequestException,
  createParamDecorator,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  email: string;
  role: string;
  name: string;
}

export interface TenantRequest extends Request {
  user?: AuthenticatedUser;
}

export const DEFAULT_TENANT_ID =
  process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

/**
 * Extracts and validates the active tenant identifier for every request.
 * In production, prefers the verified JWT tenantId claim and rejects header spoofing.
 * In local development, falls back to x-tenant-id / tenantId query / DEFAULT_TENANT_ID
 * when no Bearer token is supplied.
 */
export const TenantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<TenantRequest>();

    if (request.user?.tenantId) {
      return request.user.tenantId;
    }

    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_HEADER_TENANT !== 'true') {
      throw new UnauthorizedException(
        'Authenticated JWT containing tenantId claim is required in production.',
      );
    }

    const headerValue = request.headers['x-tenant-id'];
    const queryValue = request.query?.tenantId;

    const rawTenantId =
      (Array.isArray(headerValue) ? headerValue[0] : headerValue) ??
      (typeof queryValue === 'string' ? queryValue : undefined) ??
      DEFAULT_TENANT_ID;

    const trimmed = rawTenantId.trim();
    if (!trimmed || trimmed.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
      throw new BadRequestException(
        'A valid tenant identifier is required via x-tenant-id header or tenantId query parameter.',
      );
    }

    return trimmed;
  },
);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser | undefined => {
    const request = ctx.switchToHttp().getRequest<TenantRequest>();
    return request.user;
  },
);
