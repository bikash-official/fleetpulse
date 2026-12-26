import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  Post,
  Query,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api')
export class CargoSafetyController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── LOAD MONITORING ────────────────────────────────────────────────────────
  @Get('load')
  async listLoadReadings(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    const readings = await this.prisma.loadReading.findMany({
      where: {
        tenantId,
        ...(vehicleId ? { vehicleId } : {}),
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true, branchName: true } },
      },
      orderBy: { at: 'desc' },
      take: 100,
    });
    const overloadCount = readings.filter((r) => r.overload).length;
    return { tenantId, count: readings.length, overloadCount, readings };
  }

  @Get('load/chart')
  async getLoadChart(@TenantId() tenantId: string) {
    const readings = await this.prisma.loadReading.findMany({
      where: { tenantId },
      orderBy: { at: 'asc' },
      take: 40,
      include: { vehicle: { select: { registrationNumber: true } } },
    });
    return readings.map((r) => ({
      time: r.at.toISOString().slice(11, 16),
      vehicle: r.vehicle.registrationNumber,
      weightKg: Math.round(r.weightKg),
      maxKg: Math.round(r.maxKg),
      overload: r.overload,
    }));
  }

  @Post('load')
  async recordLoad(
    @TenantId() tenantId: string,
    @Body() body: { vehicleId: string; weightKg: number; source?: string; maxKg?: number },
  ) {
    if (!body.vehicleId || body.weightKg == null) {
      throw new BadRequestException('vehicleId and weightKg are required.');
    }
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: body.vehicleId, tenantId },
    });
    if (!vehicle) throw new BadRequestException('Vehicle not found.');
    const maxKg = Number(body.maxKg ?? vehicle.maxLoadKg ?? 12000);
    const weightKg = Number(body.weightKg);
    const overload = weightKg > maxKg;

    const reading = await this.prisma.loadReading.create({
      data: {
        tenantId,
        vehicleId: vehicle.id,
        weightKg,
        maxKg,
        source: (body.source ?? 'ANALOG').toUpperCase(),
        overload,
      },
    });

    if (overload) {
      await this.prisma.alert.create({
        data: {
          tenantId,
          code: `ALT-LOAD-${randomBytes(3).toString('hex').toUpperCase()}`,
          vehicleId: vehicle.id,
          type: 'OVERLOAD',
          priority: 'HIGH',
          severity: 'CRITICAL',
          message: `Overload detected on ${vehicle.registrationNumber}: ${Math.round(weightKg)} kg exceeds limit ${Math.round(maxKg)} kg.`,
        },
      });
    }
    return { reading, overloadAlertTriggered: overload };
  }

  // ── SOS / PANIC ────────────────────────────────────────────────────────────
  @Get('sos/active')
  async listActiveSos(@TenantId() tenantId: string) {
    const alerts = await this.prisma.alert.findMany({
      where: {
        tenantId,
        type: 'SOS',
        isAcknowledged: false,
        deletedAt: null,
      },
      include: {
        vehicle: {
          select: {
            registrationNumber: true,
            name: true,
            lastLatitude: true,
            lastLongitude: true,
            drivers: { select: { name: true, phone: true }, take: 1 },
          },
        },
      },
      orderBy: { occurredAt: 'desc' },
      take: 10,
    });
    return { count: alerts.length, events: alerts };
  }

  @Post('sos')
  async triggerSos(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId?: string;
      driverId?: string;
      latitude?: number;
      longitude?: number;
      note?: string;
    },
  ) {
    const vehicle = body.vehicleId
      ? await this.prisma.vehicle.findFirst({ where: { id: body.vehicleId, tenantId } })
      : await this.prisma.vehicle.findFirst({ where: { tenantId } });
    const driver = body.driverId
      ? await this.prisma.driver.findFirst({ where: { id: body.driverId, tenantId } })
      : vehicle
        ? await this.prisma.driver.findFirst({ where: { assignedVehicleId: vehicle.id, tenantId } })
        : null;

    const lat = body.latitude ?? vehicle?.lastLatitude ?? -33.8688;
    const lon = body.longitude ?? vehicle?.lastLongitude ?? 151.2093;
    const message = `SOS PANIC triggered by ${driver?.name ?? 'Driver'} on ${vehicle?.registrationNumber ?? 'Vehicle'} at (${lat.toFixed(4)}, ${lon.toFixed(4)})${body.note ? ` — ${body.note}` : ''}.`;

    const alert = await this.prisma.alert.create({
      data: {
        tenantId,
        code: `SOS-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        vehicleId: vehicle?.id ?? null,
        type: 'SOS',
        priority: 'HIGH',
        severity: 'CRITICAL',
        message,
      },
    });

    const deliveries = await this.notifications.sendMultiChannel(tenantId, {
      channels: ['EMAIL', 'SMS', 'PUSH'],
      subject: `[URGENT SOS] ${vehicle?.registrationNumber ?? 'FleetPulse'}`,
      message,
      template: 'SOS_PANIC',
    });

    return { alert, coordinates: { lat, lon }, driver: driver?.name ?? null, deliveries };
  }

  // ── DRIVER ATTENDANCE ──────────────────────────────────────────────────────
  @Get('attendance')
  async listAttendance(
    @TenantId() tenantId: string,
    @Query('driverId') driverId?: string,
  ) {
    const records = await this.prisma.driverAttendance.findMany({
      where: { tenantId, ...(driverId ? { driverId } : {}) },
      include: { driver: { select: { name: true, licenseNumber: true, rfidId: true } } },
      orderBy: { date: 'desc' },
      take: 120,
    });
    return { tenantId, count: records.length, records };
  }

  @Post('attendance/check-in')
  async checkIn(
    @TenantId() tenantId: string,
    @Body() body: { driverId?: string; rfidId?: string; method?: string },
  ) {
    const driver = body.driverId
      ? await this.prisma.driver.findFirst({ where: { id: body.driverId, tenantId } })
      : body.rfidId
        ? await this.prisma.driver.findFirst({ where: { rfidId: body.rfidId, tenantId } })
        : await this.prisma.driver.findFirst({ where: { tenantId } });
    if (!driver) throw new BadRequestException('Driver not found.');

    const now = new Date();
    const dateOnly = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    return this.prisma.driverAttendance.upsert({
      where: { tenantId_driverId_date: { tenantId, driverId: driver.id, date: dateOnly } },
      update: { checkInAt: now, method: (body.method ?? 'RFID').toUpperCase() },
      create: {
        tenantId,
        driverId: driver.id,
        date: dateOnly,
        checkInAt: now,
        method: (body.method ?? 'RFID').toUpperCase(),
        hoursWorked: 0,
      },
    });
  }

  @Post('attendance/check-out')
  async checkOut(
    @TenantId() tenantId: string,
    @Body() body: { driverId: string },
  ) {
    const now = new Date();
    const dateOnly = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const existing = await this.prisma.driverAttendance.findUnique({
      where: { tenantId_driverId_date: { tenantId, driverId: body.driverId, date: dateOnly } },
    });
    if (!existing) throw new BadRequestException('No check-in record found for today.');
    const hrs = Number(((now.getTime() - existing.checkInAt.getTime()) / 3600000).toFixed(2));
    return this.prisma.driverAttendance.update({
      where: { id: existing.id },
      data: { checkOutAt: now, hoursWorked: Math.max(0.01, hrs) },
    });
  }
}

@Module({ controllers: [CargoSafetyController] })
export class CargoSafetyModule {}
