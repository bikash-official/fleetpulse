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
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/operations')
export class OperationsController {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Phase 4.1: Trips Enhanced ----
  @Post('trips')
  async createTrip(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      driverId?: string;
      origin: string;
      destination: string;
      stops?: string[];
      plannedStart?: string;
      plannedEnd?: string;
      distanceKm?: number;
      fuelUsedL?: number;
      costAud?: number;
      classification?: string;
    },
  ) {
    if (!body.vehicleId || !body.origin || !body.destination) {
      throw new BadRequestException('vehicleId, origin, and destination are required.');
    }
    const start = body.plannedStart ? new Date(body.plannedStart) : new Date();
    const end = body.plannedEnd ? new Date(body.plannedEnd) : new Date(start.getTime() + 7_200_000);
    return this.prisma.trip.create({
      data: {
        tenantId,
        code: `TRP-${randomBytes(3).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        driverId: body.driverId || null,
        origin: body.origin,
        destination: body.destination,
        startAddress: body.origin,
        endAddress: body.destination,
        stops: body.stops ?? [],
        plannedStart: start,
        plannedEnd: end,
        startAt: start,
        endAt: end,
        startLat: -33.8688,
        startLon: 151.2093,
        endLat: -33.815,
        endLon: 150.985,
        distanceKm: Number(body.distanceKm ?? 42),
        maxSpeed: 0,
        avgSpeed: 0,
        fuelUsedL: body.fuelUsedL ?? null,
        costAud: body.costAud ?? null,
        classification: body.classification ?? 'DELIVERY',
        status: 'PLANNED',
        approvalStatus: 'PENDING',
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
        driver: { select: { name: true } },
      },
    });
  }

  @Patch('trips/:id/approve')
  async approveTrip(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: { decision: 'APPROVED' | 'REJECTED' },
  ) {
    const trip = await this.prisma.trip.findFirst({ where: { id, tenantId } });
    if (!trip) throw new NotFoundException('Trip not found.');
    return this.prisma.trip.update({
      where: { id },
      data: {
        approvalStatus: body.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
        approvedBy: user?.email ?? 'manager',
        approvedAt: new Date(),
      },
    });
  }

  // ---- Phase 4.2: Service Schedules & Records ----
  @Get('maintenance/schedules')
  listSchedules(@TenantId() tenantId: string) {
    return this.prisma.serviceSchedule.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true, odometerKm: true } } },
      orderBy: [{ status: 'asc' }, { nextServiceAt: 'asc' }],
    });
  }

  @Post('maintenance/schedules')
  createSchedule(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      serviceType: string;
      intervalKm?: number;
      intervalDays?: number;
      nextServiceAt?: string;
      nextServiceKm?: number;
    },
  ) {
    return this.prisma.serviceSchedule.create({
      data: {
        tenantId,
        vehicleId: body.vehicleId,
        serviceType: body.serviceType,
        intervalKm: body.intervalKm ?? 15000,
        intervalDays: body.intervalDays ?? 180,
        nextServiceAt: body.nextServiceAt ? new Date(body.nextServiceAt) : new Date(Date.now() + 90 * 86_400_000),
        nextServiceKm: body.nextServiceKm ?? null,
        status: 'UPCOMING',
      },
    });
  }

  @Get('maintenance/records')
  listServiceRecords(@TenantId() tenantId: string) {
    return this.prisma.serviceRecord.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
        technician: { select: { name: true } },
      },
      orderBy: { servicedAt: 'desc' },
    });
  }

  @Post('maintenance/records')
  createServiceRecord(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      technicianId?: string;
      serviceType: string;
      costAud: number;
      partsUsed?: Array<{ sku: string; qty: number }>;
      notes?: string;
      odometerKm?: number;
    },
  ) {
    return this.prisma.serviceRecord.create({
      data: {
        tenantId,
        vehicleId: body.vehicleId,
        technicianId: body.technicianId || null,
        serviceType: body.serviceType,
        costAud: Number(body.costAud ?? 0),
        partsUsed: body.partsUsed ?? [],
        notes: body.notes ?? null,
        odometerKm: body.odometerKm ?? null,
      },
    });
  }

  // ---- Phase 4.3: Vehicle Compliance Dashboard ----
  @Get('compliance')
  async listCompliance(@TenantId() tenantId: string, @Query('category') category?: string) {
    const rows = await this.prisma.vehicleComplianceRecord.findMany({
      where: { tenantId, ...(category ? { category: category.toUpperCase() } : {}) },
      include: { vehicle: { select: { registrationNumber: true, name: true, branchName: true } } },
      orderBy: { expiryDate: 'asc' },
    });
    const now = Date.now();
    const enriched = rows.map((r) => {
      const daysLeft = Math.ceil((r.expiryDate.getTime() - now) / 86_400_000);
      const alertWindow = daysLeft < 0 ? 'EXPIRED' : daysLeft <= 30 ? '30D' : daysLeft <= 60 ? '60D' : daysLeft <= 90 ? '90D' : 'OK';
      return { ...r, daysLeft, alertWindow };
    });
    const summary = {
      total: enriched.length,
      expired: enriched.filter((r) => r.alertWindow === 'EXPIRED').length,
      due30: enriched.filter((r) => r.alertWindow === '30D').length,
      due60: enriched.filter((r) => r.alertWindow === '60D').length,
      due90: enriched.filter((r) => r.alertWindow === '90D').length,
      valid: enriched.filter((r) => r.alertWindow === 'OK').length,
    };
    return { summary, records: enriched };
  }

  @Post('compliance')
  createCompliance(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      category: 'REGISTRATION' | 'INSURANCE' | 'INSPECTION';
      provider?: string;
      policyNumber?: string;
      certificateType?: string;
      expiryDate: string;
      autoRenew?: boolean;
    },
  ) {
    return this.prisma.vehicleComplianceRecord.create({
      data: {
        tenantId,
        vehicleId: body.vehicleId,
        category: body.category,
        provider: body.provider ?? null,
        policyNumber: body.policyNumber ?? null,
        certificateType: body.certificateType ?? null,
        expiryDate: new Date(body.expiryDate),
        autoRenew: body.autoRenew ?? true,
        status: 'VALID',
      },
    });
  }
}

@Module({ controllers: [OperationsController] })
export class OperationsModule {}
