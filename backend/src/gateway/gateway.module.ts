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
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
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
import { maskImei } from '../common/imei.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { evaluateDeviceStatus } from './device-status.engine.js';
import { parseOsmAndPayload } from './osmand-http.adapter.js';
import { OutboxWorkerService } from './outbox-worker.service.js';
import { ProtocolAdapterRegistry } from './protocol-adapter.registry.js';
import type { NormalizedTelemetryPacket, ProtocolAdapter } from './protocol-adapter.types.js';
import { PacketReliabilityGuard } from './telemetry-reliability.guard.js';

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

export interface LiveSocketInfo {
  protocol: string;
  connectedAt: string;
  lastPacketAt: string | null;
  remoteFamily: string | null;
}

const MAX_SOCKET_BUFFER = 65_536;

@Injectable()
export class GatewayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GatewayService.name);
  private readonly reliability = new PacketReliabilityGuard();
  readonly adapterRegistry: ProtocolAdapterRegistry;
  private readonly servers: Array<{ adapter: ProtocolAdapter; port: number; server: TcpServer; listening: boolean }> = [];
  private readonly liveSockets = new Map<string, { socket: Socket; protocol: string; connectedAt: Date; lastPacketAt: Date | null }>();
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

  constructor(
    private readonly prisma: PrismaService,
    adapterRegistry?: ProtocolAdapterRegistry,
  ) {
    this.adapterRegistry = adapterRegistry ?? new ProtocolAdapterRegistry();
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || process.env.GATEWAY_ENABLED !== 'true') {
      return;
    }
    for (const adapter of this.adapterRegistry.listAdapters()) {
      const port = this.adapterRegistry.getInternalListenerPort(adapter.name) ?? adapter.defaultPort;
      this.startTcpListener(adapter, port);
    }
  }

  getLiveSocketInfo(imei: string): LiveSocketInfo | null {
    const entry = this.liveSockets.get(imei);
    if (!entry) return null;
    return {
      protocol: entry.protocol,
      connectedAt: entry.connectedAt.toISOString(),
      lastPacketAt: entry.lastPacketAt?.toISOString() ?? null,
      remoteFamily: entry.socket.remoteFamily ?? null,
    };
  }

  async resolveAuthorizedDevice(imei: string): Promise<
    | { ok: true; device: { id: string; tenantId: string; vehicleId: string | null; registrationNumber: string | null; lastPositionAt: Date | null } }
    | { ok: false; reason: 'UNKNOWN_DEVICE' | 'AMBIGUOUS_IMEI_OWNERSHIP' }
  > {
    if (typeof this.prisma.gpsDevice?.findMany === 'function') {
      const matches = await this.prisma.gpsDevice.findMany({
        where: { imei },
        include: { vehicle: { select: { id: true, registrationNumber: true, lastPositionAt: true } } },
        take: 2,
      });
      if (matches.length === 0) return { ok: false, reason: 'UNKNOWN_DEVICE' };
      if (matches.length > 1) return { ok: false, reason: 'AMBIGUOUS_IMEI_OWNERSHIP' };
      const d = matches[0];
      return {
        ok: true,
        device: {
          id: d.id,
          tenantId: d.tenantId,
          vehicleId: d.vehicleId,
          registrationNumber: d.vehicle?.registrationNumber ?? null,
          lastPositionAt: d.vehicle?.lastPositionAt ?? null,
        },
      };
    }
    const single = await this.prisma.gpsDevice.findFirst({
      where: { imei },
      include: { vehicle: { select: { id: true, registrationNumber: true, lastPositionAt: true } } },
    });
    if (!single) return { ok: false, reason: 'UNKNOWN_DEVICE' };
    return {
      ok: true,
      device: {
        id: single.id,
        tenantId: single.tenantId,
        vehicleId: single.vehicleId,
        registrationNumber: single.vehicle?.registrationNumber ?? null,
        lastPositionAt: single.vehicle?.lastPositionAt ?? null,
      },
    };
  }

  private async touchHeartbeat(params: {
    tenantId: string;
    deviceId: string;
    now: Date;
    tcpConnected: boolean;
    connectionState: string;
    packetType?: string;
    gpsValid?: boolean;
    lat?: number;
    lon?: number;
    speedKmh?: number;
    ignition?: boolean;
    gsmSignal?: number;
    lastError?: string | null;
  }): Promise<void> {
    if (typeof this.prisma.deviceHeartbeat?.upsert !== 'function') return;
    const isFix = params.packetType === 'POSITION' && params.gpsValid !== false && typeof params.lat === 'number' && typeof params.lon === 'number';
    await this.prisma.deviceHeartbeat.upsert({
      where: { deviceId: params.deviceId },
      update: {
        tcpConnected: params.tcpConnected,
        connectionState: params.connectionState,
        lastPacketAt: params.now,
        ...(params.packetType !== 'ERROR' ? { lastHeartbeatAt: params.now, communicationStatus: 'ONLINE', status: 'ONLINE', missedHeartbeats: 0 } : {}),
        ...(params.packetType === 'LOGIN' ? { registeredAt: params.now, authenticatedAt: params.now } : {}),
        ...(isFix ? { lastGpsFixAt: params.now, lastValidPositionAt: params.now, gpsStatus: 'VALID_FIX', lastLatitude: params.lat, lastLongitude: params.lon, lastSpeedKmh: params.speedKmh ?? 0, ...(params.ignition !== undefined ? { lastIgnition: params.ignition } : {}) } : {}),
        ...(typeof params.gsmSignal === 'number' ? { gsmSignal: params.gsmSignal, cellularStatus: params.gsmSignal > 0 ? 'CONNECTED' : 'NO_SERVICE' } : {}),
        ...(params.lastError !== undefined ? { lastError: params.lastError, lastErrorAt: params.lastError ? params.now : null } : {}),
      },
      create: {
        tenantId: params.tenantId,
        deviceId: params.deviceId,
        tcpConnected: params.tcpConnected,
        connectionState: params.connectionState,
        communicationStatus: params.packetType === 'ERROR' ? 'OFFLINE' : 'ONLINE',
        status: params.packetType === 'ERROR' ? 'OFFLINE' : 'ONLINE',
        gpsStatus: isFix ? 'VALID_FIX' : 'NEVER_RECEIVED',
        lastPacketAt: params.now,
        lastHeartbeatAt: params.packetType === 'ERROR' ? null : params.now,
        ...(params.packetType === 'LOGIN' ? { registeredAt: params.now, authenticatedAt: params.now } : {}),
        ...(isFix ? { lastGpsFixAt: params.now, lastValidPositionAt: params.now, lastLatitude: params.lat, lastLongitude: params.lon, lastSpeedKmh: params.speedKmh ?? 0, ...(params.ignition !== undefined ? { lastIgnition: params.ignition } : {}) } : {}),
        ...(typeof params.gsmSignal === 'number' ? { gsmSignal: params.gsmSignal, cellularStatus: params.gsmSignal > 0 ? 'CONNECTED' : 'NO_SERVICE' } : {}),
        ...(params.lastError ? { lastError: params.lastError, lastErrorAt: params.now } : {}),
      },
    }).catch((err: unknown) => {
      this.logger.warn(`Heartbeat update failed (${maskImei(params.deviceId)}): ${err instanceof Error ? err.message : String(err)}`);
    });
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
    let sessionAuthorized = false;
    let boundDevice: { id: string; tenantId: string } | null = null;

    socket.on('data', (chunk) => {
      if (buffer.length + chunk.length > MAX_SOCKET_BUFFER) {
        this.metrics.malformedFrames += 1;
        buffer = Buffer.alloc(0);
        socket.destroy();
        return;
      }
      buffer = Buffer.concat([buffer, chunk]);

      void (async () => {
        while (buffer.length > 0) {
          const t0 = performance.now();
          const res = adapter.decode(buffer, sessionImei);
          if (res.bytesConsumed === 0) break;
          buffer = buffer.subarray(res.bytesConsumed);

          if (res.error) {
            this.metrics.malformedFrames += 1;
            this.logger.warn(`[${adapter.name}] Malformed frame: ${res.error}`);
            if (boundDevice) {
              await this.touchHeartbeat({
                tenantId: boundDevice.tenantId,
                deviceId: boundDevice.id,
                now: new Date(),
                tcpConnected: true,
                connectionState: 'PROTOCOL_ERROR',
                packetType: 'ERROR',
                lastError: `PROTOCOL_ERROR: ${res.error.slice(0, 120)}`,
              });
            }
          }
          if (res.identifiedImei && sessionImei !== res.identifiedImei) {
            this.logger.log(`[${adapter.name}] IMEI handshake identified: ${maskImei(res.identifiedImei)}`);
            sessionImei = res.identifiedImei;
            const auth = await this.resolveAuthorizedDevice(res.identifiedImei);
            if (auth.ok) {
              sessionAuthorized = true;
              boundDevice = { id: auth.device.id, tenantId: auth.device.tenantId };
              this.liveSockets.set(res.identifiedImei, { socket, protocol: adapter.name, connectedAt: new Date(), lastPacketAt: new Date() });
              await this.touchHeartbeat({
                tenantId: auth.device.tenantId,
                deviceId: auth.device.id,
                now: new Date(),
                tcpConnected: true,
                connectionState: 'AUTHENTICATED',
                packetType: 'LOGIN',
                lastError: null,
              });
            } else {
              sessionAuthorized = false;
              boundDevice = null;
              this.metrics.authFailures += 1;
              this.logger.warn(`[${adapter.name}] Denied handshake ${maskImei(res.identifiedImei)}: ${auth.reason}`);
              // Auth-before-ACK: do NOT send registration/auth success ACK for unknown/ambiguous IMEIs.
              if (res.ack) continue;
            }
          } else if (res.identifiedImei && sessionAuthorized) {
            const live = this.liveSockets.get(res.identifiedImei);
            if (live) live.lastPacketAt = new Date();
          }

          if (res.ack && (sessionAuthorized || !res.identifiedImei)) {
            socket.write(res.ack);
          }

          for (const pkt of res.packets) {
            this.recordLatency(performance.now() - t0);
            void this.persistNormalizedPacket(pkt);
          }
        }
      })();
    });

    socket.on('close', () => {
      this.metrics.connectedSockets = Math.max(0, this.metrics.connectedSockets - 1);
      this.metrics.disconnections += 1;
      if (sessionImei) {
        const cur = this.liveSockets.get(sessionImei);
        if (cur?.socket === socket) this.liveSockets.delete(sessionImei);
      }
      if (boundDevice && typeof this.prisma.deviceHeartbeat?.updateMany === 'function') {
        void this.prisma.deviceHeartbeat.updateMany({
          where: { deviceId: boundDevice.id },
          data: { tcpConnected: false },
        }).catch(() => undefined);
      }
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
      const auth = await this.resolveAuthorizedDevice(packet.deviceImei);
      if (!auth.ok) {
        this.metrics.authFailures += 1;
        if (auth.reason === 'AMBIGUOUS_IMEI_OWNERSHIP') {
          this.logger.warn(`Refused packet for ambiguous cross-tenant IMEI ${maskImei(packet.deviceImei)}`);
        }
        return { accepted: false, reason: auth.reason };
      }
      const device = auth.device;

      // Always refresh lastCommunicationAt on valid frame (even heartbeat / invalid GPS!)
      await this.prisma.gpsDevice.update({
        where: { id: device.id },
        data: { lastCommunicationAt: packet.serverReceivedAt, isOnline: true },
      });

      const outcome = this.reliability.evaluate(packet, device.lastPositionAt ?? null);
      if (!outcome.accepted) {
        if (outcome.reason === 'DUPLICATE') this.metrics.duplicatesDropped += 1;
        else this.metrics.packetsInvalid += 1;
        return outcome;
      }

      this.metrics.packetsValid += 1;
      if (outcome.isOutOfOrder) this.metrics.outOfOrderAccepted += 1;

      const isFix =
        packet.packetType === 'POSITION' &&
        packet.gpsValid !== false &&
        typeof packet.latitude === 'number' &&
        typeof packet.longitude === 'number';
      await this.touchHeartbeat({
        tenantId: device.tenantId,
        deviceId: device.id,
        now: packet.serverReceivedAt,
        tcpConnected: this.liveSockets.has(packet.deviceImei),
        connectionState: isFix ? 'ONLINE' : packet.packetType === 'LOGIN' ? 'AUTHENTICATED' : 'CONNECTED',
        packetType: packet.packetType,
        gpsValid: packet.gpsValid,
        lat: packet.latitude,
        lon: packet.longitude,
        speedKmh: packet.speedKmh,
        ignition: packet.ignition,
        gsmSignal: packet.gsmSignal,
        lastError: null,
      });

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
            : typeof packet.attributes?.source === 'string' && packet.attributes.source === 'SIMULATOR'
              ? 'SIMULATOR'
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
          dataSource: ingestionSource === 'SIMULATOR' ? 'SIMULATOR' : 'LIVE',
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
          imei: maskImei(packet.deviceImei),
          registrationNumber: device.registrationNumber ?? undefined,
          source: ingestionSource,
          dataSource: ingestionSource === 'SIMULATOR' ? 'SIMULATOR' : 'LIVE',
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
    return this.adapterRegistry.listRegisteredDecoders().map((d) => ({
      name: d.key,
      aliases: d.aliases,
      version: d.packetFormat,
      transport: d.transport,
      defaultPort: d.defaultPublicPort,
      models: d.supportedModels,
      status: d.engine === 'NATIVE' ? 'NATIVE_ADAPTER' : 'HYBRID_EXTERNAL',
    }));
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

  @Roles('SUPER_ADMIN')
  @Get('outbox/dlq')
  outboxDlq(
    @Query('tenantId') tenantId?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.outboxWorker.getDeadLetters({
      tenantId: tenantId?.trim() || undefined,
      status: status?.trim() || 'FAILED',
      page: page ? Number(page) : 1,
      pageSize: pageSize ? Number(pageSize) : 25,
    });
  }

  @Roles('SUPER_ADMIN')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('outbox/:id/replay')
  async replaySingleOutbox(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser | null,
  ) {
    const res = await this.outboxWorker.replayEventById(id, user?.email ?? 'operator');
    if (!res.found) {
      throw new NotFoundException(`Outbox event '${id}' not found.`);
    }
    return res;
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
  providers: [ProtocolAdapterRegistry, GatewayService, OutboxWorkerService],
  exports: [ProtocolAdapterRegistry, GatewayService, OutboxWorkerService],
})
export class GatewayModule {}
