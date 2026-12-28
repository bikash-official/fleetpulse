import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  Post,
} from '@nestjs/common';
import net from 'node:net';
import { Roles } from '../auth/jwt-auth.guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import {
  buildConcoxGt06LocationFrame,
  buildConcoxGt06LoginFrame,
} from '../gateway/concox-gt06.adapter.js';
import {
  buildTeltonikaCodec8Frame,
  buildTeltonikaImeiPacket,
} from '../gateway/protocol-adapter.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface SimWaypoint {
  lat: number;
  lon: number;
  speedKmh: number;
}

interface ActiveSimulation {
  id: string;
  tenantId: string;
  imei: string;
  protocol: 'teltonika' | 'gt06' | 'concox' | 'osmand';
  host: string;
  port: number;
  intervalSec: number;
  waypoints: SimWaypoint[];
  cursor: number;
  sentCount: number;
  failedCount: number;
  startedAt: string;
  lastSentAt: string | null;
  lastEvent: string | null;
  timer: NodeJS.Timeout;
}

function assertSimulatorAllowed(): void {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_SIMULATOR !== 'true') {
    throw new ForbiddenException('GPS simulator is disabled in production.');
  }
}

function parseGpxWaypoints(gpxXml?: string): SimWaypoint[] {
  if (!gpxXml) return [];
  const matches = Array.from(gpxXml.matchAll(/lat="(-?\d+(?:\.\d+)?)"\s+lon="(-?\d+(?:\.\d+)?)"/g));
  return matches.slice(0, 200).map((m) => ({
    lat: Number(m[1]),
    lon: Number(m[2]),
    speedKmh: 48,
  }));
}

function generateSydneyLoop(count = 20): SimWaypoint[] {
  const baseLat = -33.8688;
  const baseLon = 151.2093;
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    return {
      lat: Number((baseLat + Math.sin(angle) * 0.015).toFixed(6)),
      lon: Number((baseLon + Math.cos(angle) * 0.02).toFixed(6)),
      speedKmh: Math.round(35 + Math.abs(Math.sin(angle)) * 45),
    };
  });
}

@Injectable()
export class GpsSimulatorService implements OnModuleDestroy {
  private readonly logger = new Logger(GpsSimulatorService.name);
  private readonly active = new Map<string, ActiveSimulation>();

  constructor(private readonly prisma: PrismaService) {}

  onModuleDestroy(): void {
    for (const sim of this.active.values()) {
      clearInterval(sim.timer);
    }
    this.active.clear();
  }

