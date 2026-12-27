import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { formatAbn, isValidAbn } from '../common/au-compliance.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';
import type {
  BulkVehicleRowDto,
  CreateAnnouncementDto,
  CreateApiKeyDto,
  CreateDriverDto,
  CreateExpenseCategoryDto,
  CreateGeofenceDto,
  CreatePartDto,
  CreateReminderDto,
  CreateTechnicianDto,
  CreateTechnicianTaskDto,
  CreateUserDto,
  CreateVendorDto,
  ToggleAlertRuleDto,
  UpdateObjectDto,
  UpdateTechnicianLeaveDto,
} from './settings.dto.js';

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly telemetryEngine: TelemetryEngineService,
  ) {}

  private uniqueCode(prefix: string): string {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
  }

  // ─── GENERAL: USERS ────────────────────────────────────────────────────────
  async listUsers(tenantId: string) {
    return this.prisma.user.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
  }

  async createUser(tenantId: string, dto: CreateUserDto) {
    if (!dto.email?.trim() || !dto.name?.trim()) {
      throw new BadRequestException('Name and email are required.');
    }
    const tempPasswordHash = await bcrypt.hash(randomBytes(24).toString('base64url'), 12);
    return this.prisma.user.upsert({
      where: {
        tenantId_email: { tenantId, email: dto.email.trim().toLowerCase() },
      },
      update: { name: dto.name.trim(), role: dto.role ?? 'OPERATOR' },
      create: {
        tenantId,
        email: dto.email.trim().toLowerCase(),
        name: dto.name.trim(),
        role: dto.role ?? 'OPERATOR',
        passwordHash: tempPasswordHash,
      },
      select: { id: true, email: true, name: true, role: true, createdAt: true },
    });
  }

  async deleteUser(tenantId: string, id: string) {
    const res = await this.prisma.user.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) throw new NotFoundException('User not found.');
    return { deleted: true, id };
  }

  // ─── GENERAL: OBJECTS (VEHICLES) ──────────────────────────────────────────
  async listObjects(tenantId: string, search?: string) {
    const q = search?.trim();
    return this.prisma.vehicle.findMany({
      where: {
        tenantId,
        ...(q
          ? {
              OR: [
                { registrationNumber: { contains: q, mode: 'insensitive' } },
                { name: { contains: q, mode: 'insensitive' } },
                { companyName: { contains: q, mode: 'insensitive' } },
                { branchName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { gpsDevice: { select: { imei: true, isFaulty: true } } },
      orderBy: { registrationNumber: 'asc' },
      take: 60,
    });
  }

  async updateObject(tenantId: string, id: string, dto: UpdateObjectDto) {
    const res = await this.prisma.vehicle.updateMany({
      where: { id, tenantId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.companyName !== undefined ? { companyName: dto.companyName } : {}),
        ...(dto.branchName !== undefined ? { branchName: dto.branchName } : {}),
        ...(dto.make !== undefined ? { make: dto.make } : {}),
        ...(dto.model !== undefined ? { model: dto.model } : {}),
        ...(dto.isImmobilized !== undefined
          ? { isImmobilized: dto.isImmobilized }
          : {}),
      },
    });
    if (res.count === 0) throw new NotFoundException('Vehicle not found.');
    return this.prisma.vehicle.findFirst({ where: { id, tenantId } });
  }

  // ─── GENERAL: ALERT RULES ─────────────────────────────────────────────────
  async listAlertRules(tenantId: string) {
    return this.prisma.alertRule.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { code: 'asc' },
    });
  }

  async updateAlertRule(
    tenantId: string,
    id: string,
    dto: ToggleAlertRuleDto,
  ) {
    const res = await this.prisma.alertRule.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: {
        ...(dto.isEnabled !== undefined ? { isEnabled: dto.isEnabled } : {}),
        ...(dto.thresholdValue !== undefined
          ? { thresholdValue: dto.thresholdValue }
          : {}),
        ...(dto.notifyEmail !== undefined
          ? { notifyEmail: dto.notifyEmail }
          : {}),
        ...(dto.notifySms !== undefined ? { notifySms: dto.notifySms } : {}),
      },
    });
    if (res.count === 0) throw new NotFoundException('Alert rule not found.');
    return this.prisma.alertRule.findFirst({ where: { id, tenantId } });
  }

  // ─── GENERAL: DRIVERS ─────────────────────────────────────────────────────
  async listDrivers(tenantId: string) {
    return this.prisma.driver.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        assignedVehicle: {
          select: { id: true, registrationNumber: true, name: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async createDriver(tenantId: string, dto: CreateDriverDto) {
    if (!dto.name?.trim() || !dto.licenseNumber?.trim() || !dto.phone?.trim()) {
      throw new BadRequestException(
        'Driver name, phone, and license number are required.',
      );
    }
    return this.prisma.driver.upsert({
      where: {
        tenantId_licenseNumber: {
          tenantId,
          licenseNumber: dto.licenseNumber.trim().toUpperCase(),
        },
      },
      update: {
        name: dto.name.trim(),
        email: dto.email?.trim() || null,
        phone: dto.phone.trim(),
        licenseClass: dto.licenseClass ?? 'HC',
        assignedVehicleId: dto.assignedVehicleId ?? null,
        deletedAt: null,
      },
      create: {
        tenantId,
        name: dto.name.trim(),
        email: dto.email?.trim() || null,
        phone: dto.phone.trim(),
        licenseNumber: dto.licenseNumber.trim().toUpperCase(),
        licenseClass: dto.licenseClass ?? 'HC',
        assignedVehicleId: dto.assignedVehicleId ?? null,
      },
    });
  }

  async deleteDriver(tenantId: string, id: string) {
    const res = await this.prisma.driver.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (res.count === 0) throw new NotFoundException('Driver not found.');
    return { deleted: true, id };
  }

  // ─── MASTER: ANNOUNCEMENTS, REMINDERS, EXPENSE CATEGORIES ────────────────
  async listAnnouncements(tenantId: string) {
    return this.prisma.announcement.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { publishedAt: 'desc' },
    });
  }

  async createAnnouncement(tenantId: string, dto: CreateAnnouncementDto) {
    if (!dto.title?.trim() || !dto.message?.trim()) {
      throw new BadRequestException('Title and message are required.');
    }
    return this.prisma.announcement.create({
      data: {
        tenantId,
        code: this.uniqueCode('ANN'),
        title: dto.title.trim(),
        message: dto.message.trim(),
        audience: dto.audience ?? 'ALL',
      },
    });
  }

  async deleteAnnouncement(tenantId: string, id: string) {
    await this.prisma.announcement.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
    return { deleted: true, id };
  }

  async listReminders(tenantId: string) {
    return this.prisma.reminder.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  async createReminder(tenantId: string, dto: CreateReminderDto) {
    if (!dto.title?.trim() || !dto.dueDate) {
      throw new BadRequestException('Title and dueDate are required.');
    }
    return this.prisma.reminder.create({
      data: {
        tenantId,
        code: this.uniqueCode('REM'),
        title: dto.title.trim(),
        reminderType: dto.reminderType ?? 'MAINTENANCE',
        dueDate: new Date(dto.dueDate),
        vehicleId: dto.vehicleId || null,
        odometerDue: dto.odometerDue ?? null,
      },
    });
  }

  async deleteReminder(tenantId: string, id: string) {
    await this.prisma.reminder.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, id };
  }

  async listExpenseCategories(tenantId: string) {
    return this.prisma.expenseCategory.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async createExpenseCategory(tenantId: string, dto: CreateExpenseCategoryDto) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('Category name is required.');
    }
    return this.prisma.expenseCategory.create({
      data: {
        tenantId,
        code: this.uniqueCode('EXP'),
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
      },
    });
  }

  async deleteExpenseCategory(tenantId: string, id: string) {
    await this.prisma.expenseCategory.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
    return { deleted: true, id };
  }

  // ─── ADDRESS & GEOFENCE ───────────────────────────────────────────────────
  async listGeofences(tenantId: string) {
    return this.prisma.geofence.findMany({
      where: { tenantId, deletedAt: null },
      include: { _count: { select: { events: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listGeofenceEvents(tenantId: string, geofenceId?: string, limit = 100) {
    return this.prisma.geofenceEvent.findMany({
      where: { tenantId, ...(geofenceId ? { geofenceId } : {}) },
      include: {
        geofence: { select: { id: true, name: true, color: true, type: true } },
        vehicle: { select: { id: true, registrationNumber: true, name: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: Math.min(250, Math.max(1, Number.isFinite(limit) ? limit : 100)),
    });
  }

  async updateGeofence(
    tenantId: string,
    id: string,
    dto: { name?: string; description?: string; color?: string; isActive?: boolean; address?: string },
  ) {
    const existing = await this.prisma.geofence.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!existing) throw new NotFoundException('Geofence not found.');
    return this.prisma.geofence.update({
      where: { id: existing.id },
      data: {
        ...(typeof dto.name === 'string' && dto.name.trim() ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
        ...(typeof dto.color === 'string' && dto.color.trim() ? { color: dto.color.trim() } : {}),
        ...(typeof dto.isActive === 'boolean' ? { isActive: dto.isActive } : {}),
        ...(dto.address !== undefined ? { address: dto.address?.trim() || null } : {}),
      },
    });
  }

  async createGeofence(tenantId: string, dto: CreateGeofenceDto) {
    if (!dto.name?.trim() || !Array.isArray(dto.coordinates) || dto.coordinates.length < 3) {
      throw new BadRequestException(
        'Geofence name and at least 3 polygon coordinate points are required.',
      );
    }
    const closedRing = [...dto.coordinates];
    const first = closedRing[0];
    const last = closedRing[closedRing.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      closedRing.push(first);
    }

    return this.prisma.geofence.upsert({
      where: { tenantId_name: { tenantId, name: dto.name.trim() } },
      update: {
        description: dto.description?.trim() || null,
        color: dto.color ?? '#1D4ED8',
        coordinates: closedRing,
        isActive: true,
        deletedAt: null,
      },
      create: {
        tenantId,
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        type: 'POLYGON',
        color: dto.color ?? '#1D4ED8',
        coordinates: closedRing,
        isActive: true,
      },
    });
  }

  async deleteGeofence(tenantId: string, id: string) {
    await this.prisma.geofence.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), isActive: false },
    });
    return { deleted: true, id };
  }

  // ─── TECHNICAL: TECHNICIANS, TASKS, LEAVE ─────────────────────────────────
  async listTechnicians(tenantId: string) {
    return this.prisma.technician.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async createTechnician(tenantId: string, dto: CreateTechnicianDto) {
    if (!dto.name?.trim() || !dto.email?.trim() || !dto.phone?.trim()) {
      throw new BadRequestException('Name, email, and phone are required.');
    }
    return this.prisma.technician.create({
      data: {
        tenantId,
        code: this.uniqueCode('TECH'),
        name: dto.name.trim(),
        email: dto.email.trim().toLowerCase(),
        phone: dto.phone.trim(),
        specialty: dto.specialty ?? 'GPS_INSTALLER',
        region: dto.region ?? 'Sydney Metro',
      },
    });
  }

  async updateTechnicianLeave(
    tenantId: string,
    id: string,
    dto: UpdateTechnicianLeaveDto,
  ) {
    const res = await this.prisma.technician.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: {
        availabilityStatus: dto.availabilityStatus,
        leaveFrom: dto.leaveFrom ? new Date(dto.leaveFrom) : null,
        leaveTo: dto.leaveTo ? new Date(dto.leaveTo) : null,
        leaveReason: dto.leaveReason ?? null,
      },
    });
    if (res.count === 0) throw new NotFoundException('Technician not found.');
    return this.prisma.technician.findFirst({ where: { id, tenantId } });
  }

  async listTechnicianTasks(tenantId: string) {
    return this.prisma.technicianTask.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        technician: { select: { name: true, code: true } },
        vehicle: { select: { registrationNumber: true, name: true } },
      },
      orderBy: { scheduledFor: 'asc' },
    });
  }

  async createTechnicianTask(tenantId: string, dto: CreateTechnicianTaskDto) {
    if (!dto.technicianId || !dto.title?.trim() || !dto.scheduledFor) {
      throw new BadRequestException(
        'Technician, title, and scheduledFor are required.',
      );
    }
    const tech = await this.prisma.technician.findFirst({
      where: { id: dto.technicianId, tenantId, deletedAt: null },
    });
    if (!tech) throw new NotFoundException('Technician not found in tenant.');

    return this.prisma.technicianTask.create({
      data: {
        tenantId,
        code: this.uniqueCode('TASK'),
        technicianId: tech.id,
        vehicleId: dto.vehicleId || null,
        title: dto.title.trim(),
        taskType: dto.taskType ?? 'INSPECTION',
        scheduledFor: new Date(dto.scheduledFor),
      },
    });
  }

  // ─── BILLING: TARIFF PLANS, PARTS, VENDORS ───────────────────────────────
  async listTariffPlans(tenantId: string) {
    return this.prisma.tariffPlan.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { monthlyPriceAud: 'asc' },
    });
  }

  async listParts(tenantId: string) {
    return this.prisma.part.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { sku: 'asc' },
    });
  }

  async createPart(tenantId: string, dto: CreatePartDto) {
    if (!dto.sku?.trim() || !dto.name?.trim()) {
      throw new BadRequestException('SKU and name are required.');
    }
    return this.prisma.part.upsert({
      where: { tenantId_sku: { tenantId, sku: dto.sku.trim().toUpperCase() } },
      update: {
        name: dto.name.trim(),
        category: dto.category ?? 'TELEMATICS',
        unitPriceAud: Number(dto.unitPriceAud) || 0,
        stockQuantity: Number(dto.stockQuantity) || 0,
        deletedAt: null,
      },
      create: {
        tenantId,
        sku: dto.sku.trim().toUpperCase(),
        name: dto.name.trim(),
        category: dto.category ?? 'TELEMATICS',
        unitPriceAud: Number(dto.unitPriceAud) || 0,
        stockQuantity: Number(dto.stockQuantity) || 0,
      },
    });
  }

  async listVendors(tenantId: string) {
    return this.prisma.vendor.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { name: 'asc' },
    });
  }

  async createVendor(tenantId: string, dto: CreateVendorDto) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('Vendor name is required.');
    }
    return this.prisma.vendor.create({
      data: {
        tenantId,
        code: this.uniqueCode('VND'),
        name: dto.name.trim(),
        contactName: dto.contactName?.trim() || null,
        email: dto.email?.trim() || null,
        phone: dto.phone?.trim() || null,
        serviceType: dto.serviceType ?? 'MAINTENANCE',
      },
    });
  }

  // ─── DEVELOPER: API KEYS (HASHED STORAGE) ────────────────────────────────
  async listApiKeys(tenantId: string) {
    return this.prisma.apiKey.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        lastUsedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
  }

  async createApiKey(tenantId: string, dto: CreateApiKeyDto) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('API key name is required.');
    }
    const rawSecret = `fp_live_${randomBytes(24).toString('hex')}`;
    const keyPrefix = rawSecret.slice(0, 16);
    const keyHash = createHash('sha256').update(rawSecret).digest('hex');

    const created = await this.prisma.apiKey.create({
      data: {
        tenantId,
        name: dto.name.trim(),
        keyPrefix,
        keyHash,
        scopes:
          dto.scopes && dto.scopes.length > 0
            ? dto.scopes
            : ['read:fleet', 'read:reports'],
      },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        revokedAt: true,
        createdAt: true,
      },
    });

    return {
      ...created,
      plainTextKey: rawSecret,
    };
  }

  async revokeApiKey(tenantId: string, id: string) {
    const res = await this.prisma.apiKey.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count === 0) throw new NotFoundException('API key not found.');
    return { revoked: true, id };
  }

  // ─── BULK ACTION: CSV OBJECT UPDATE ───────────────────────────────────────
  async bulkUpsertVehicles(tenantId: string, rows: BulkVehicleRowDto[]) {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestException(
        'Provide at least one vehicle row in the bulk payload.',
      );
    }
    if (rows.length > 500) {
      throw new BadRequestException(
        'Maximum 500 vehicles per bulk upload request.',
      );
    }

    let upserted = 0;
    const errors: Array<{ row: number; reason: string }> = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rego = row.registrationNumber?.trim().toUpperCase();
      const name = row.name?.trim();
      if (!rego || !name) {
        errors.push({
          row: i + 1,
          reason: 'Missing required registrationNumber or name',
        });
        continue;
      }

      const vehicle = await this.prisma.vehicle.upsert({
        where: {
          tenantId_registrationNumber: { tenantId, registrationNumber: rego },
        },
        update: {
          name,
          ...(row.companyName ? { companyName: row.companyName.trim() } : {}),
          ...(row.branchName ? { branchName: row.branchName.trim() } : {}),
          ...(row.make ? { make: row.make.trim() } : {}),
          ...(row.model ? { model: row.model.trim() } : {}),
        },
        create: {
          tenantId,
          registrationNumber: rego,
          name,
          companyName: row.companyName?.trim() || 'FleetPulse Logistics Pty Ltd',
          branchName: row.branchName?.trim() || 'Sydney Metro Hub',
          make: row.make?.trim() || null,
          model: row.model?.trim() || null,
          lastLatitude: -33.8688,
          lastLongitude: 151.2093,
        },
      });

      if (row.imei?.trim()) {
        await this.prisma.gpsDevice.upsert({
          where: { tenantId_imei: { tenantId, imei: row.imei.trim() } },
          update: { vehicleId: vehicle.id },
          create: {
            tenantId,
            vehicleId: vehicle.id,
            imei: row.imei.trim(),
            protocol: 'fp-http',
            model: 'FP-PRO-4G',
          },
        });
      }

      upserted += 1;
    }

    return {
      tenantId,
      processed: rows.length,
      upserted,
      errors,
    };
  }

  // ─── EXTENDED ENTERPRISE SETTINGS ─────────────────────────────────────────
  async listAddresses(tenantId: string) {
    const geofences = await this.prisma.geofence.findMany({
      where: { tenantId, deletedAt: null },
      select: {
        id: true,
        name: true,
        address: true,
        centerLat: true,
        centerLon: true,
        radiusM: true,
      },
      orderBy: { name: 'asc' },
    });
    return geofences.map((g) => ({
      id: g.id,
      name: g.name,
      address: g.address ?? 'Greater Sydney, NSW, Australia',
      latitude: g.centerLat ?? -33.8688,
      longitude: g.centerLon ?? 151.2093,
      radiusM: g.radiusM ?? 1500,
    }));
  }

  listAuditLogs(tenantId: string) {
    return this.prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { at: 'desc' },
      take: 150,
    });
  }

  listInvoices(tenantId: string) {
    return this.prisma.invoice.findMany({
      where: { tenantId },
      orderBy: { issuedAt: 'desc' },
    });
  }

  listTechnicianLeaves(tenantId: string) {
    return this.prisma.technicianLeave.findMany({
      where: { tenantId, deletedAt: null },
      include: { technician: { select: { name: true, code: true } } },
      orderBy: { startDate: 'desc' },
    });
  }

  getCustomisation(tenantId: string) {
    return this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        abn: true,
        region: true,
        gstRate: true,
        gstRegistered: true,
        logoUrl: true,
        sidebarTitle: true,
        brandColor: true,
        defaultAppTier: true,
        locale: true,
        currency: true,
        smsSenderId: true,
        termsVersion: true,
        termsAcceptedAt: true,
        themeJson: true,
      },
    });
  }

  async getRegionConfig(tenantId: string, regionOverride?: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        region: true,
        locale: true,
        currency: true,
        gstRate: true,
        smsSenderId: true,
      },
    });
    const region = regionOverride?.trim() || tenant?.region || 'ap-southeast-2';

    const matrix: Record<
      string,
      {
        market: string;
        awsRegion: string;
        currency: string;
        taxLabel: string;
        taxRate: number;
        smsProvider: string;
        smsAlternatives: string[];
        smsSenderId: string;
        dltRequired: boolean;
        paymentProviders: string[];
        defaultLocale: string;
        dataResidencyNote: string;
        readReplicaPlan: string;
      }
    > = {
      'ap-southeast-2': {
        market: 'Australia',
        awsRegion: 'ap-southeast-2 (Sydney)',
        currency: 'AUD',
        taxLabel: 'GST 10%',
        taxRate: 0.1,
        smsProvider: 'twilio-au',
        smsAlternatives: ['sns-ap-southeast-2'],
        smsSenderId: tenant?.smsSenderId || 'FleetPulse',
        dltRequired: false,
        paymentProviders: ['stripe-au'],
        defaultLocale: 'en',
        dataResidencyNote:
          'Primary fleet telemetry and driver PII remain hosted in AWS Sydney (ap-southeast-2) under Privacy Act 1988.',
        readReplicaPlan: 'Primary region (no replica needed for AU).',
      },
      'ap-south-np': {
        market: 'Nepal',
        awsRegion: 'ap-southeast-2 primary -> ap-south-1 edge planned',
        currency: 'NPR',
        taxLabel: 'VAT 13%',
        taxRate: 0.13,
        smsProvider: 'aakash-nepal',
        smsAlternatives: ['sparrow-nepal'],
        smsSenderId: 'FleetPulseNP',
        dltRequired: false,
        paymentProviders: ['esewa-np', 'khalti-np'],
        defaultLocale: 'ne',
        dataResidencyNote:
          'Hosted on encrypted Sydney primary with Nepal payment/SMS adapters (eSewa, Khalti, Aakash/Sparrow).',
        readReplicaPlan:
          'Route read-heavy Nepal traffic through AWS Mumbai (ap-south-1) read replica when launched.',
      },
      'ap-south-1': {
        market: 'India',
        awsRegion: 'ap-south-1 (Mumbai)',
        currency: 'INR',
        taxLabel: 'GST 18%',
        taxRate: 0.18,
        smsProvider: 'msg91-india',
        smsAlternatives: ['twilio-in'],
        smsSenderId: 'FLTPUL',
        dltRequired: true,
        paymentProviders: ['razorpay-upi-in'],
        defaultLocale: 'hi',
        dataResidencyNote:
          'India expansion uses AWS Mumbai (ap-south-1) — note: prompt referenced ap-southeast-1 (Singapore); Mumbai is ap-south-1 — with TRAI DLT-registered MSG91 templates.',
        readReplicaPlan:
          'Cross-region RDS PostgreSQL read replica in ap-south-1 (Mumbai) serves sub-40ms dashboards/reports; regional write isolation enabled for DPDP Act compliance.',
      },
    };

    const selected = matrix[region] ?? matrix['ap-southeast-2'];
    return {
      tenantId,
      region,
      overrideApplied: Boolean(regionOverride?.trim()),
      locale: regionOverride?.trim() ? selected.defaultLocale : tenant?.locale || selected.defaultLocale,
      ...selected,
    };
  }

  async updateCustomisation(
    tenantId: string,
    dto: {
      name?: string;
      abn?: string;
      region?: string;
      logoUrl?: string;
      sidebarTitle?: string;
      brandColor?: string;
      defaultAppTier?: string;
      locale?: string;
      currency?: string;
      smsSenderId?: string;
      themeJson?: Record<string, unknown>;
    },
  ) {
    let formattedAbn: string | undefined;
    if (dto.abn !== undefined && dto.abn.trim() !== '') {
      if (!isValidAbn(dto.abn)) {
        throw new BadRequestException('Invalid Australian Business Number (ABN) checksum.');
      }
      formattedAbn = formatAbn(dto.abn);
    }

    const regionDefaults: Record<string, { currency: string; gstRate: number; smsSenderId: string }> = {
      'ap-southeast-2': { currency: 'AUD', gstRate: 0.1, smsSenderId: 'FleetPulse' },
      'ap-south-np': { currency: 'NPR', gstRate: 0.13, smsSenderId: 'FleetPulseNP' },
      'ap-south-1': { currency: 'INR', gstRate: 0.18, smsSenderId: 'FLTPUL' },
    };
    const regDef = dto.region ? regionDefaults[dto.region] : undefined;

    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.name?.trim() ? { name: dto.name.trim() } : {}),
        ...(formattedAbn !== undefined ? { abn: formattedAbn } : {}),
        ...(dto.region?.trim() ? { region: dto.region.trim() } : {}),
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl || null } : {}),
        ...(dto.sidebarTitle?.trim() ? { sidebarTitle: dto.sidebarTitle.trim() } : {}),
        ...(dto.brandColor?.trim() ? { brandColor: dto.brandColor.trim() } : {}),
        ...(dto.defaultAppTier ? { defaultAppTier: dto.defaultAppTier.toUpperCase() } : {}),
        ...(dto.locale ? { locale: dto.locale } : {}),
        ...(dto.currency ? { currency: dto.currency } : regDef ? { currency: regDef.currency } : {}),
        ...(regDef ? { gstRate: regDef.gstRate } : {}),
        ...(dto.smsSenderId ? { smsSenderId: dto.smsSenderId } : regDef ? { smsSenderId: regDef.smsSenderId } : {}),
        ...(dto.themeJson !== undefined ? { themeJson: dto.themeJson as object } : {}),
      },
      select: {
        id: true,
        name: true,
        abn: true,
        region: true,
        gstRate: true,
        logoUrl: true,
        sidebarTitle: true,
        brandColor: true,
        defaultAppTier: true,
        locale: true,
        currency: true,
        smsSenderId: true,
        themeJson: true,
      },
    });
  }

  async acceptTerms(tenantId: string, version: string, userEmail?: string) {
    const now = new Date();
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { termsVersion: version, termsAcceptedAt: now },
    });
    if (userEmail) {
      await this.prisma.user.updateMany({
        where: { tenantId, email: userEmail.toLowerCase() },
        data: { termsVersion: version, termsAcceptedAt: now },
      });
    }
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: userEmail ?? 'admin@fleetpulse.com.au',
        action: 'TERMS_ACCEPTED',
        entity: 'Tenant',
        entityId: tenantId,
        meta: { version },
      },
    });
    return { accepted: true, version, acceptedAt: now.toISOString() };
  }

  async assignDriverWithConsent(
    tenantId: string,
    driverId: string,
    body: { vehicleId: string; consentAccepted: boolean; consentNote?: string },
  ) {
    if (!body.consentAccepted) {
      throw new BadRequestException(
        'Australian Privacy Act consent acknowledgement is required to assign a driver.',
      );
    }
    const driver = await this.prisma.driver.findFirst({
      where: { id: driverId, tenantId, deletedAt: null },
    });
    if (!driver) throw new NotFoundException('Driver not found.');
    const vehicle = await this.prisma.vehicle.findFirst({
      where: { id: body.vehicleId, tenantId },
    });
    if (!vehicle) throw new NotFoundException('Vehicle not found.');

    const now = new Date();
    const note =
      body.consentNote?.trim() ||
      'Driver acknowledged GPS location & NHVR fatigue tracking (AU Privacy Act 1988).';

    await this.prisma.driver.update({
      where: { id: driver.id },
      data: {
        assignedVehicleId: vehicle.id,
        consentCapturedAt: now,
        consentNote: note,
      },
    });

    const assignment = await this.prisma.driverAssignment.create({
      data: {
        tenantId,
        driverId: driver.id,
        vehicleId: vehicle.id,
        assignedAt: now,
        consentAccepted: true,
        consentNote: note,
      },
    });

    return { driverId: driver.id, vehicleId: vehicle.id, assignment };
  }

  /**
   * Provisions a real GPS device (Teltonika FMB920, Concox JM-LL01, Queclink, FleetPulse Location Protocol),
   * registers it in the upstream telemetry engine, stores engine device mapping, and returns
   * a printable field-installer Device Configuration Card.
   */
  async provisionDevice(
    tenantId: string,
    dto: {
      registrationNumber: string;
      name: string;
      imei: string;
      protocol: 'teltonika' | 'gt06' | 'gl200' | 'jt808' | 'concox' | 'queclink' | 'fp-http' | 'osmand';
      companyName?: string;
      branchName?: string;
      make?: string;
      model?: string;
      apn?: string;
    },
  ) {
    const imei = dto.imei?.trim();
    const rego = dto.registrationNumber?.trim().toUpperCase();
    if (!imei || !/^\d{10,20}$/.test(imei)) {
      throw new BadRequestException('A valid numeric IMEI (10–20 digits) is required.');
    }
    if (!rego || !dto.name?.trim()) {
      throw new BadRequestException('Registration number and vehicle name are required.');
    }

    const publicHost = process.env.PUBLIC_TELEMETRY_HOST?.trim() || 'gps.fleetpulse.com.au';
    const protocolSpecs: Record<string, { port: number; hardware: string; smsCommands: string[] }> = {
      teltonika: {
        port: 5027,
        hardware: 'Teltonika FMC130',
        smsCommands: [
          `  setparam 2001:${dto.apn || 'iot.1nce.net'};2004:${publicHost};2005:5027;2006:0`,
          '  setparam 10050:30;10051:10;10150:120',
          '  cpureset',
          '  getinfo',
        ],
      },
      gt06: {
        port: 5023,
        hardware: 'Concox / Jimi JM-LL01',
        smsCommands: [
          `APN,${dto.apn || 'iot.1nce.net'}#`,
          `SERVER,0,${publicHost},5023,0#`,
          'TIMER,10,300#',
          'STATUS#',
        ],
      },
      gl200: {
        port: 5004,
        hardware: 'Queclink GV Series',
        smsCommands: [
          `AT+GTBSI=gv300,${dto.apn || 'iot.1nce.net'},,,,0001$`,
          `AT+GTSRI=gv300,3,,1,${publicHost},5004,0,,,0,0,0,0002$`,
          'AT+GTRTO=gv300,1,,,,,,0003$',
        ],
      },
      jt808: {
        port: 5015,
        hardware: 'JT/T 808 Terminal',
        smsCommands: [`Point device to ${publicHost}:5015 (TCP)`],
      },
      osmand: {
        port: 5055,
        hardware: 'Mobile / FleetPulse Location Client',
        smsCommands: [`Server URL: http://${publicHost}:5055`, `Device Identifier: ${imei}`, 'Frequency: 30s'],
      },
    };
    const rawProto = (dto.protocol || 'teltonika').toLowerCase();
    const protoKey = rawProto === 'concox' ? 'gt06' : rawProto === 'queclink' ? 'gl200' : rawProto === 'fp-http' ? 'osmand' : rawProto;
    const spec = protocolSpecs[protoKey] ?? protocolSpecs.teltonika;

    const vehicle = await this.prisma.vehicle.upsert({
      where: { tenantId_registrationNumber: { tenantId, registrationNumber: rego } },
      update: {
        name: dto.name.trim(),
        ...(dto.companyName ? { companyName: dto.companyName.trim() } : {}),
        ...(dto.branchName ? { branchName: dto.branchName.trim() } : {}),
        ...(dto.make ? { make: dto.make.trim() } : {}),
        ...(dto.model ? { model: dto.model.trim() } : {}),
        deletedAt: null,
      },
      create: {
        tenantId,
        registrationNumber: rego,
        name: dto.name.trim(),
        companyName: dto.companyName?.trim() || 'FleetPulse Logistics Pty Ltd',
        branchName: dto.branchName?.trim() || 'Sydney Metro Hub',
        make: dto.make?.trim() || spec.hardware.split(' ')[0],
        model: dto.model?.trim() || spec.hardware,
        lastLatitude: -33.8688,
        lastLongitude: 151.2093,
      },
    });

    const remote = await this.telemetryEngine.ensureDevice(`${rego} - ${dto.name.trim()}`, imei);
    const device = await this.prisma.gpsDevice.upsert({
      where: { tenantId_imei: { tenantId, imei } },
      update: {
        vehicleId: vehicle.id,
        protocol: protoKey,
        model: spec.hardware,
        ...(remote?.id != null ? { traccarDeviceId: remote.id } : {}),
      },
      create: {
        tenantId,
        vehicleId: vehicle.id,
        imei,
        protocol: protoKey,
        model: spec.hardware,
        traccarDeviceId: remote?.id ?? null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'DEVICE_PROVISIONED',
        entity: 'GpsDevice',
        entityId: device.id,
        meta: { imei, protocol: protoKey, registrationNumber: rego, engineDeviceId: remote?.id ?? null },
      },
    });

    return {
      vehicle,
      device,
      engineSynced: remote !== null,
      configurationCard: {
        hardware: spec.hardware,
        imei,
        registrationNumber: rego,
        serverHost: publicHost,
        protocol: protoKey.toUpperCase(),
        port: spec.port,
        transport: protoKey === 'fp-http' || protoKey === 'osmand' ? 'HTTP' : 'TCP',
        apn: dto.apn || 'iot.1nce.net',
        reportingIntervalSec: 30,
        heartbeatSec: 120,
        smsCommands: spec.smsCommands,
        generatedAt: new Date().toISOString(),
      },
    };
  }
}
