import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Server as HttpServer } from 'node:http';
import jwt from 'jsonwebtoken';
import { WebSocket, WebSocketServer } from 'ws';
import { getJwtSecret } from '../auth/jwt-auth.middleware.js';
import { RedisService } from '../redis/redis.service.js';

export interface LivePositionBroadcast {
  tenantId: string;
  vehicleId: string;
  registrationNumber: string;
  latitude: number;
  longitude: number;
  speedKmh: number;
  heading: number;
  status: string;
  previousStatus?: string;
  ignition?: boolean;
  dataSource?: string;
  fixTime?: string;
  timestamp: string;
}

export interface DeviceStatusBroadcast {
  tenantId: string;
  deviceId: string;
  imei: string;
  registrationNumber: string | null;
  previousStatus: string;
  status: string;
  missedHeartbeats: number;
  timestamp: string;
}

@Injectable()
export class PositionsWsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PositionsWsService.name);
  private wss: WebSocketServer | null = null;

  constructor(private readonly redis: RedisService) {}

  async onModuleInit(): Promise<void> {
    await this.redis.subscribe('fleetpulse:positions', (raw) => {
      this.broadcastRaw(raw);
    });
  }

  attachToServer(server: HttpServer): void {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: '/ws/positions' });
    this.wss.on('connection', (socket, req) => {
      const url = new URL(req.url ?? '/ws/positions', 'http://localhost');
      const authHeader = req.headers.authorization;
      const token =
        url.searchParams.get('token') ??
        (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : null);

      let tenantId: string | null = null;

      if (token) {
        try {
          const decoded = jwt.verify(token, getJwtSecret(), {
            algorithms: ['HS256'],
          }) as { sub?: string; tenantId?: string };
          if (!decoded.sub || !decoded.tenantId) {
            socket.close(4401, 'Token missing tenant claim');
            return;
          }
          tenantId = decoded.tenantId;
        } catch {
          socket.close(4401, 'Invalid or expired WebSocket token');
          return;
        }
      } else if (
        process.env.NODE_ENV === 'production' ||
        process.env.STRICT_AUTH === 'true' ||
        process.env.ALLOW_HEADER_TENANT === 'false'
      ) {
        socket.close(4401, 'Authenticated JWT required for live stream');
        return;
      } else {
        const requested = url.searchParams.get('tenantId')?.trim();
        tenantId =
          requested && /^[a-zA-Z0-9_-]{1,128}$/.test(requested)
            ? requested
            : (process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney');
      }

      (socket as WebSocket & { tenantId?: string }).tenantId = tenantId;
      socket.send(
        JSON.stringify({
          type: 'connected',
          tenantId,
          channel: '/ws/positions',
          authenticated: Boolean(token),
          timestamp: new Date().toISOString(),
        }),
      );
    });
    this.logger.log('WebSocket gateway attached at /ws/positions');
  }

  async publishUpdate(payload: LivePositionBroadcast): Promise<void> {
    const raw = JSON.stringify({ type: 'position', payload });
    if (this.redis.isAvailable()) {
      await this.redis.publish('fleetpulse:positions', { type: 'position', payload });
    } else {
      this.broadcastRaw(raw);
    }
  }

  async publishDeviceStatus(payload: DeviceStatusBroadcast): Promise<void> {
    const maskedPayload: DeviceStatusBroadcast = {
      ...payload,
      imei:
        payload.imei && payload.imei.length > 6 && !payload.imei.startsWith('••••')
          ? `••••${payload.imei.slice(-4)}`
          : payload.imei,
    };
    const raw = JSON.stringify({ type: 'device_status', payload: maskedPayload });
    if (this.redis.isAvailable()) {
      await this.redis.publish('fleetpulse:positions', { type: 'device_status', payload: maskedPayload });
    } else {
      this.broadcastRaw(raw);
    }
  }

  getStats(): { activeConnections: number; uniqueTenants: number; redisAvailable: boolean } {
    if (!this.wss) {
      return { activeConnections: 0, uniqueTenants: 0, redisAvailable: this.redis.isAvailable() };
    }
    const tenants = new Set<string>();
    let active = 0;
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        active += 1;
        const tid = (client as WebSocket & { tenantId?: string }).tenantId;
        if (tid) tenants.add(tid);
      }
    }
    return {
      activeConnections: active,
      uniqueTenants: tenants.size,
      redisAvailable: this.redis.isAvailable(),
    };
  }

  private broadcastRaw(raw: string): void {
    if (!this.wss) return;
    let msgTenant: string | undefined;
    try {
      const parsed = JSON.parse(raw) as { payload?: { tenantId?: string } };
      msgTenant = parsed.payload?.tenantId;
    } catch {
      return;
    }
    if (!msgTenant) return;

    for (const client of this.wss.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const clientTenant = (client as WebSocket & { tenantId?: string }).tenantId;
      if (clientTenant && clientTenant === msgTenant) {
        client.send(raw);
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await new Promise<void>((resolve) => {
      if (!this.wss) return resolve();
      this.wss.close(() => resolve());
    });
  }
}
