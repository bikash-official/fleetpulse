import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public readonly redisUrl: string;
  private client: Redis | null = null;
  private subscriber: Redis | null = null;
  private available = false;

  constructor() {
    this.redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  }

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_REDIS === 'true') {
      return;
    }
    try {
      this.client = new Redis(this.redisUrl, {
        maxRetriesPerRequest: null,
        lazyConnect: true,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 500, 2000)),
      });
      this.client.on('error', (err) => {
        if (this.available) {
          this.logger.warn(`Redis error: ${err.message}`);
        }
        this.available = false;
      });
      await this.client.connect();
      this.available = true;
      this.logger.log(`Connected to FleetPulse Redis at ${this.redisUrl}.`);
    } catch (err) {
      this.available = false;
      this.logger.warn(
        `Redis unavailable (${err instanceof Error ? err.message : String(err)}); running without Redis pub/sub.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.subscriber?.quit().catch(() => undefined);
    await this.client?.quit().catch(() => undefined);
  }

  isAvailable(): boolean {
    return this.available;
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number | null }> {
    if (!this.client || !this.available) {
      return { ok: false, latencyMs: null };
    }
    const t0 = performance.now();
    try {
      const pong = await this.client.ping();
      return {
        ok: pong === 'PONG',
        latencyMs: Number((performance.now() - t0).toFixed(2)),
      };
    } catch {
      this.available = false;
      return { ok: false, latencyMs: null };
    }
  }

  getConnectionOptions(): { host: string; port: number; password?: string } {
    try {
      const parsed = new URL(this.redisUrl);
      return {
        host: parsed.hostname || 'localhost',
        port: Number(parsed.port || 6379),
        ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
      };
    } catch {
      return { host: 'localhost', port: 6379 };
    }
  }

  async publish(channel: string, payload: unknown): Promise<void> {
    if (!this.available || !this.client) return;
    try {
      await this.client.publish(channel, JSON.stringify(payload));
    } catch (err) {
      this.logger.warn(
        `Redis publish failed on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.available || !this.client) return null;
    try {
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSec = 60): Promise<void> {
    if (!this.available || !this.client) return;
    try {
      await this.client.set(key, JSON.stringify(value), 'EX', ttlSec);
    } catch {
      // Non-fatal cache write failure
    }
  }

  /**
   * Acquires a short-lived Redis mutex (SET NX EX) so scheduled jobs run once across replicas.
   */
  async acquireLock(key: string, token: string, ttlSec = 55): Promise<boolean> {
    if (!this.available || !this.client) return true; // Single-node fallback when Redis unavailable
    try {
      const res = await this.client.set(key, token, 'EX', ttlSec, 'NX');
      return res === 'OK';
    } catch {
      return false;
    }
  }

  async releaseLock(key: string, token: string): Promise<void> {
    if (!this.available || !this.client) return;
    try {
      const script = "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
      await this.client.eval(script, 1, key, token);
    } catch {
      // Auto-expires via TTL
    }
  }

  async subscribe(
    channel: string,
    handler: (message: string) => void,
  ): Promise<void> {
    if (!this.available) return;
    try {
      if (!this.subscriber) {
        this.subscriber = new Redis(this.redisUrl, {
          maxRetriesPerRequest: null,
          lazyConnect: true,
        });
        this.subscriber.on('error', () => undefined);
        await this.subscriber.connect();
      }
      await this.subscriber.subscribe(channel);
      this.subscriber.on('message', (ch, msg) => {
        if (ch === channel) handler(msg);
      });
    } catch (err) {
      this.logger.warn(
        `Redis subscribe failed on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
