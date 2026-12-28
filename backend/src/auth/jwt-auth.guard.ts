import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { TenantRequest } from '../common/tenant.decorator.js';
import { normalizeRole } from './roles.js';

export const IS_PUBLIC_KEY = 'fleetpulse:isPublic';
export const ROLES_KEY = 'fleetpulse:roles';

/** Marks an endpoint as intentionally accessible without a user JWT (e.g. health, login, device ingest). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Enforces role-based authorization on top of authenticated JWT claims. */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Default-deny global NestJS AuthGuard.
 * - Routes marked @Public() bypass user JWT enforcement (device endpoints use separate device auth).
 * - In production or when STRICT_AUTH=true (or ALLOW_HEADER_TENANT !== 'true' in non-test),
 *   ALL non-@Public() routes require a valid JWT populated by JwtAuthMiddleware.
 * - Invalid Bearer tokens are always rejected earlier by JwtAuthMiddleware (HTTP 401).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<TenantRequest>();
    const path = req.url?.split('?')[0] ?? '';

    // Allow explicit minimal public allowlist even if decorator is on an external controller
    if (
      path === '/api/health' ||
      path === '/api/auth/login' ||
      path === '/api/auth/register' ||
      path === '/api/auth/refresh' ||
      path === '/api/gateway/ingest/osmand' ||
      path === '/api/gateway/health'
    ) {
      return true;
    }

    const strictRequired =
      process.env.NODE_ENV === 'production' ||
      process.env.STRICT_AUTH === 'true' ||
      (process.env.NODE_ENV !== 'test' && process.env.ALLOW_HEADER_TENANT === 'false');

    if (!req.user) {
      if (strictRequired) {
        this.logger.warn(`Denied anonymous request to protected route: ${req.method} ${path}`);
        throw new UnauthorizedException('Authentication required.');
      }
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (requiredRoles && requiredRoles.length > 0) {
      const canonicalUserRole = normalizeRole(req.user.role);
      const allowedCanonical = new Set(requiredRoles.map((r) => normalizeRole(r)));
      if (!allowedCanonical.has(canonicalUserRole)) {
        this.logger.warn(`Denied role '${req.user.role}' (normalized '${canonicalUserRole}') on ${req.method} ${path}`);
        throw new ForbiddenException('Insufficient role permissions for this resource.');
      }
    }

    return true;
  }
}
