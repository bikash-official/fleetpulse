import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { evaluateNhvrFatigue } from '../common/au-compliance.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ELogService {
  constructor(private readonly prisma: PrismaService) {}

  listEntries(tenantId: string, driverId?: string) {
    return this.prisma.eLogEntry.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(driverId ? { driverId } : {}),
      },
      include: {
        driver: { select: { name: true, licenseNumber: true, licenseClass: true } },
        vehicle: { select: { registrationNumber: true, name: true } },
        geofence: { select: { name: true, address: true } },
        violations: true,
      },
      orderBy: { date: 'desc' },
      take: 120,
    });
  }

  /**
   * Creates an Electronic Work Diary entry and automatically enforces NHVR fatigue limits:
   * max 12h drive / max 14h work / min 8h continuous rest.
   */
  async createEntry(
    tenantId: string,
    dto: {
      driverId: string;
      vehicleId?: string;
      geofenceId?: string;
      date: string;
      driveHours: number;
      workHours: number;
      restHours: number;
      notes?: string;
    },
  ) {
    if (!dto.driverId || !dto.date) {
      throw new BadRequestException('driverId and date are required.');
    }
    const driver = await this.prisma.driver.findFirst({
      where: { id: dto.driverId, tenantId, deletedAt: null },
    });
    if (!driver) throw new NotFoundException('Driver not found.');

    const checks = evaluateNhvrFatigue(
      Number(dto.driveHours),
      Number(dto.workHours),
      Number(dto.restHours),
    );
    const status = checks.length > 0 ? 'VIOLATION' : 'COMPLIANT';
    const entryDate = new Date(dto.date);
    const code = `ELOG-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;

    const entry = await this.prisma.eLogEntry.create({
      data: {
        tenantId,
        code,
        driverId: driver.id,
        vehicleId: dto.vehicleId || driver.assignedVehicleId || null,
        geofenceId: dto.geofenceId || null,
        date: entryDate,
        driveHours: Number(dto.driveHours),
        workHours: Number(dto.workHours),
        restHours: Number(dto.restHours),
        status,
        notes: dto.notes?.trim() || null,
      },
    });

    if (checks.length > 0) {
      await this.prisma.eLogViolation.createMany({
        data: checks.map((c, idx) => ({
          tenantId,
          code: `EVIO-${Date.now().toString(36).toUpperCase()}-${idx}-${randomBytes(1).toString('hex').toUpperCase()}`,
          driverId: driver.id,
          entryId: entry.id,
          type: c.type,
          severity: c.severity,
          description: c.description,
          at: entryDate,
        })),
      });
    }

    return { entry, violationsCreated: checks.length, checks };
  }

  listViolations(tenantId: string) {
    return this.prisma.eLogViolation.findMany({
      where: { tenantId },
      include: {
        driver: { select: { name: true, licenseNumber: true } },
        entry: { select: { date: true, driveHours: true, workHours: true, restHours: true } },
      },
      orderBy: { at: 'desc' },
    });
  }

  listUnlockRequests(tenantId: string) {
    return this.prisma.eLogUnlockRequest.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        driver: { select: { name: true, licenseNumber: true } },
        entry: { select: { code: true, date: true, status: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createUnlockRequest(
    tenantId: string,
    dto: { driverId: string; entryId?: string; reason: string },
  ) {
    if (!dto.driverId || !dto.reason?.trim()) {
      throw new BadRequestException('driverId and reason are required.');
    }
    const code = `EUNL-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    return this.prisma.eLogUnlockRequest.create({
      data: {
        tenantId,
        code,
        driverId: dto.driverId,
        entryId: dto.entryId || null,
        reason: dto.reason.trim(),
        status: 'PENDING',
      },
    });
  }

  async reviewUnlockRequest(
    tenantId: string,
    id: string,
    status: 'APPROVED' | 'REJECTED',
    approvedBy: string,
  ) {
    const existing = await this.prisma.eLogUnlockRequest.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Unlock request not found.');
    return this.prisma.eLogUnlockRequest.update({
      where: { id: existing.id },
      data: {
        status,
        approvedBy,
        reviewedAt: new Date(),
      },
    });
  }

  /**
   * Aggregates NHVR 24h / 7d / 28d fatigue cycles per driver.
   */
  async getCycles(tenantId: string, driverId?: string) {
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const entries = await this.prisma.eLogEntry.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(driverId ? { driverId } : {}),
        date: { gte: new Date(nowMs - 28 * dayMs) },
      },
      include: { driver: { select: { id: true, name: true, licenseNumber: true } } },
      orderBy: { date: 'desc' },
    });

    const summarizeWindow = (days: number) => {
      const cutoff = nowMs - days * dayMs;
      const subset = entries.filter((e) => e.date.getTime() >= cutoff);
      const driveHours = Number(subset.reduce((s, e) => s + e.driveHours, 0).toFixed(1));
      const workHours = Number(subset.reduce((s, e) => s + e.workHours, 0).toFixed(1));
      const restHours = Number(subset.reduce((s, e) => s + e.restHours, 0).toFixed(1));
      const violations = subset.filter((e) => e.status === 'VIOLATION').length;
      return {
        window: `${days === 1 ? '24h' : `${days}d`}`,
        entriesCount: subset.length,
        driveHours,
        workHours,
        restHours,
        violations,
        maxDriveLimit: days === 1 ? 12 : days === 7 ? 72 : 240,
        maxWorkLimit: days === 1 ? 14 : days === 7 ? 84 : 288,
      };
    };

    const byDriverMap = new Map<
      string,
      { driverId: string; name: string; licenseNumber: string; drive28d: number; work28d: number; violations: number }
    >();
    for (const e of entries) {
      const rec = byDriverMap.get(e.driverId) ?? {
        driverId: e.driverId,
        name: e.driver.name,
        licenseNumber: e.driver.licenseNumber,
        drive28d: 0,
        work28d: 0,
        violations: 0,
      };
      rec.drive28d = Number((rec.drive28d + e.driveHours).toFixed(1));
      rec.work28d = Number((rec.work28d + e.workHours).toFixed(1));
      if (e.status === 'VIOLATION') rec.violations += 1;
      byDriverMap.set(e.driverId, rec);
    }

    return {
      tenantId,
      limits: { maxDrivePer24h: 12, maxWorkPer24h: 14, minRestPer24h: 8 },
      cycles: [summarizeWindow(1), summarizeWindow(7), summarizeWindow(28)],
      drivers: Array.from(byDriverMap.values()),
    };
  }
}
