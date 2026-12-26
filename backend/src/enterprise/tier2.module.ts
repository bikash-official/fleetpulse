import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TenantId } from '../common/tenant.decorator.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const VIDEOS_ROOT = resolve(import.meta.dirname, '../../videos');

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function tryFfmpegThumbnail(inputPath: string, thumbPath: string): Promise<boolean> {
  return new Promise((resolvePromise) => {
    try {
      const proc = spawn('ffmpeg', ['-y', '-i', inputPath, '-ss', '00:00:01', '-vframes', '1', thumbPath]);
      proc.on('error', () => resolvePromise(false));
      proc.on('close', (code) => resolvePromise(code === 0));
    } catch {
      resolvePromise(false);
    }
  });
}

@Controller('api/video')
export class VideoController {
  constructor(private readonly prisma: PrismaService) {
    if (!existsSync(VIDEOS_ROOT)) mkdirSync(VIDEOS_ROOT, { recursive: true });
  }

  @Get('devices')
  listDevices(@TenantId() tenantId: string) {
    return this.prisma.dashcamDevice.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('events')
  listEvents(@TenantId() tenantId: string) {
    return this.prisma.videoEvent.findMany({
      where: { tenantId },
      include: {
        dashcam: {
          select: {
            serial: true,
            type: true,
            vehicle: { select: { registrationNumber: true } },
          },
        },
      },
      orderBy: { startAt: 'desc' },
      take: 60,
    });
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadClip(
    @TenantId() tenantId: string,
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
    @Body() body: { dashcamId?: string; type?: string },
  ) {
    const cam = body.dashcamId
      ? await this.prisma.dashcamDevice.findFirst({ where: { id: body.dashcamId, tenantId } })
      : await this.prisma.dashcamDevice.findFirst({ where: { tenantId } });
    if (!cam) throw new NotFoundException('Dashcam device not found.');

    const stamp = Date.now();
    const filename = `clip-${stamp}.mp4`;
    const filePath = join(VIDEOS_ROOT, filename);
    writeFileSync(filePath, file?.buffer ?? Buffer.from('FLEETPULSE_MOCK_MP4_PAYLOAD'));
    const thumbPath = join(VIDEOS_ROOT, `thumb-${stamp}.jpg`);
    const thumbGenerated = await tryFfmpegThumbnail(filePath, thumbPath);

    const now = new Date();
    const ev = await this.prisma.videoEvent.create({
      data: {
        tenantId,
        dashcamId: cam.id,
        type: (body.type ?? 'HARSH_BRAKE').toUpperCase(),
        startAt: new Date(now.getTime() - 30000),
        endAt: now,
        videoUrl: `/videos/${filename}`,
        thumbnailUrl: thumbGenerated ? `/videos/thumb-${stamp}.jpg` : null,
        aiConfidence: 0.91,
      },
    });
    return { event: ev, ffmpegThumbnailGenerated: thumbGenerated };
  }

  @Post('webhook')
  async vendorWebhook(
    @TenantId() tenantId: string,
    @Body() body: { serial?: string; eventType?: string; confidence?: number },
  ) {
    const cam = body.serial
      ? await this.prisma.dashcamDevice.findFirst({ where: { tenantId, serial: body.serial } })
      : await this.prisma.dashcamDevice.findFirst({ where: { tenantId } });
    if (!cam) throw new NotFoundException('Dashcam device not found.');
    const now = new Date();
    const event = await this.prisma.videoEvent.create({
      data: {
        tenantId,
        dashcamId: cam.id,
        type: (body.eventType ?? 'COLLISION').toUpperCase(),
        startAt: new Date(now.getTime() - 15000),
        endAt: now,
        aiConfidence: Number(body.confidence ?? 0.94),
      },
    });
    await this.prisma.alert.create({
      data: {
        tenantId,
        code: `ALT-VID-${randomBytes(3).toString('hex').toUpperCase()}`,
        vehicleId: cam.vehicleId,
        type: `VIDEO_${event.type}`,
        priority: 'HIGH',
        severity: 'CRITICAL',
        message: `AI Dashcam event (${event.type}, conf ${Math.round(event.aiConfidence * 100)}%) on ${cam.serial}.`,
      },
    });
    return { accepted: true, event };
  }

  @Post('events/:id/review')
  reviewEvent(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.prisma.videoEvent.updateMany({
      where: { id, tenantId },
      data: { reviewedBy: 'ops@fleetpulse.com.au', reviewedAt: new Date() },
    });
  }
}

@Controller('api/shipments')
export class ShipmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('customers')
  listCustomers(@TenantId() tenantId: string) {
    return this.prisma.customer.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.shipment.findMany({
      where: { tenantId },
      include: {
        customer: { select: { name: true, email: true } },
        vehicle: { select: { registrationNumber: true, lastLatitude: true, lastLongitude: true } },
        driver: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get(':id')
  async getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    const s = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      include: {
        customer: true,
        vehicle: { select: { registrationNumber: true, lastLatitude: true, lastLongitude: true, lastSpeedKmh: true } },
        driver: { select: { name: true, phone: true } },
      },
    });
    if (!s) throw new NotFoundException('Shipment not found.');
    return s;
  }

  @Post(':id/pod')
  async completeDeliveryPod(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { podSignatureUrl?: string; podPhotoUrl?: string; podNote?: string },
  ) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      include: { customer: true },
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    const updated = await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: 'DELIVERED',
        podSignatureUrl: body.podSignatureUrl ?? 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        podPhotoUrl: body.podPhotoUrl ?? null,
        podNote: body.podNote?.trim() || 'Delivered with electronic Proof of Delivery.',
        deliveredAt: new Date(),
      },
    });
    await this.notifications.sendMultiChannel(tenantId, {
      channels: ['EMAIL', 'SMS'],
      emailTo: shipment.customer.email,
      phoneTo: shipment.customer.phone ?? undefined,
      subject: `Your shipment ${shipment.code} has been delivered`,
      message: `ePOD captured at ${new Date().toISOString()}. Note: ${updated.podNote}`,
      template: 'EPOD_DELIVERED',
    });
    return { shipment: updated, customerNotified: true };
  }
}

