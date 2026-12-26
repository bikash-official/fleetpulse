import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { AuthenticatedUser, TenantRequest } from '../common/tenant.decorator.js';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET (>= 16 chars) is required in production.');
  }
  return 'fleetpulse-local-dev-jwt-secret-change-in-production';
}

interface JwtClaims {
  sub?: string;
  tenantId?: string;
  email?: string;
  role?: string;
  name?: string;
}

@Injectable()
export class JwtAuthMiddleware implements NestMiddleware {
  use(req: TenantRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (!token) {
        res.status(401).json({ statusCode: 401, message: 'Bearer token is empty.' });
        return;
      }
      try {
        const decoded = jwt.verify(token, getJwtSecret(), {
          algorithms: ['HS256'],
        }) as JwtClaims;
        if (!decoded.sub || !decoded.tenantId || !decoded.email) {
          res.status(401).json({ statusCode: 401, message: 'Token missing required tenant claims.' });
          return;
        }
        const user: AuthenticatedUser = {
          userId: decoded.sub,
          tenantId: decoded.tenantId,
          email: decoded.email,
          role: decoded.role ?? 'OPERATOR',
          name: decoded.name ?? decoded.email,
        };
        req.user = user;
      } catch {
        res.status(401).json({ statusCode: 401, message: 'Invalid or expired bearer token.' });
        return;
      }
    }
    next();
  }
}
