import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { assertNonEmptyString, assertOptionalString, parsePagination } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface PlaybackPoint {
  id: string;
  lat: number;
  lon: number;
  speedKmh: number;
  course: number;
  altitude: number;
  ignition: boolean;
  valid: boolean;
  fixTime: string;
  dataSource: string;
  attributes: unknown;
}

export function analyzePlaybackPoints(
  rows: PlaybackPoint[],
  speedLimitKmh = 100,
  maxGapMin = 30,
) {
  // Filter invalid coordinates so artificial spikes or (0,0) null-island lines are never drawn
  const clean = rows.filter(
    (p) =>
      p.valid !== false &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lon) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lon) <= 180 &&
      !(p.lat === 0 && p.lon === 0),
  );

  const segments: Array<Array<[number, number]>> = [];
  const stops: Array<{ lat: number; lon: number; startAt: string; endAt: string; durationMin: number }> = [];
  const idles: Array<{ lat: number; lon: number; startAt: string; endAt: string; durationMin: number }> = [];
  const speedViolations: Array<{ lat: number; lon: number; speedKmh: number; at: string }> = [];
  let gapsCount = 0;
  let totalDistanceKm = 0;
  let drivingSec = 0;
  let stopSec = 0;
  let idleSec = 0;
  let maxSpeedKmh = 0;
  let speedSum = 0;
  let speedCount = 0;

  let curSegment: Array<[number, number]> = [];
  let activeStop: { lat: number; lon: number; startMs: number; endMs: number } | null = null;
  let activeIdle: { lat: number; lon: number; startMs: number; endMs: number } | null = null;

  const flushStop = () => {
    if (activeStop && activeStop.endMs - activeStop.startMs >= 60_000) {
      stops.push({
        lat: activeStop.lat,
        lon: activeStop.lon,
        startAt: new Date(activeStop.startMs).toISOString(),
        endAt: new Date(activeStop.endMs).toISOString(),
        durationMin: Number(((activeStop.endMs - activeStop.startMs) / 60_000).toFixed(1)),
      });
    }
    activeStop = null;
  };
  const flushIdle = () => {
    if (activeIdle && activeIdle.endMs - activeIdle.startMs >= 60_000) {
      idles.push({
        lat: activeIdle.lat,
        lon: activeIdle.lon,
        startAt: new Date(activeIdle.startMs).toISOString(),
        endAt: new Date(activeIdle.endMs).toISOString(),
        durationMin: Number(((activeIdle.endMs - activeIdle.startMs) / 60_000).toFixed(1)),
      });
    }
    activeIdle = null;
  };

  for (let i = 0; i < clean.length; i++) {
    const p = clean[i];
    const ms = new Date(p.fixTime).getTime();
    if (p.speedKmh > maxSpeedKmh) maxSpeedKmh = p.speedKmh;
    if (p.speedKmh > 0) {
      speedSum += p.speedKmh;
      speedCount += 1;
    }
    if (p.speedKmh > speedLimitKmh) {
      speedViolations.push({ lat: p.lat, lon: p.lon, speedKmh: p.speedKmh, at: p.fixTime });
    }

    if (i === 0) {
      curSegment.push([p.lon, p.lat]);
      continue;
    }
    const prev = clean[i - 1];
    const prevMs = new Date(prev.fixTime).getTime();
    const dtSec = Math.max(0, (ms - prevMs) / 1000);
    const gapExceeded = dtSec > maxGapMin * 60;

    if (gapExceeded) {
      gapsCount += 1;
      flushStop();
      flushIdle();
      if (curSegment.length >= 2) segments.push(curSegment);
      curSegment = [[p.lon, p.lat]];
      continue;
    }

    const segDist = haversineKm(prev.lat, prev.lon, p.lat, p.lon);
    // Ignore implausible teleport jumps (> 250 km/h implied speed)
    if (dtSec > 0 && (segDist / (dtSec / 3600)) <= 250) {
      totalDistanceKm += segDist;
    }
    curSegment.push([p.lon, p.lat]);

    if (p.speedKmh >= 2) {
      drivingSec += dtSec;
      flushStop();
      flushIdle();
    } else if (p.ignition) {
      idleSec += dtSec;
      flushStop();
      if (!activeIdle) activeIdle = { lat: p.lat, lon: p.lon, startMs: prevMs, endMs: ms };
      else activeIdle.endMs = ms;
    } else {
      stopSec += dtSec;
      flushIdle();
      if (!activeStop) activeStop = { lat: p.lat, lon: p.lon, startMs: prevMs, endMs: ms };
      else activeStop.endMs = ms;
    }
  }
  flushStop();
  flushIdle();
  if (curSegment.length >= 2) segments.push(curSegment);

  const totalDurationMin =
    clean.length >= 2
      ? Number(((new Date(clean[clean.length - 1].fixTime).getTime() - new Date(clean[0].fixTime).getTime()) / 60_000).toFixed(1))
      : 0;

  return {
    points: clean,
    segments,
    invalidDropped: rows.length - clean.length,
    gapsCount,
    stops,
    idles,
    speedViolations,
    summary: {
      totalPoints: clean.length,
      totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
      totalDurationMin,
      drivingDurationMin: Number((drivingSec / 60).toFixed(1)),
      stopDurationMin: Number((stopSec / 60).toFixed(1)),
      idleDurationMin: Number((idleSec / 60).toFixed(1)),
      avgSpeedKmh: speedCount > 0 ? Number((speedSum / speedCount).toFixed(1)) : 0,
      maxSpeedKmh: Number(maxSpeedKmh.toFixed(1)),
      startPoint: clean[0] ? { lat: clean[0].lat, lon: clean[0].lon, at: clean[0].fixTime } : null,
      endPoint: clean[clean.length - 1] ? { lat: clean[clean.length - 1].lat, lon: clean[clean.length - 1].lon, at: clean[clean.length - 1].fixTime } : null,
    },
  };
}

