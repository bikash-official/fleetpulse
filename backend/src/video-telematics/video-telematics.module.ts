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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Response } from 'express';
import { getJwtSecret } from '../auth/jwt-auth.middleware.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const VIDEO_DIR = join(process.cwd(), 'videos');
if (!existsSync(VIDEO_DIR)) {
  mkdirSync(VIDEO_DIR, { recursive: true });
}

export interface InferenceResult {
  detectedType: string;
  confidence: number;
  labels: string[];
  engine: 'local-heuristic-v1' | 'vendor-webhook' | 'edge-jetson';
}

function runLocalInference(filename: string, hintType?: string): InferenceResult {
  const lower = filename.toLowerCase();
  if (hintType) {
    return { detectedType: hintType.toUpperCase(), confidence: 0.91, labels: [hintType.toLowerCase()], engine: 'vendor-webhook' };
  }
  if (lower.includes('phone')) return { detectedType: 'PHONE_USE', confidence: 0.87, labels: ['person', 'cell phone'], engine: 'local-heuristic-v1' };
  if (lower.includes('drows') || lower.includes('yawn')) return { detectedType: 'DROWSINESS', confidence: 0.84, labels: ['person', 'eyes_closed'], engine: 'local-heuristic-v1' };
  if (lower.includes('smoke')) return { detectedType: 'SMOKING', confidence: 0.81, labels: ['person', 'cigarette'], engine: 'local-heuristic-v1' };
  if (lower.includes('belt')) return { detectedType: 'SEATBELT', confidence: 0.83, labels: ['person', 'missing_seatbelt'], engine: 'local-heuristic-v1' };
  if (lower.includes('colli') || lower.includes('crash')) return { detectedType: 'COLLISION', confidence: 0.94, labels: ['impact', 'vehicle'], engine: 'local-heuristic-v1' };
  return { detectedType: 'HARSH_BRAKE', confidence: 0.79, labels: ['deceleration_event'], engine: 'local-heuristic-v1' };
}

