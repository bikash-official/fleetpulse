import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Stamps every inbound request and outbound response with a correlation ID (`x-request-id`)
 * so support engineers can trace issues cleanly across logs and client error banners.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.headers['x-request-id'];
    const id =
      typeof incoming === 'string' && incoming.trim().length > 0
        ? incoming.trim().slice(0, 64)
        : `fp_${randomUUID().slice(0, 12)}`;
    req.headers['x-request-id'] = id;
    res.setHeader('x-request-id', id);
    next();
  }
}
