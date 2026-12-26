import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';

const DOWNLOADS_ROOT = resolve(import.meta.dirname, '../../downloads');

@Injectable()
export class CloudDownloadService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CloudDownloadService.name);
  private queue: Queue<{ requestId: string; tenantId: string }> | null = null;
  private worker: Worker<{ requestId: string; tenantId: string }> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    if (!existsSync(DOWNLOADS_ROOT)) {
      mkdirSync(DOWNLOADS_ROOT, { recursive: true });
    }
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test' || !this.redis.isAvailable()) return;
    try {
      const connection = this.redis.getConnectionOptions();
      this.queue = new Queue('fleetpulse-downloads', { connection });
      this.worker = new Worker(
        'fleetpulse-downloads',
        async (job) => {
          await this.processRequest(job.data.tenantId, job.data.requestId);
        },
        { connection, concurrency: 2 },
      );
      this.worker.on('error', (err) => this.logger.warn(`Download worker error: ${err.message}`));
    } catch (err) {
      this.logger.warn(
        `BullMQ download queue disabled: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close().catch(() => undefined);
    await this.queue?.close().catch(() => undefined);
  }

  list(tenantId: string) {
    return this.prisma.downloadRequest.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async create(
    tenantId: string,
    dto: {
      company: string;
      branch: string;
      plateNo: string;
      channelNo?: number;
      task?: string;
      startAt: string;
      endAt: string;
      requestedBy?: string;
    },
  ) {
    if (!dto.plateNo?.trim() || !dto.startAt || !dto.endAt) {
      throw new BadRequestException('plateNo, startAt, and endAt are required.');
    }
    const code = `DL-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    const created = await this.prisma.downloadRequest.create({
      data: {
        tenantId,
        code,
        company: dto.company || 'FleetPulse Logistics Pty Ltd',
        branch: dto.branch || 'Sydney Metro Hub',
        plateNo: dto.plateNo.trim().toUpperCase(),
        channelNo: Number(dto.channelNo ?? 1),
        task: (dto.task ?? 'TELEMETRY').toUpperCase(),
        startAt: new Date(dto.startAt),
        endAt: new Date(dto.endAt),
        requestedBy: dto.requestedBy ?? 'admin@fleetpulse.com.au',
        status: 'PENDING',
      },
    });

    if (this.queue) {
      await this.queue.add(
        'generate',
        { requestId: created.id, tenantId },
        { delay: 400, removeOnComplete: 50, removeOnFail: 20 },
      );
    } else {
      void this.processRequest(tenantId, created.id);
    }

    return created;
  }

  async processRequest(tenantId: string, requestId: string) {
    const req = await this.prisma.downloadRequest.findFirst({
      where: { id: requestId, tenantId, deletedAt: null },
    });
    if (!req) return;

    await this.prisma.downloadRequest.update({
      where: { id: req.id },
      data: { status: 'PROCESSING' },
    });

    try {
      const payload = JSON.stringify(
        {
          fleetPulseExport: true,
          code: req.code,
          tenantId,
          plateNo: req.plateNo,
          company: req.company,
          branch: req.branch,
          channelNo: req.channelNo,
          task: req.task,
          window: { startAt: req.startAt.toISOString(), endAt: req.endAt.toISOString() },
          generatedAt: new Date().toISOString(),
          note: 'Local S3-compatible mock archive stored in ap-southeast-2 workspace.',
        },
        null,
        2,
      );
      const safeFile = `${req.code.replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
      const fullPath = join(DOWNLOADS_ROOT, safeFile);
      writeFileSync(fullPath, payload, 'utf8');

      await this.prisma.downloadRequest.update({
        where: { id: req.id },
        data: {
          status: 'COMPLETED',
          fileUrl: `/api/cloud-downloads/${req.id}/file`,
          fileSizeBytes: Buffer.byteLength(payload, 'utf8'),
        },
      });
    } catch (err) {
      await this.prisma.downloadRequest.update({
        where: { id: req.id },
        data: {
          status: 'FAILED',
          errorMessage: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  async getFile(tenantId: string, id: string): Promise<{ filename: string; content: Buffer }> {
    const req = await this.prisma.downloadRequest.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!req) throw new NotFoundException('Download request not found.');
    const safeFile = `${req.code.replace(/[^a-zA-Z0-9_-]/g, '')}.json`;
    const fullPath = join(DOWNLOADS_ROOT, safeFile);
    if (!existsSync(fullPath)) {
      const fallback = JSON.stringify(
        {
          code: req.code,
          plateNo: req.plateNo,
          task: req.task,
          status: req.status,
          generatedAt: new Date().toISOString(),
        },
        null,
        2,
      );
      writeFileSync(fullPath, fallback, 'utf8');
    }
    return { filename: safeFile, content: readFileSync(fullPath) };
  }

  async remove(tenantId: string, id: string) {
    await this.prisma.downloadRequest.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, id };
  }
}
