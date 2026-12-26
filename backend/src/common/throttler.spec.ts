import { Controller, Get, INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

@Throttle({ default: { limit: 3, ttl: 60_000 } })
@Controller('api/throttle-probe')
class ProbeController {
  @Get()
  ping() {
    return { ok: true };
  }
}

describe('Rate Limiting (@nestjs/throttler)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }])],
      controllers: [ProbeController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();
    app = mod.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns HTTP 429 Too Many Requests after exceeding route burst limit', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 3; i++) {
      const res = await request(server).get('/api/throttle-probe');
      expect(res.status).toBe(200);
    }
    const blocked = await request(server).get('/api/throttle-probe');
    expect(blocked.status).toBe(429);
  });
});