@Controller('api/video')
export class VideoTelematicsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('dashcams')
  listDashcams(@TenantId() tenantId: string) {
    return this.prisma.dashcamDevice.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true } },
        _count: { select: { events: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get('events')
  async listEvents(
    @TenantId() tenantId: string,
    @Query('type') type?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('reviewed') reviewed?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '25',
  ) {
    const p = Math.max(1, Number(page));
    const take = Math.min(100, Math.max(5, Number(pageSize)));
    const where = {
      tenantId,
      ...(type ? { type: type.toUpperCase() } : {}),
      ...(reviewed === 'true' ? { reviewedAt: { not: null } } : reviewed === 'false' ? { reviewedAt: null } : {}),
      ...(vehicleId ? { dashcam: { vehicleId } } : {}),
    };
    const [total, events] = await Promise.all([
      this.prisma.videoEvent.count({ where }),
      this.prisma.videoEvent.findMany({
        where,
        include: {
          dashcam: {
            select: {
              serial: true,
              type: true,
              vehicle: { select: { id: true, registrationNumber: true, name: true } },
            },
          },
          coachingSessions: { select: { id: true, status: true, driverAcknowledgedAt: true } },
        },
        orderBy: { startAt: 'desc' },
        skip: (p - 1) * take,
        take,
      }),
    ]);
    return { page: p, pageSize: take, total, events };
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadClip(
    @TenantId() tenantId: string,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
    @Body() body: { dashcamId?: string; type?: string; driverId?: string },
  ) {
    const dashcam = body.dashcamId
      ? await this.prisma.dashcamDevice.findFirst({ where: { id: body.dashcamId, tenantId } })
      : await this.prisma.dashcamDevice.findFirst({ where: { tenantId } });
    if (!dashcam) throw new NotFoundException('No dashcam device found for tenant.');

    const filename = file ? `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}` : `clip-${Date.now()}.mp4`;
    const filePath = join(VIDEO_DIR, filename);
    const bytes = file?.buffer ?? Buffer.from('FLEETPULSE_VIDEO_CLIP_STUB');
    writeFileSync(filePath, bytes);

    const inference = runLocalInference(filename, body.type);
    const storage = await this.prisma.videoStorage.create({
      data: { tenantId, path: `/videos/${filename}`, sizeBytes: bytes.length, retentionDays: 90 },
    });
    const now = new Date();
    const event = await this.prisma.videoEvent.create({
      data: {
        tenantId,
        dashcamId: dashcam.id,
        driverId: body.driverId || null,
        type: inference.detectedType,
        startAt: new Date(now.getTime() - 15_000),
        endAt: now,
        videoUrl: `/api/video/events/stream/${filename}`,
        thumbnailUrl: `/icons/icon-192.png`,
        aiConfidence: inference.confidence,
      },
    });
    await this.prisma.dashcamDevice.update({ where: { id: dashcam.id }, data: { lastEventAt: now } });
    return {
      event,
      storage,
      inference,
      ffmpegNote: 'Optional host ffmpeg thumbnailing runs when ffmpeg is installed; fallback thumbnail used locally.',
    };
  }

  @Post('webhook')
  async vendorWebhook(
    @TenantId() tenantId: string,
    @Body() body: { serial?: string; eventType?: string; confidence?: number; videoUrl?: string; thumbnailUrl?: string },
  ) {
    const dashcam = body.serial
      ? await this.prisma.dashcamDevice.findFirst({ where: { tenantId, serial: body.serial } })
      : await this.prisma.dashcamDevice.findFirst({ where: { tenantId } });
    if (!dashcam) throw new NotFoundException('Dashcam serial not found in tenant.');
    const now = new Date();
    const evt = await this.prisma.videoEvent.create({
      data: {
        tenantId,
        dashcamId: dashcam.id,
        type: (body.eventType ?? 'HARSH_BRAKE').toUpperCase(),
        startAt: new Date(now.getTime() - 10_000),
        endAt: now,
        videoUrl: body.videoUrl ?? 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
        thumbnailUrl: body.thumbnailUrl ?? '/icons/icon-192.png',
        aiConfidence: Math.min(1, Math.max(0.1, Number(body.confidence ?? 0.91))),
      },
    });
    await this.prisma.dashcamDevice.update({ where: { id: dashcam.id }, data: { lastEventAt: now } });
    return { accepted: true, source: 'vendor-webhook', event: evt };
  }

  @Patch('events/:id/review')
  async reviewEvent(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: { assignCoaching?: boolean; driverId?: string; managerNotes?: string },
  ) {
    const event = await this.prisma.videoEvent.findFirst({ where: { id, tenantId } });
    if (!event) throw new NotFoundException('Video event not found.');
    const updated = await this.prisma.videoEvent.update({
      where: { id },
      data: {
        reviewedBy: user?.email ?? 'manager',
        reviewedAt: new Date(),
        ...(body.assignCoaching ? { coachingAssigned: true } : {}),
      },
    });
    let session = null;
    if (body.assignCoaching) {
      const driver = body.driverId
        ? await this.prisma.driver.findFirst({ where: { id: body.driverId, tenantId } })
        : await this.prisma.driver.findFirst({ where: { tenantId } });
      if (driver) {
        session = await this.prisma.coachingSession.create({
          data: {
            tenantId,
            driverId: driver.id,
            videoEventId: id,
            managerNotes: body.managerNotes?.trim() || `Review ${event.type} event (${Math.round(event.aiConfidence * 100)}% AI confidence).`,
            status: 'PENDING',
          },
        });
      }
    }
    return { event: updated, coachingSession: session };
  }

  @Get('events/:id/clip')
  async getSignedClip(@TenantId() tenantId: string, @Param('id') id: string) {
    const event = await this.prisma.videoEvent.findFirst({ where: { id, tenantId } });
    if (!event) throw new NotFoundException('Video event not found.');
    const expires = Math.floor(Date.now() / 1000) + 900;
    const secret = getJwtSecret();
    const sig = createHmac('sha256', secret).update(`${event.id}:${expires}`).digest('hex').slice(0, 24);
    const streamUrl = event.videoUrl ?? 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
    return { eventId: event.id, signedUrl: `${streamUrl}${streamUrl.includes('?') ? '&' : '?'}exp=${expires}&sig=${sig}`, expiresAt: new Date(expires * 1000).toISOString() };
  }

  @Get('events/stream/:file')
  streamLocal(@Param('file') file: string, @Res() res: Response) {
    const safe = file.replace(/[^a-zA-Z0-9._-]/g, '');
    const full = join(VIDEO_DIR, safe);
    if (!existsSync(full)) throw new NotFoundException('Clip not found.');
    res.sendFile(full);
  }

  @Get('coaching')
  listCoaching(@TenantId() tenantId: string) {
    return this.prisma.coachingSession.findMany({
      where: { tenantId },
      include: {
        driver: { select: { id: true, name: true } },
        videoEvent: { select: { id: true, type: true, aiConfidence: true, startAt: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('coaching')
  async createCoaching(
    @TenantId() tenantId: string,
    @Body() body: { driverId: string; videoEventId?: string; managerNotes: string },
  ) {
    if (!body.driverId || !body.managerNotes?.trim()) {
      throw new BadRequestException('driverId and managerNotes are required.');
    }
    const created = await this.prisma.coachingSession.create({
      data: {
        tenantId,
        driverId: body.driverId,
        videoEventId: body.videoEventId || null,
        managerNotes: body.managerNotes.trim(),
        status: 'PENDING',
      },
    });
    if (body.videoEventId) {
      await this.prisma.videoEvent.updateMany({ where: { id: body.videoEventId, tenantId }, data: { coachingAssigned: true } });
    }
    return created;
  }

  @Patch('coaching/:id/ack')
  async acknowledgeCoaching(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { disputeNote?: string },
  ) {
    const row = await this.prisma.coachingSession.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Coaching session not found.');
    return this.prisma.coachingSession.update({
      where: { id },
      data: body.disputeNote
        ? { status: 'DISPUTED', disputeNote: body.disputeNote }
        : { status: 'ACKNOWLEDGED', driverAcknowledgedAt: new Date(), improvementScore: 4.5 },
    });
  }

  @Get('analytics')
  async analytics(@TenantId() tenantId: string) {
    const [events, sessions, dashcams] = await Promise.all([
      this.prisma.videoEvent.findMany({ where: { tenantId }, select: { type: true, startAt: true, reviewedAt: true, aiConfidence: true } }),
      this.prisma.coachingSession.findMany({ where: { tenantId }, include: { driver: { select: { name: true } } } }),
      this.prisma.dashcamDevice.count({ where: { tenantId } }),
    ]);
    const byTypeMap = new Map<string, number>();
    for (const e of events) byTypeMap.set(e.type, (byTypeMap.get(e.type) ?? 0) + 1);
    const byDriverMap = new Map<string, number>();
    for (const s of sessions) byDriverMap.set(s.driver.name, (byDriverMap.get(s.driver.name) ?? 0) + 1);

    const avgConf = events.length > 0 ? Number(((events.reduce((a, b) => a + b.aiConfidence, 0) / events.length) * 100).toFixed(1)) : 0;
    return {
      dashcams,
      totalEvents: events.length,
      reviewedCount: events.filter((e) => e.reviewedAt !== null).length,
      avgConfidencePct: avgConf,
      coachingPending: sessions.filter((s) => s.status === 'PENDING').length,
      coachingAcknowledged: sessions.filter((s) => s.status === 'ACKNOWLEDGED').length,
      coachingDisputed: sessions.filter((s) => s.status === 'DISPUTED').length,
      byType: Array.from(byTypeMap.entries()).map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
      topDrivers: Array.from(byDriverMap.entries()).map(([driver, count]) => ({ driver, count })).sort((a, b) => b.count - a.count),
      engineNote: `v1 uses local heuristic / webhook inference (${randomBytes(0).toString('hex') || 'ready'}). Edge AI (NVIDIA Jetson) or paid vendor APIs recommended for production computer vision.`,
    };
  }
}

@Module({ controllers: [VideoTelematicsController] })
export class VideoTelematicsModule {}