@Controller('api/routes')
export class RoutesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.plannedRoute.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { registrationNumber: true } },
        driver: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('optimize')
  async optimize(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name?: string;
      stops: Array<{ name: string; lat: number; lon: number }>;
      vehicleId?: string;
      driverId?: string;
    },
  ) {
    if (!Array.isArray(body.stops) || body.stops.length < 2) {
      throw new BadRequestException('At least 2 stops are required.');
    }
    const calcPathKm = (pts: Array<{ lat: number; lon: number }>) => {
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += haversineKm(pts[i - 1], pts[i]) * 1.28; // road factor
      return Number(total.toFixed(1));
    };

    const originalDistanceKm = calcPathKm(body.stops);
    // Greedy nearest-neighbor heuristic starting at stops[0]
    const remaining = body.stops.slice(1);
    const ordered: Array<{ name: string; lat: number; lon: number; etaMin: number }> = [
      { ...body.stops[0], etaMin: 0 },
    ];
    let cumMin = 0;
    while (remaining.length > 0) {
      const curr = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineKm(curr, remaining[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      cumMin += Math.max(8, Math.round((bestDist * 1.28) / 0.72)); // ~43 km/h metro avg
      ordered.push({ ...next, etaMin: cumMin });
    }
    const optimizedDistanceKm = calcPathKm(ordered);
    const fuelSavedPct = originalDistanceKm > 0
      ? Number(Math.max(0, ((originalDistanceKm - optimizedDistanceKm) / originalDistanceKm) * 100).toFixed(1))
      : 0;

    const saved = await this.prisma.plannedRoute.create({
      data: {
        tenantId,
        name: body.name?.trim() || `Optimized Route ${new Date().toISOString().slice(0, 10)}`,
        corridor: 'Sydney Metro',
        vehicleId: body.vehicleId ?? null,
        driverId: body.driverId ?? null,
        stopsJson: body.stops as object,
        optimizedOrderJson: ordered as object,
        originalDistanceKm,
        optimizedDistanceKm,
        fuelSavedPct,
        status: 'DRAFT',
      },
    });
    return { route: saved, orderedStops: ordered, originalDistanceKm, optimizedDistanceKm, fuelSavedPct };
  }

  @Post(':id/dispatch')
  async dispatch(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.plannedRoute.updateMany({
      where: { id, tenantId },
      data: { status: 'DISPATCHED' },
    });
    if (res.count === 0) throw new NotFoundException('Route not found.');
    return { dispatched: true, id };
  }
}

@Module({ controllers: [VideoController, ShipmentsController, RoutesController] })
export class Tier2Module {}
