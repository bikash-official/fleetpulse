import {
  BadRequestException,
  Body,
  Controller,
  forwardRef,
  Get,
  Headers,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  Query,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { createServer, type Server as TcpServer, type Socket } from 'node:net';
import { AlertsModule } from '../alerts/alerts.module.js';
import { Public, Roles } from '../auth/jwt-auth.guard.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { ConcoxGt06Adapter } from './concox-gt06.adapter.js';
import { evaluateDeviceStatus } from './device-status.engine.js';
import { parseOsmAndPayload } from './osmand-http.adapter.js';
import { OutboxWorkerService } from './outbox-worker.service.js';
import type { NormalizedTelemetryPacket, ProtocolAdapter } from './protocol-adapter.types.js';
import { Jt808Adapter } from './protocols/jt808/jt808.adapter.js';
import { PacketReliabilityGuard } from './telemetry-reliability.guard.js';
import { TeltonikaCodec8Adapter } from './teltonika-codec8.adapter.js';

export interface GatewayMetrics {
  enabled: boolean;
  connectedSockets: number;
  packetsReceived: number;
  packetsValid: number;
  packetsInvalid: number;
  malformedFrames: number;
  authFailures: number;
  duplicatesDropped: number;
  outOfOrderAccepted: number;
  dbFailures: number;
  disconnections: number;
  avgProcessingLatencyMs: number;
  listeners: Array<{ protocol: string; port: number; listening: boolean }>;
}

const MAX_SOCKET_BUFFER = 65_536;

@Injectable()
export class GatewayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GatewayService.name);
  private readonly reliability = new PacketReliabilityGuard();
  private readonly adapters: ProtocolAdapter[] = [
    new TeltonikaCodec8Adapter(),
    new ConcoxGt06Adapter(),
    new Jt808Adapter(),
  ];
  private readonly servers: Array<{ adapter: ProtocolAdapter; port: number; server: TcpServer; listening: boolean }> = [];
  private latencySamples: number[] = [];

  readonly metrics = {
    connectedSockets: 0,
    packetsReceived: 0,
    packetsValid: 0,
    packetsInvalid: 0,
    malformedFrames: 0,
    authFailures: 0,
    duplicatesDropped: 0,
    outOfOrderAccepted: 0,
    dbFailures: 0,
    disconnections: 0,
  };

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.GATEWAY_ENABLED !== 'true') {
      return;
    }
    const teltonikaPort = Number(process.env.GATEWAY_TELTONIKA_PORT ?? 6027);
    const gt06Port = Number(process.env.GATEWAY_GT06_PORT ?? process.env.GATEWAY_CONCOX_PORT ?? 6023);
    const jt808Port = Number(process.env.GATEWAY_JT808_PORT ?? 6015);
    this.startTcpListener(this.adapters[0], teltonikaPort);
    this.startTcpListener(this.adapters[1], gt06Port);
    this.startTcpListener(this.adapters[2], jt808Port);
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all(
      this.servers.map(
        (s) =>
          new Promise<void>((resolve) => {
            s.server.close(() => resolve());
          }),
      ),
    );
  }

  startTcpListener(adapter: ProtocolAdapter, port: number): TcpServer {
    const server = createServer((socket) => this.handleSocket(adapter, socket));
    const entry = { adapter, port, server, listening: false };
    this.servers.push(entry);
    server.on('error', (err) => {
      this.logger.warn(`Gateway TCP listener (${adapter.name}:${port}) error: ${err.message}`);
      entry.listening = false;
    });
    server.listen(port, '0.0.0.0', () => {
      entry.listening = true;
      this.logger.log(`FleetPulse native ${adapter.name} TCP gateway listening on :${port}`);
    });
    return server;
  }

  private handleSocket(adapter: ProtocolAdapter, socket: Socket): void {
    this.metrics.connectedSockets += 1;
    let buffer = Buffer.alloc(0);
    let sessionImei: string | null = null;

    socket.on('data', (chunk) => {
      if (buffer.length + chunk.length > MAX_SOCKET_BUFFER) {
        this.metrics.malformedFrames += 1;
        buffer = Buffer.alloc(0);
        socket.destroy();
        return;
      }
      buffer = Buffer.concat([buffer, chunk]);

      while (buffer.length > 0) {
        const t0 = performance.now();
        const res = adapter.decode(buffer, sessionImei);
        if (res.bytesConsumed === 0) break;
        buffer = buffer.subarray(res.bytesConsumed);

        if (res.error) {
          this.metrics.malformedFrames += 1;
          this.logger.warn(`[${adapter.name}] Malformed frame: ${res.error}`);
        }
        if (res.identifiedImei) {
          if (sessionImei !== res.identifiedImei) {
            this.logger.log(`[${adapter.name}] IMEI handshake identified: ••••${res.identifiedImei.slice(-4)}`);
          }
          sessionImei = res.identifiedImei;
        }
        if (res.ack) socket.write(res.ack);

        for (const pkt of res.packets) {
          this.recordLatency(performance.now() - t0);
          void this.persistNormalizedPacket(pkt);
        }
      }
    });

    socket.on('close', () => {
      this.metrics.connectedSockets = Math.max(0, this.metrics.connectedSockets - 1);
      this.metrics.disconnections += 1;
    });

    socket.on('error', () => {
      // Prevent unhandled socket errors from crashing gateway
    });
  }

  private recordLatency(ms: number): void {
    this.latencySamples.push(ms);
    if (this.latencySamples.length > 200) this.latencySamples.shift();
  }

  async persistNormalizedPacket(packet: NormalizedTelemetryPacket) {
    this.metrics.packetsReceived += 1;
    try {
      const device = await this.prisma.gpsDevice.findFirst({
        where: { imei: packet.deviceImei },
        include: { vehicle: { select: { id: true, registrationNumber: true, lastPositionAt: true } } },
      });
      if (!device) {
        this.metrics.authFailures += 1;
        return { accepted: false, reason: 'UNKNOWN_DEVICE' as const };
      }

      // Always refresh lastCommunicationAt on valid frame (even heartbeat / invalid GPS!)
      await this.prisma.gpsDevice.update({
        where: { id: device.id },
        data: { lastCommunicationAt: packet.serverReceivedAt, isOnline: true },
      });

      const outcome = this.reliability.evaluate(packet, device.vehicle?.lastPositionAt ?? null);
      if (!outcome.accepted) {
        if (outcome.reason === 'DUPLICATE') this.metrics.duplicatesDropped += 1;
        else this.metrics.packetsInvalid += 1;
        return outcome;
      }

      this.metrics.packetsValid += 1;
      if (outcome.isOutOfOrder) this.metrics.outOfOrderAccepted += 1;

      const shouldPersistPosition =
        device.vehicleId &&
        (packet.packetType === 'POSITION' ||
          (packet.packetType === 'ALARM' &&
            packet.gpsValid !== false &&
            typeof packet.latitude === 'number' &&
            typeof packet.longitude === 'number'));
      if (shouldPersistPosition && device.vehicleId) {
        const ingestionSource =
          typeof packet.attributes?.source === 'string' && packet.attributes.source === 'TRACCAR_BRIDGE'
            ? 'TRACCAR_BRIDGE'
            : 'NATIVE_GATEWAY';
        const positionData = {
          tenantId: device.tenantId,
          gpsDeviceId: device.id,
          vehicleId: device.vehicleId,
          latitude: packet.latitude ?? 0,
          longitude: packet.longitude ?? 0,
          altitude: packet.altitudeM ?? 0,
          speedKmh: packet.speedKmh ?? 0,
          course: packet.heading ?? 0,
          ignition: Boolean(packet.ignition),
          valid: packet.gpsValid !== false,
          attributes: {
            ...packet.attributes,
            source: ingestionSource,
            protocol: packet.protocol,
            protocolVersion: packet.protocolVersion ?? null,
            satellites: packet.satellites ?? null,
            batteryVoltage: packet.batteryVoltage ?? null,
            externalPowerV: packet.externalPowerV ?? null,
            gsmSignal: packet.gsmSignal ?? null,
          },
          fixTime: packet.deviceTimestamp,
        };
        const outboxDedupe = `${device.id}:${packet.deviceTimestamp.getTime()}:${(packet.latitude ?? 0).toFixed(5)}:${(packet.longitude ?? 0).toFixed(5)}`;
        const outboxPayload = {
          deviceId: device.id,
          vehicleId: device.vehicleId,
          imei: packet.deviceImei,
          registrationNumber: device.vehicle?.registrationNumber ?? undefined,
          source: ingestionSource,
          latitude: packet.latitude ?? 0,
          longitude: packet.longitude ?? 0,
          heading: packet.heading ?? 0,
          ignition: Boolean(packet.ignition),
          fixTime: packet.deviceTimestamp.toISOString(),
          speedKmh: packet.speedKmh ?? 0,
          isOutOfOrder: outcome.isOutOfOrder,
        };

        if (typeof this.prisma.$transaction === 'function') {
          try {
            const inserted = await this.prisma.$transaction(async (tx) => {
              const existing = await tx.telemetryOutbox.findUnique({
                where: { dedupeKey: outboxDedupe },
                select: { id: true },
              });
              if (existing) return false;
              await tx.telemetryOutbox.create({
                data: {
                  tenantId: device.tenantId,
                  eventType: 'POSITION_INGESTED',
                  dedupeKey: outboxDedupe,
                  payload: outboxPayload,
                },
              });
              await tx.position.create({ data: positionData });
              return true;
            });
            if (!inserted) {
              this.metrics.duplicatesDropped += 1;
              return { accepted: false, reason: 'DUPLICATE' as const };
            }
          } catch (txErr) {
            const code = (txErr as { code?: string })?.code;
            if (code === 'P2002') {
              this.metrics.duplicatesDropped += 1;
              return { accepted: false, reason: 'DUPLICATE' as const };
            }
            throw txErr;
          }
        } else {
          await this.prisma.position.create({ data: positionData });
        }

        // Never overwrite a newer live location with an older historical packet
        if (!outcome.isOutOfOrder) {
          await this.prisma.vehicle.update({
            where: { id: device.vehicleId },
            data: {
              lastLatitude: packet.latitude,
              lastLongitude: packet.longitude,
              lastSpeedKmh: packet.speedKmh ?? 0,
              lastHeading: packet.heading ?? 0,
              lastPositionAt: packet.deviceTimestamp,
              status: (packet.speedKmh ?? 0) > 3 ? 'RUNNING' : packet.ignition ? 'IDLE' : 'STOPPED',
            },
          });
        }
      }
      return outcome;
    } catch (err) {
      this.metrics.dbFailures += 1;
      this.logger.warn(`Gateway persistence failed: ${err instanceof Error ? err.message : String(err)}`);
      return { accepted: false, reason: 'DB_ERROR' as const };
    }
  }

  getMetrics(): GatewayMetrics {
    const avgMs =
      this.latencySamples.length > 0
        ? Number((this.latencySamples.reduce((a, b) => a + b, 0) / this.latencySamples.length).toFixed(2))
        : 0;
    return {
      enabled: process.env.GATEWAY_ENABLED === 'true',
      ...this.metrics,
      avgProcessingLatencyMs: avgMs,
      listeners: this.servers.map((s) => ({
        protocol: s.adapter.name,
        port: s.port,
        listening: s.listening,
      })),
    };
  }

  getProtocols() {
    return [
      { name: 'teltonika', aliases: [], version: 'Codec 8 / 8E', transport: 'TCP', defaultPort: 5027, devPort: Number(process.env.GATEWAY_TELTONIKA_PORT ?? 6027), crc: 'CRC-16/IBM', models: ['FMB920', 'FMB140', 'FMC130', 'FTM927', 'FMM920', 'FMC920', 'FTC961'], status: 'NATIVE_ADAPTER' },
      { name: 'gt06', aliases: ['concox'], version: 'GT06 (0x01/0x12/0x13/0x22)', transport: 'TCP', defaultPort: 5023, devPort: Number(process.env.GATEWAY_GT06_PORT ?? process.env.GATEWAY_CONCOX_PORT ?? 6023), crc: 'CRC-ITU (X.25)', models: ['GT06', 'JM-LL01', 'CRX1', 'JV200'], status: 'NATIVE_ADAPTER' },
      { name: 'jt808', aliases: ['huabao', 'jt/t808'], version: 'JT/T 808 (2013/2019: 0x0100/0x0002/0x0200/0x0212)', transport: 'TCP', defaultPort: 5015, devPort: Number(process.env.GATEWAY_JT808_PORT ?? 6015), crc: 'XOR-8', models: ['JT/T 808-2013', 'JT/T 808-2019', 'NL01 (UNVERIFIED)', 'NL02 (UNVERIFIED)'], status: 'NATIVE_ADAPTER' },
      { name: 'osmand', aliases: ['fp-http'], version: 'HTTP v1 (Query / JSON)', transport: 'HTTP', defaultPort: 5055, devPort: Number(process.env.PORT ?? 3011), crc: 'HTTPS/TLS', models: ['Smartphones', 'HTTP Trackers', 'Dev Simulator'], status: 'NATIVE_ADAPTER' },
      { name: 'traccar-bridge', aliases: [], version: '6.18.1 (Apache 2.0)', transport: 'TCP/UDP/HTTP', defaultPort: 5000, devPort: 8082, crc: 'Per protocol', models: ['269 Protocol Classes (GL200, CalAmp, Ruptela, JT808, H02, etc.)'], status: 'HYBRID_EXTERNAL' },
    ];
  }

  async getDeviceStatuses(tenantId: string) {
    const devices = await this.prisma.gpsDevice.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, lastPositionAt: true } } },
      take: 200,
    });
    const counts: Record<string, number> = {};
    const items = devices.map((d) => {
      const status = evaluateDeviceStatus({
        lastCommunicationAt: d.lastCommunicationAt,
        lastValidPositionAt: d.vehicle?.lastPositionAt ?? null,
      });
      counts[status.state] = (counts[status.state] ?? 0) + 1;
      return {
        id: d.id,
        imei: d.imei.length > 6 ? `••••${d.imei.slice(-4)}` : '••••',
        imeiMasked: d.imei.length > 6 ? `••••${d.imei.slice(-4)}` : '••••',
        protocol: d.protocol,
        registrationNumber: d.vehicle?.registrationNumber ?? null,
        lastCommunicationAt: d.lastCommunicationAt,
        lastValidPositionAt: d.vehicle?.lastPositionAt ?? null,
        ...status,
      };
    });
    return { sampledDevices: devices.length, counts, items };
  }
}

