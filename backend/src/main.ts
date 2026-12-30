process.env.TZ = process.env.TZ || 'Australia/Sydney';

import { NestFactory } from '@nestjs/core';
import type { Server as HttpServer } from 'node:http';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { AppModule, ObserveInstrument } from './app.module.js';
import { PositionsWsService } from './realtime/positions-ws.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  app.enableShutdownHooks();
  app.useGlobalFilters(new HttpExceptionFilter());
  const allowedOrigins = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin: allowedOrigins.length <= 1 ? allowedOrigins[0] : allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-tenant-id'],
  });

  await app.listen(process.env.PORT ?? 3001);

  const wsService = app.get(PositionsWsService);
  wsService.attachToServer(app.getHttpServer() as HttpServer);
}
await bootstrap();
