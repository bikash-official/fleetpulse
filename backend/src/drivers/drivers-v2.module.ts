import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/drivers-v2')
export class DriversV2Controller {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('rag') rag?: string,
    @Query('search') search?: string,
  ) {
    const drivers = await this.prisma.driver.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(status ? { status: status.toUpperCase() } : {}),
        ...(rag ? { ragStatus: rag.toUpperCase() } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { licenseNumber: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        assignedVehicle: { select: { id: true, registrationNumber: true, name: true, status: true } },
        assignments: {
          orderBy: { assignedAt: 'desc' },
          take: 5,
          include: { vehicle: { select: { registrationNumber: true, name: true } } },
        },
        _count: { select: { trips: true, elogViolations: true, dvirReports: true } },
      },
      orderBy: [{ safetyScore: 'desc' }, { name: 'asc' }],
    });

    const now = Date.now();
    return drivers.map((d) => {
      const licDays = d.licenseExpiry ? Math.ceil((d.licenseExpiry.getTime() - now) / 86_400_000) : null;
      const medDays = d.medicalExpiry ? Math.ceil((d.medicalExpiry.getTime() - now) / 86_400_000) : null;
      return {
        ...d,
        licenseDaysLeft: licDays,
        medicalDaysLeft: medDays,
        licenseAlert: licDays !== null ? (licDays < 0 ? 'EXPIRED' : licDays <= 30 ? '30D' : licDays <= 60 ? '60D' : licDays <= 90 ? '90D' : 'OK') : 'OK',
      };
    });
  }

  @Get('leaderboard')
  async leaderboard(@TenantId() tenantId: string) {
    const drivers = await this.prisma.driver.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        licenseClass: true,
        safetyScore: true,
        ragStatus: true,
        behaviorBreakdown: true,
        rating: true,
        assignedVehicle: { select: { registrationNumber: true } },
      },
      orderBy: { safetyScore: 'desc' },
    });
    return drivers.map((d, idx) => {
      const b = (d.behaviorBreakdown as Record<string, number> | null) ?? {};
      const tip =
        (b.harshBraking ?? 0) >= 3
          ? 'Anticipate traffic earlier to reduce harsh braking events by ~20%.'
          : (b.idlingMinutes ?? 0) >= 35
            ? 'Switch engine off during stops >3 min to lower fuel burn.'
            : (b.overspeedEvents ?? 0) >= 2
              ? 'Use cruise control on M4/M7 corridors to maintain speed compliance.'
              : 'Consistent smooth driving — strong fleet safety benchmark.';
      return { rank: idx + 1, ...d, coachingTip: tip };
    });
  }

  @Get(':id')
  async detail(@TenantId() tenantId: string, @Param('id') id: string) {
    const driver = await this.prisma.driver.findFirst({
      where: { id, tenantId, deletedAt: null },
      include: {
        assignedVehicle: { select: { id: true, registrationNumber: true, name: true } },
        assignments: {
          orderBy: { assignedAt: 'desc' },
          include: { vehicle: { select: { registrationNumber: true, name: true } } },
        },
        elogEntries: { orderBy: { date: 'desc' }, take: 7 },
        elogViolations: { orderBy: { at: 'desc' }, take: 5 },
      },
    });
    if (!driver) throw new NotFoundException('Driver not found.');
    const documents = await this.prisma.document.findMany({
      where: { tenantId, ownerType: 'DRIVER', ownerId: id },
      orderBy: { expiryDate: 'asc' },
    });
    return { driver, documents };
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body()
    body: {
      name: string;
      email?: string;
      phone: string;
      licenseNumber: string;
      licenseClass?: string;
      licenseExpiry?: string;
      medicalExpiry?: string;
      photoUrl?: string;
      rfidTagId?: string;
      emergencyContact?: string;
      address?: string;
      dateOfBirth?: string;
      status?: string;
      consentNote?: string;
    },
  ) {
    if (!body.name?.trim() || !body.licenseNumber?.trim()) {
      throw new BadRequestException('name and licenseNumber are required.');
    }
    const created = await this.prisma.driver.create({
      data: {
        tenantId,
        name: body.name.trim(),
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || '+61 400 000 000',
        licenseNumber: body.licenseNumber.trim(),
        licenseClass: body.licenseClass || 'HC',
        licenseExpiry: body.licenseExpiry ? new Date(body.licenseExpiry) : null,
        medicalExpiry: body.medicalExpiry ? new Date(body.medicalExpiry) : null,
        photoUrl: body.photoUrl || null,
        rfidTagId: body.rfidTagId || null,
        rfidId: body.rfidTagId || null,
        emergencyContact: body.emergencyContact || null,
        address: body.address || null,
        dateOfBirth: body.dateOfBirth ? new Date(body.dateOfBirth) : null,
        status: body.status || 'ACTIVE',
        consentCapturedAt: body.consentNote ? new Date() : null,
        consentNote: body.consentNote || null,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'DRIVER_CREATED',
        entity: 'Driver',
        entityId: created.id,
        userEmail: user?.email ?? 'system',
        meta: { name: created.name, licenseNumber: created.licenseNumber },
      },
    });
    return created;
  }

  @Patch(':id')
  async update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body()
    body: Partial<{
      name: string;
      email: string;
      phone: string;
      licenseClass: string;
      licenseExpiry: string;
      medicalExpiry: string;
      photoUrl: string;
      rfidTagId: string;
      emergencyContact: string;
      address: string;
      status: string;
      consentNote: string;
    }>,
  ) {
    const existing = await this.prisma.driver.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Driver not found.');
    return this.prisma.driver.update({
      where: { id },
      data: {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.email !== undefined ? { email: body.email } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.licenseClass !== undefined ? { licenseClass: body.licenseClass } : {}),
        ...(body.licenseExpiry !== undefined ? { licenseExpiry: body.licenseExpiry ? new Date(body.licenseExpiry) : null } : {}),
        ...(body.medicalExpiry !== undefined ? { medicalExpiry: body.medicalExpiry ? new Date(body.medicalExpiry) : null } : {}),
        ...(body.photoUrl !== undefined ? { photoUrl: body.photoUrl } : {}),
        ...(body.rfidTagId !== undefined ? { rfidTagId: body.rfidTagId, rfidId: body.rfidTagId } : {}),
        ...(body.emergencyContact !== undefined ? { emergencyContact: body.emergencyContact } : {}),
        ...(body.address !== undefined ? { address: body.address } : {}),
        ...(body.status !== undefined ? { status: body.status.toUpperCase() } : {}),
        ...(body.consentNote !== undefined ? { consentNote: body.consentNote, consentCapturedAt: new Date() } : {}),
      },
    });
  }

  @Post('bulk')
  async bulkImport(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body: { rows: Array<{ name: string; phone?: string; licenseNumber: string; licenseClass?: string; licenseExpiry?: string }> },
  ) {
    let created = 0;
    let skipped = 0;
    for (const r of body.rows ?? []) {
      try {
        await this.create(tenantId, user, {
          name: r.name,
          phone: r.phone ?? '+61 400 000 000',
          licenseNumber: r.licenseNumber,
          licenseClass: r.licenseClass ?? 'HC',
          licenseExpiry: r.licenseExpiry,
        });
        created++;
      } catch {
        skipped++;
      }
    }
    return { total: (body.rows ?? []).length, created, skipped };
  }

  @Post('auto-suspend-expired')
  async autoSuspendExpired(@TenantId() tenantId: string) {
    const res = await this.prisma.driver.updateMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        licenseExpiry: { lt: new Date() },
      },
      data: { status: 'SUSPENDED' },
    });
    return { suspendedCount: res.count };
  }

  @Delete(':id')
  async softDelete(@TenantId() tenantId: string, @Param('id') id: string) {
    const existing = await this.prisma.driver.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Driver not found.');
    return this.prisma.driver.update({ where: { id }, data: { deletedAt: new Date(), status: 'TERMINATED' } });
  }
}

@Module({
  controllers: [DriversV2Controller],
})
export class DriversV2Module {}