  private sendTeltonika(sim: ActiveSimulation, pt: SimWaypoint): Promise<void> {
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: sim.host, port: sim.port });
      sock.setTimeout(3000, () => {
        sock.destroy();
        reject(new Error('Teltonika TCP timeout'));
      });
      let phase: 'imei' | 'avl' = 'imei';
      sock.on('connect', () => {
        sock.write(buildTeltonikaImeiPacket(sim.imei));
      });
      sock.on('data', () => {
        if (phase === 'imei') {
          phase = 'avl';
          sock.write(
            buildTeltonikaCodec8Frame({
              lat: pt.lat,
              lon: pt.lon,
              speedKmh: pt.speedKmh,
              ignition: true,
              externalPowerMv: 13800,
              batteryMv: 4050,
            }),
          );
        } else {
          sock.end();
          resolve();
        }
      });
      sock.on('error', reject);
    });
  }

  private sendConcox(sim: ActiveSimulation, pt: SimWaypoint): Promise<void> {
    return new Promise((resolve, reject) => {
      const sock = net.createConnection({ host: sim.host, port: sim.port });
      sock.setTimeout(3000, () => {
        sock.destroy();
        reject(new Error('Concox TCP timeout'));
      });
      sock.on('connect', () => {
        sock.write(buildConcoxGt06LoginFrame(sim.imei, 1));
        setTimeout(() => {
          sock.write(buildConcoxGt06LocationFrame({ lat: pt.lat, lon: pt.lon, speedKmh: pt.speedKmh, serial: 2 }));
          sock.end();
          resolve();
        }, 120);
      });
      sock.on('error', reject);
    });
  }

  private async sendOsmAnd(sim: ActiveSimulation, pt: SimWaypoint, alarm?: string): Promise<void> {
    const params = new URLSearchParams({
      id: sim.imei,
      lat: String(pt.lat),
      lon: String(pt.lon),
      speed: String(Number((pt.speedKmh / 1.852).toFixed(2))),
      bearing: '90',
      ignition: 'true',
      timestamp: String(Math.floor(Date.now() / 1000)),
      ...(alarm ? { alarm } : {}),
    });
    const url = `http://${sim.host}:${sim.port}/?${params.toString()}`;
    const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`OsmAnd ingest HTTP ${res.status}`);
  }

  private async tick(sim: ActiveSimulation, alarm?: string): Promise<void> {
    const pt = sim.waypoints[sim.cursor % sim.waypoints.length];
    sim.cursor += 1;
    try {
      if (sim.protocol === 'teltonika') await this.sendTeltonika(sim, pt);
      else if (sim.protocol === 'gt06' || sim.protocol === 'concox') await this.sendConcox(sim, pt);
      else await this.sendOsmAnd(sim, pt, alarm);
      sim.sentCount += 1;
      sim.lastSentAt = new Date().toISOString();
      sim.lastEvent = alarm ?? `POSITION (${pt.lat}, ${pt.lon}) @ ${pt.speedKmh} km/h`;
    } catch (err) {
      sim.failedCount += 1;
      sim.lastEvent = `ERR: ${err instanceof Error ? err.message : String(err)}`;
      this.logger.warn(`[SIMULATOR] ${sim.imei} (${sim.protocol}:${sim.port}) send failed: ${sim.lastEvent}`);
    }
  }

  start(
    tenantId: string,
    dto: { imei?: string; protocol?: string; host?: string; port?: number; intervalSec?: number; gpxXml?: string },
  ) {
    assertSimulatorAllowed();
    const imei = String(dto.imei ?? '').replace(/\D/g, '');
    if (!/^\d{14,16}$/.test(imei)) {
      throw new BadRequestException('Valid 14–16 digit IMEI is required.');
    }
    const rawProto = (dto.protocol ?? 'osmand').toLowerCase();
    const protocol = (rawProto === 'concox' ? 'gt06' : rawProto) as 'teltonika' | 'gt06' | 'osmand';
    if (!['teltonika', 'gt06', 'osmand'].includes(protocol)) {
      throw new BadRequestException('protocol must be teltonika, gt06 (alias concox), or osmand.');
    }
    const intervalSec = [10, 30, 60].includes(Number(dto.intervalSec)) ? Number(dto.intervalSec) : 10;
    const defaultPort = protocol === 'teltonika' ? 5027 : protocol === 'gt06' ? 5023 : 5055;
    const host = dto.host?.trim() || '127.0.0.1';
    const port = Number(dto.port ?? defaultPort);

    const existing = this.active.get(imei);
    if (existing) {
      clearInterval(existing.timer);
      this.active.delete(imei);
    }

    const parsed = parseGpxWaypoints(dto.gpxXml);
    const waypoints = parsed.length >= 2 ? parsed : generateSydneyLoop(20);
    const sim: ActiveSimulation = {
      id: `sim_${imei}_${Date.now()}`,
      tenantId,
      imei,
      protocol,
      host,
      port,
      intervalSec,
      waypoints,
      cursor: 0,
      sentCount: 0,
      failedCount: 0,
      startedAt: new Date().toISOString(),
      lastSentAt: null,
      lastEvent: 'STARTED',
      timer: setInterval(() => {
        void this.tick(sim);
      }, intervalSec * 1000),
    };
    this.active.set(imei, sim);
    void this.tick(sim);

    return {
      source: 'SIMULATOR_ONLY',
      warning: 'Synthetic simulation does NOT verify physical GPS hardware or carrier APN connectivity.',
      ...this.serialize(sim),
    };
  }

  stop(imei: string) {
    assertSimulatorAllowed();
    const clean = imei.replace(/\D/g, '');
    const sim = this.active.get(clean);
    if (!sim) return { stopped: false, imei: clean };
    clearInterval(sim.timer);
    this.active.delete(clean);
    return { stopped: true, imei: clean, sentCount: sim.sentCount, failedCount: sim.failedCount };
  }

  listActive(tenantId: string) {
    assertSimulatorAllowed();
    return Array.from(this.active.values())
      .filter((s) => s.tenantId === tenantId)
      .map((s) => this.serialize(s));
  }

  async runScenario(
    tenantId: string,
    dto: { imei?: string; scenario?: string },
  ) {
    assertSimulatorAllowed();
    const scenario = String(dto.scenario ?? '').toLowerCase();
    if (!['harsh_brake', 'overspeed', 'sos', 'geofence_breach'].includes(scenario)) {
      throw new BadRequestException('scenario must be harsh_brake, overspeed, sos, or geofence_breach.');
    }
    const cleanImei = String(dto.imei ?? '864210060000001').replace(/\D/g, '');
    const dev = await this.prisma.gpsDevice.findFirst({ where: { tenantId, imei: cleanImei } });

    const labelMap: Record<string, { type: string; priority: 'HIGH' | 'MEDIUM'; message: string }> = {
      harsh_brake: { type: 'HARSH_BRAKE', priority: 'MEDIUM', message: `[SIMULATOR] Harsh braking (-11.2 km/h/s) on ${cleanImei}` },
      overspeed: { type: 'OVERSPEED', priority: 'HIGH', message: `[SIMULATOR] Overspeed 128 km/h in 100 km/h zone on ${cleanImei}` },
      sos: { type: 'SOS', priority: 'HIGH', message: `[SIMULATOR] Panic / SOS button pressed on ${cleanImei}` },
      geofence_breach: { type: 'GEOFENCE_OUT', priority: 'HIGH', message: `[SIMULATOR] Geofence exit breach on ${cleanImei}` },
    };
    const meta = labelMap[scenario];

    let alertId: string | null = null;
    if (dev?.vehicleId) {
      const alert = await this.prisma.alert.create({
        data: {
          tenantId,
          code: `SIM_${meta.type}`,
          vehicleId: dev.vehicleId,
          type: meta.type,
          severity: meta.priority === 'HIGH' ? 'CRITICAL' : 'WARNING',
          priority: meta.priority,
          message: meta.message,
        },
      });
      alertId = alert.id;
    }

    return {
      source: 'SIMULATOR_ONLY',
      scenario,
      imei: cleanImei,
      alertId,
      message: meta.message,
      triggeredAt: new Date().toISOString(),
    };
  }

  private serialize(sim: ActiveSimulation) {
    return {
      id: sim.id,
      imei: sim.imei,
      protocol: sim.protocol,
      host: sim.host,
      port: sim.port,
      intervalSec: sim.intervalSec,
      waypointCount: sim.waypoints.length,
      sentCount: sim.sentCount,
      failedCount: sim.failedCount,
      startedAt: sim.startedAt,
      lastSentAt: sim.lastSentAt,
      lastEvent: sim.lastEvent,
    };
  }
}

@Roles('SUPER_ADMIN')
@Controller('api/simulator')
export class GpsSimulatorController {
  constructor(private readonly service: GpsSimulatorService) {}

  @Post('start')
  start(
    @TenantId() tenantId: string,
    @Body() body: { imei?: string; protocol?: string; host?: string; port?: number; intervalSec?: number; gpxXml?: string },
  ) {
    return this.service.start(tenantId, body);
  }

  @Post('stop')
  stop(@Body() body: { imei?: string }) {
    return this.service.stop(String(body.imei ?? ''));
  }

  @Get('active')
  active(@TenantId() tenantId: string) {
    return {
      devOnly: true,
      simulations: this.service.listActive(tenantId),
    };
  }

  @Post('scenario')
  scenario(@TenantId() tenantId: string, @Body() body: { imei?: string; scenario?: string }) {
    return this.service.runScenario(tenantId, body);
  }
}

@Module({
  controllers: [GpsSimulatorController],
  providers: [GpsSimulatorService],
  exports: [GpsSimulatorService],
})
export class GpsSimulatorModule {}