@Controller('api/gateway')
export class GatewayController {
  constructor(
    private readonly gateway: GatewayService,
    private readonly outboxWorker: OutboxWorkerService,
  ) {}

  @Public()
  @Get('health')
  health() {
    return { status: 'ok', timestamp: new Date().toISOString(), ...this.gateway.getMetrics() };
  }

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('metrics')
  metrics() {
    return this.gateway.getMetrics();
  }

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('outbox/stats')
  outboxStats(@TenantId() tenantId: string) {
    return this.outboxWorker.getStats(tenantId);
  }

  @Roles('SUPER_ADMIN')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('outbox/replay-failed')
  replayFailed(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body?: { limit?: number },
  ) {
    return this.outboxWorker.replayFailed(tenantId, user?.email ?? 'operator', body?.limit ?? 50);
  }

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('protocols')
  protocols() {
    return this.gateway.getProtocols();
  }

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('device-statuses')
  deviceStatuses(@TenantId() tenantId: string) {
    return this.gateway.getDeviceStatuses(tenantId);
  }

  @Public()
  @Post('ingest/osmand')
  async ingestOsmAnd(
    @Headers('x-gateway-token') headerToken: string | undefined,
    @Query() query: Record<string, unknown>,
    @Body() body: Record<string, unknown>,
  ) {
    const expectedToken = process.env.GATEWAY_OSMAND_TOKEN?.trim();
    const tokenRequired = process.env.NODE_ENV === 'production' || process.env.STRICT_AUTH === 'true';
    if (!expectedToken && tokenRequired) {
      throw new ServiceUnavailableException(
        'OsmAnd HTTP ingestion is disabled in production because GATEWAY_OSMAND_TOKEN is not configured.',
      );
    }
    if (expectedToken) {
      const candidate =
        headerToken ??
        (typeof query.token === 'string' ? query.token : undefined) ??
        (body && typeof body === 'object' && typeof body.token === 'string' ? body.token : '');
      const provided = candidate.trim();
      const a = Buffer.from(provided, 'utf8');
      const b = Buffer.from(expectedToken, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new UnauthorizedException('Invalid or missing gateway ingest token.');
      }
    }
    const merged = { ...query, ...(body && typeof body === 'object' ? body : {}) };
    const parsed = parseOsmAndPayload(merged);
    if ('error' in parsed) throw new BadRequestException(parsed.error);
    return this.gateway.persistNormalizedPacket(parsed);
  }
}

@Module({
  imports: [AlertsModule, forwardRef(() => RealtimeModule)],
  controllers: [GatewayController],
  providers: [GatewayService, OutboxWorkerService],
  exports: [GatewayService, OutboxWorkerService],
})
export class GatewayModule {}