@Controller('api/trips')
export class TripsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('driverId') driverId?: string,
    @Query('classification') classification?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
    const fromDate = fromRaw ? new Date(fromRaw) : null;
    const toDate = toRaw ? new Date(toRaw) : null;
    if ((fromDate && Number.isNaN(fromDate.getTime())) || (toDate && Number.isNaN(toDate.getTime()))) {
      throw new BadRequestException('Invalid trip date filter.');
    }
    const where = {
      tenantId,
      deletedAt: null,
      ...(vehicleId ? { vehicleId } : {}),
      ...(driverId ? { driverId } : {}),
      ...(classification ? { classification: classification.toUpperCase() } : {}),
      ...(fromDate || toDate
        ? {
            startAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };
    const [total, trips, agg] = await Promise.all([
      this.prisma.trip.count({ where }),
      this.prisma.trip.findMany({
        where,
        include: {
          vehicle: { select: { registrationNumber: true, name: true } },
          driver: { select: { name: true } },
        },
        orderBy: { startAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.trip.aggregate({
        where,
        _sum: { distanceKm: true, idleMin: true },
        _avg: { avgSpeed: true },
      }),
    ]);
    return {
      tenantId,
      page,
      pageSize,
      total,
      summary: {
        totalDistanceKm: Number((agg._sum.distanceKm ?? 0).toFixed(1)),
        totalIdleMin: Math.round(agg._sum.idleMin ?? 0),
        avgSpeedKmh: Number((agg._avg.avgSpeed ?? 0).toFixed(1)),
      },
      trips,
    };
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId?: string;
      driverId?: string;
      startAddress?: string;
      endAddress?: string;
      distanceKm?: number;
      classification?: string;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const vehicleId = assertNonEmptyString(body.vehicleId, 'vehicleId', 128);
    const vehicle = await this.prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId, deletedAt: null } });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const trip = await this.prisma.trip.create({
      data: {
        tenantId,
        code: `TRP-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: vehicle.id,
        driverId: body.driverId || null,
        startAt: new Date(),
        endAt: new Date(Date.now() + 3_600_000),
        startAddress: assertOptionalString(body.startAddress, 'startAddress', 200) ?? 'Sydney Depot',
        endAddress: assertOptionalString(body.endAddress, 'endAddress', 200) ?? 'Destination TBD',
        startLat: vehicle.lastLatitude ?? -33.8688,
        startLon: vehicle.lastLongitude ?? 151.2093,
        endLat: vehicle.lastLatitude ?? -33.8688,
        endLon: vehicle.lastLongitude ?? 151.2093,
        distanceKm: Number(body.distanceKm ?? 0),
        maxSpeed: 0,
        avgSpeed: 0,
        idleMin: 0,
        classification: (body.classification ?? 'PLANNED').toUpperCase(),
      },
    });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-operator@fleetpulse.local', action: 'TRIP_CREATED', entity: 'Trip', entityId: trip.id },
    });
    return trip;
  }

  @Get('playback')
  async playback(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('from') fromRaw?: string,
    @Query('to') toRaw?: string,
    @Query('speedLimitKmh') speedLimitRaw?: string,
    @Query('maxGapMin') maxGapRaw?: string,
  ) {
    if (!vehicleId?.trim()) {
      throw new BadRequestException('vehicleId is required for playback.');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: vehicleId.trim(), tenantId, deletedAt: null },
      select: { id: true, registrationNumber: true, name: true, branchName: true, companyName: true },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const to = toRaw ? new Date(toRaw) : new Date();
    const from = fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 24 * 3_600_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
      throw new BadRequestException('Invalid playback date range.');
    }

    const speedLimit = Math.min(200, Math.max(20, Number(speedLimitRaw ?? 100) || 100));
    const maxGap = Math.min(240, Math.max(5, Number(maxGapRaw ?? 30) || 30));

    const positions = await this.prisma.position.findMany({
      where: { tenantId, vehicleId: vehicle.id, fixTime: { gte: from, lte: to } },
      orderBy: { fixTime: 'asc' },
      take: 5000,
    });

    const mapped: PlaybackPoint[] = positions.map((p) => ({
      id: p.id,
      lat: p.latitude,
      lon: p.longitude,
      speedKmh: p.speedKmh,
      course: p.course,
      altitude: p.altitude,
      ignition: p.ignition,
      valid: p.valid,
      fixTime: p.fixTime.toISOString(),
      dataSource: p.dataSource,
      attributes: p.attributes,
    }));

    return {
      tenantId,
      vehicle,
      range: { from: from.toISOString(), to: to.toISOString() },
      speedLimitKmh: speedLimit,
      maxGapMin: maxGap,
      truncated: positions.length === 5000,
      ...analyzePlaybackPoints(mapped, speedLimit, maxGap),
    };
  }

  @Get(':id')
  async detail(@TenantId() tenantId: string, @Param('id') id: string) {
    const trip = await this.prisma.trip.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true, branchName: true } },
        driver: { select: { id: true, name: true, phone: true } },
      },
    });
    if (!trip) throw new NotFoundException('Trip not found.');
    return trip;
  }

  @Patch(':id/status')
  async updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { classification?: string },
  ) {
    const trip = await this.prisma.trip.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!trip) throw new NotFoundException('Trip not found.');
    const next = String(body.classification ?? 'COMPLETED').toUpperCase();
    return this.prisma.trip.update({
      where: { id: trip.id },
      data: { classification: next, ...(next === 'COMPLETED' ? { endAt: new Date() } : {}) },
    });
  }
}

@Module({ controllers: [TripsController] })
export class TripsModule {}
