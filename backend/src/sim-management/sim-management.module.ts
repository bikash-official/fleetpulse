import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CarrierIntegrationModule, CarrierIntegrationService } from '../carrier-integration/carrier-integration.module.js';
import {
  decryptSecret,
  encryptSecret,
  hasCsvFormulaPrefix,
  maskIccid,
  maskImsi,
  maskPhone,
  sanitizeCsvCell,
} from '../common/secret-box.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const VALID_SIM_STATUSES = ['ACTIVE', 'SUSPENDED', 'EXPIRED', 'LOST'] as const;
const ALLOWED_CARRIER_NAMES = ['TELSTRA IOT', 'OPTUS IOT', 'VODAFONE IOT', '1NCE', 'TELSTRA', 'OPTUS', 'VODAFONE'];

interface SimCardInputDto {
  iccid?: string;
  imsi?: string;
  phoneNumber?: string;
  carrier?: string;
  apn?: string;
  apnUser?: string;
  apnPassword?: string;
  dataPlanMb?: number;
  dataLimitMb?: number;
  dataUsedMb?: number;
  status?: string;
  assignedToDeviceId?: string | null;
  assignedToVehicleId?: string | null;
  expiresAt?: string | null;
  notes?: string;
}

function validateIccid(raw: unknown): string {
  const clean = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (!/^\d{15,22}$/.test(clean)) {
    throw new BadRequestException('ICCID must contain 15 to 22 numeric digits.');
  }
  return clean;
}

function validateOptionalImsi(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const clean = typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
  if (!/^\d{14,16}$/.test(clean)) {
    throw new BadRequestException('IMSI must contain 14 to 16 numeric digits.');
  }
  return clean;
}

function enrichSimCard<
  T extends {
    iccid: string;
    imsi?: string | null;
    phoneNumber?: string | null;
    apnPassword?: string | null;
    dataLimitMb: number;
    dataUsedMb: number;
    expiresAt: Date | null;
    dataSource?: string;
  },
>(sim: T) {
  const usagePct = sim.dataLimitMb > 0 ? Number(((sim.dataUsedMb / sim.dataLimitMb) * 100).toFixed(1)) : 0;
  const expiresInDays = sim.expiresAt
    ? Math.ceil((sim.expiresAt.getTime() - Date.now()) / 86_400_000)
    : null;
  const hasApnPassword = Boolean(sim.apnPassword);
  return {
    ...sim,
    // Never expose raw APN password in ordinary API responses!
    apnPassword: null,
    hasApnPassword,
    apnPasswordMasked: hasApnPassword ? '••••••••' : null,
    iccidMasked: maskIccid(sim.iccid),
    imsiMasked: maskImsi(sim.imsi),
    phoneNumberMasked: maskPhone(sim.phoneNumber),
    dataPlanMb: sim.dataLimitMb,
    usagePct,
    over80Alert: usagePct >= 80,
    expiresInDays,
    expiryAlert30d: expiresInDays !== null && expiresInDays <= 30,
  };
}

@Injectable()
export class SimManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly carrierService: CarrierIntegrationService,
  ) {}

  async listCards(
    tenantId: string,
    query: {
      carrier?: string;
      status?: string;
      assigned?: string;
      search?: string;
      page?: string;
      pageSize?: string;
    },
  ) {
    const page = Math.max(1, Number(query.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 25)));
    const where = {
      tenantId,
      deletedAt: null,
      ...(query.carrier ? { carrier: query.carrier } : {}),
      ...(query.status ? { status: query.status.toUpperCase() } : {}),
      ...(query.assigned === 'true'
        ? { OR: [{ assignedToDeviceId: { not: null } }, { assignedToVehicleId: { not: null } }] }
        : query.assigned === 'false'
          ? { assignedToDeviceId: null, assignedToVehicleId: null }
          : {}),
      ...(query.search
        ? {
            OR: [
              { iccid: { contains: query.search, mode: 'insensitive' as const } },
              { imsi: { contains: query.search, mode: 'insensitive' as const } },
              { phoneNumber: { contains: query.search, mode: 'insensitive' as const } },
              { carrier: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.simCard.count({ where }),
      this.prisma.simCard.findMany({
        where,
        include: {
          assignedToDevice: { select: { id: true, imei: true, model: true, isOnline: true } },
          assignedToVehicle: { select: { id: true, registrationNumber: true, name: true } },
        },
        orderBy: [{ status: 'asc' }, { dataUsedMb: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const items = rows.map(enrichSimCard);
    return {
      page,
      pageSize,
      total,
      summary: {
        active: items.filter((s) => s.status === 'ACTIVE').length,
        suspended: items.filter((s) => s.status === 'SUSPENDED').length,
        over80Alerts: items.filter((s) => s.over80Alert).length,
        expiring30d: items.filter((s) => s.expiryAlert30d).length,
      },
      items,
    };
  }

  async getAlerts(tenantId: string) {
    const rows = await this.prisma.simCard.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        assignedToDevice: { select: { imei: true } },
        assignedToVehicle: { select: { registrationNumber: true } },
      },
    });
    const enriched = rows.map(enrichSimCard);
    return {
      over80Usage: enriched.filter((s) => s.over80Alert),
      expiringSoon: enriched.filter((s) => s.expiryAlert30d),
      totalAlerts: enriched.filter((s) => s.over80Alert || s.expiryAlert30d).length,
    };
  }

  async createCard(tenantId: string, dto: SimCardInputDto, actorEmail = 'operator') {
    const iccid = validateIccid(dto.iccid);
    const imsi = validateOptionalImsi(dto.imsi);
    const carrierName = (dto.carrier ?? '1NCE').trim();
    const limitMb = Number(dto.dataPlanMb ?? dto.dataLimitMb ?? 500);
    if (!Number.isFinite(limitMb) || limitMb <= 0) {
      throw new BadRequestException('dataPlanMb / dataLimitMb must be > 0.');
    }

    const existing = await this.prisma.simCard.findUnique({
      where: { tenantId_iccid: { tenantId, iccid } },
    });
    if (existing && !existing.deletedAt) {
      throw new ConflictException(`SIM ICCID ${iccid} already exists in this workspace.`);
    }

    if (dto.phoneNumber?.trim()) {
      const dupPhone = await this.prisma.simCard.findFirst({
        where: { tenantId, phoneNumber: dto.phoneNumber.trim(), deletedAt: null },
      });
      if (dupPhone) {
        throw new ConflictException(`SIM phone number ${dto.phoneNumber.trim()} is already registered in this workspace.`);
      }
    }

    const carrierMeta = await this.prisma.simCarrier.findFirst({
      where: { tenantId, name: { contains: carrierName.split(' ')[0], mode: 'insensitive' } },
    });
    const apnDefaults = (carrierMeta?.apnDefaults ?? {}) as Record<string, string>;
    const rawPass = dto.apnPassword?.trim() || apnDefaults.password || null;

    const created = await this.prisma.simCard.create({
      data: {
        tenantId,
        iccid,
        imsi,
        phoneNumber: dto.phoneNumber?.trim() || null,
        carrier: carrierMeta?.name ?? carrierName,
        apn: dto.apn?.trim() || apnDefaults.apn || 'iot.1nce.net',
        apnUser: dto.apnUser?.trim() || apnDefaults.username || null,
        apnPassword: rawPass ? encryptSecret(rawPass) : null,
        dataLimitMb: limitMb,
        dataUsedMb: Math.max(0, Number(dto.dataUsedMb ?? 0)),
        status: dto.status && VALID_SIM_STATUSES.includes(dto.status.toUpperCase() as (typeof VALID_SIM_STATUSES)[number])
          ? dto.status.toUpperCase()
          : 'ACTIVE',
        assignedToDeviceId: dto.assignedToDeviceId || null,
        assignedToVehicleId: dto.assignedToVehicleId || null,
        activatedAt: new Date(),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : new Date(Date.now() + 365 * 86_400_000),
        notes: dto.notes?.trim() || null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: actorEmail,
        action: 'SIM_CARD_CREATED',
        entity: 'SimCard',
        entityId: created.id,
        meta: { iccid, carrier: created.carrier, dataLimitMb: limitMb },
      },
    });
    return enrichSimCard(created);
  }

  async updateCard(tenantId: string, id: string, dto: SimCardInputDto, actorEmail = 'operator') {
    const existing = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!existing) throw new NotFoundException('SIM card not found.');

    if (dto.assignedToDeviceId) {
      const dev = await this.prisma.gpsDevice.findFirst({ where: { id: dto.assignedToDeviceId, tenantId } });
      if (!dev) throw new NotFoundException('Assigned GPS device not found in tenant.');
    }
    if (dto.assignedToVehicleId) {
      const veh = await this.prisma.vehicle.findFirst({ where: { id: dto.assignedToVehicleId, tenantId } });
      if (!veh) throw new NotFoundException('Assigned vehicle not found in tenant.');
    }

    const status = dto.status ? dto.status.toUpperCase() : undefined;
    if (status && !VALID_SIM_STATUSES.includes(status as (typeof VALID_SIM_STATUSES)[number])) {
      throw new BadRequestException(`status must be one of: ${VALID_SIM_STATUSES.join(', ')}`);
    }

    const updated = await this.prisma.simCard.update({
      where: { id },
      data: {
        ...(dto.imsi !== undefined ? { imsi: validateOptionalImsi(dto.imsi) } : {}),
        ...(dto.phoneNumber !== undefined ? { phoneNumber: dto.phoneNumber?.trim() || null } : {}),
        ...(dto.carrier !== undefined ? { carrier: dto.carrier.trim() } : {}),
        ...(dto.apn !== undefined ? { apn: dto.apn.trim() } : {}),
        ...(dto.apnUser !== undefined ? { apnUser: dto.apnUser?.trim() || null } : {}),
        ...(dto.apnPassword !== undefined
          ? { apnPassword: dto.apnPassword?.trim() ? encryptSecret(dto.apnPassword.trim()) : null }
          : {}),
        ...(dto.dataPlanMb !== undefined || dto.dataLimitMb !== undefined
          ? { dataLimitMb: Number(dto.dataPlanMb ?? dto.dataLimitMb) }
          : {}),
        ...(dto.dataUsedMb !== undefined ? { dataUsedMb: Number(dto.dataUsedMb) } : {}),
        ...(status ? { status } : {}),
        ...(dto.assignedToDeviceId !== undefined ? { assignedToDeviceId: dto.assignedToDeviceId || null } : {}),
        ...(dto.assignedToVehicleId !== undefined ? { assignedToVehicleId: dto.assignedToVehicleId || null } : {}),
        ...(dto.expiresAt !== undefined ? { expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
      },
      include: {
        assignedToDevice: { select: { id: true, imei: true, model: true } },
        assignedToVehicle: { select: { id: true, registrationNumber: true, name: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: actorEmail,
        action: 'SIM_CARD_UPDATED',
        entity: 'SimCard',
        entityId: id,
        meta: { iccid: existing.iccid, assignedToDeviceId: updated.assignedToDeviceId, status: updated.status },
      },
    });
    return enrichSimCard(updated);
  }

  async softDeleteCard(tenantId: string, id: string, actorEmail = 'operator') {
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    if (sim.assignedToDeviceId || sim.assignedToVehicleId) {
      throw new ConflictException('Cannot delete an assigned SIM card. Unassign it from the device/vehicle first.');
    }
    await this.prisma.simCard.update({ where: { id }, data: { deletedAt: new Date(), status: 'EXPIRED' } });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: actorEmail, action: 'SIM_CARD_DELETED', entity: 'SimCard', entityId: id, meta: { iccid: sim.iccid } },
    });
    return { deleted: true, id };
  }

  async getUsageAndHistory(tenantId: string, id: string) {
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    const [usage, history] = await Promise.all([
      this.prisma.simDataUsage.findMany({
        where: { tenantId, simCardId: id },
        orderBy: { timestamp: 'asc' },
        take: 60,
      }),
      this.prisma.auditLog.findMany({
        where: { tenantId, entity: 'SimCard', entityId: id },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    return {
      sim: enrichSimCard(sim),
      usage: usage.map((u) => ({
        id: u.id,
        timestamp: u.timestamp.toISOString(),
        mbUsed: Number((Number(u.bytesUsed) / (1024 * 1024)).toFixed(2)),
        mbRemaining: Number((Number(u.bytesRemaining) / (1024 * 1024)).toFixed(2)),
        billingPeriodStart: u.billingPeriodStart.toISOString(),
        billingPeriodEnd: u.billingPeriodEnd.toISOString(),
      })),
      history,
    };
  }

  async revealApnPassword(tenantId: string, id: string, user: AuthenticatedUser | null) {
    if (process.env.NODE_ENV === 'production' && (!user || !['SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER'].includes(user.role.toUpperCase()))) {
      throw new ForbiddenException('Authorized admin/manager JWT role required to reveal APN credentials.');
    }
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: user?.email ?? 'dev-operator',
        action: 'SIM_APN_SECRET_REVEALED',
        entity: 'SimCard',
        entityId: id,
        meta: { iccidMasked: maskIccid(sim.iccid) },
      },
    });
    return {
      simId: id,
      apn: sim.apn,
      apnUser: sim.apnUser,
      apnPassword: decryptSecret(sim.apnPassword),
      warning: 'Retrieved via audited short-lived reveal endpoint. Do not log or share in plain text.',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
  }

  async setCarrierState(tenantId: string, id: string, action: 'suspend' | 'activate', actorEmail = 'operator') {
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');

    const carrierResult =
      action === 'suspend'
        ? await this.carrierService.suspendSim(sim.carrier, sim.iccid)
        : await this.carrierService.activateSim(sim.carrier, sim.iccid);

    const desiredStatus = action === 'suspend' ? 'SUSPENDED' : 'ACTIVE';
    const updated = await this.prisma.simCard.update({ where: { id }, data: { status: desiredStatus } });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: actorEmail,
        action: carrierResult.providerExecuted
          ? (action === 'suspend' ? 'SIM_SUSPENDED_CARRIER' : 'SIM_ACTIVATED_CARRIER')
          : (action === 'suspend' ? 'SIM_SUSPEND_REQUESTED_LOCAL_MOCK' : 'SIM_ACTIVATE_REQUESTED_LOCAL_MOCK'),
        entity: 'SimCard',
        entityId: id,
        meta: {
          iccidMasked: maskIccid(sim.iccid),
          executionMode: carrierResult.executionMode,
          providerExecuted: carrierResult.providerExecuted,
        },
      },
    });
    return {
      desiredStatus,
      localStatus: updated.status,
      carrierReportedStatus: carrierResult.carrierReportedStatus,
      executionMode: carrierResult.executionMode,
      providerExecuted: carrierResult.providerExecuted,
      sim: enrichSimCard(updated),
      carrierResult,
    };
  }

  async changePlan(tenantId: string, id: string, newLimitMb: number, actorEmail = 'operator') {
    if (!Number.isFinite(newLimitMb) || newLimitMb < 10) {
      throw new BadRequestException('newLimitMb must be at least 10 MB.');
    }
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    const carrierResult = await this.carrierService.changeDataPlan(sim.carrier, sim.iccid, newLimitMb);
    const updated = await this.prisma.simCard.update({ where: { id }, data: { dataLimitMb: newLimitMb } });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: actorEmail,
        action: 'SIM_PLAN_CHANGED',
        entity: 'SimCard',
        entityId: id,
        meta: { iccid: sim.iccid, oldLimitMb: sim.dataLimitMb, newLimitMb },
      },
    });
    return { sim: enrichSimCard(updated), carrierResult };
  }

  async getLiveCarrierData(tenantId: string, id: string) {
    const sim = await this.prisma.simCard.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!sim) throw new NotFoundException('SIM card not found.');
    const [status, usage] = await Promise.all([
      this.carrierService.getSimStatus(sim.carrier, sim.iccid),
      this.carrierService.getDataUsage(sim.carrier, sim.iccid),
    ]);
    return { simId: id, iccid: sim.iccid, carrier: sim.carrier, status, usage };
  }

  async bulkImport(tenantId: string, payload: { csv?: string; rows?: SimCardInputDto[] }, actorEmail = 'operator') {
    const parsedRows: SimCardInputDto[] = [...(payload.rows ?? [])];
    if (payload.csv) {
      const lines = payload.csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const startIdx = lines[0]?.toLowerCase().includes('iccid') ? 1 : 0;
      for (let i = startIdx; i < lines.length; i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        if (!cols[0]) continue;
        parsedRows.push({
          iccid: cols[0],
          imsi: cols[1] || undefined,
          carrier: cols[2] || '1NCE',
          apn: cols[3] || undefined,
          dataPlanMb: cols[4] ? Number(cols[4]) : 500,
          phoneNumber: cols[5] || undefined,
        });
      }
    }

    let created = 0;
    let skipped = 0;
    const errors: Array<{ row: number; iccid: string; error: string }> = [];
    for (let i = 0; i < parsedRows.length; i++) {
      try {
        const r = parsedRows[i];
        const phoneFormulaUnsafe =
          r.phoneNumber &&
          hasCsvFormulaPrefix(r.phoneNumber) &&
          !/^\+\d{7,15}$/.test(r.phoneNumber.trim());
        if (hasCsvFormulaPrefix(r.iccid) || hasCsvFormulaPrefix(r.apn) || hasCsvFormulaPrefix(r.carrier) || phoneFormulaUnsafe) {
          throw new BadRequestException('Rejected row containing spreadsheet formula prefix (=, +, -, @).');
        }
        if (r.carrier && !ALLOWED_CARRIER_NAMES.some((c) => r.carrier?.toUpperCase().includes(c.split(' ')[0]))) {
          throw new BadRequestException(`Unsupported or invalid carrier identifier: ${r.carrier}`);
        }
        await this.createCard(tenantId, r, actorEmail);
        created++;
      } catch (err) {
        if (err instanceof ConflictException) skipped++;
        else {
          errors.push({
            row: i + 1,
            iccid: parsedRows[i].iccid ?? '',
            error: err instanceof Error ? err.message : 'Invalid row',
          });
        }
      }
    }
    return { total: parsedRows.length, created, skipped, errors };
  }

  async exportCsv(tenantId: string): Promise<string> {
    const rows = await this.prisma.simCard.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        assignedToDevice: { select: { imei: true } },
        assignedToVehicle: { select: { registrationNumber: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    const header = 'ICCID,IMSI,PhoneNumber,Carrier,APN,DataUsedMB,DataPlanMB,Status,DeviceIMEI,VehicleReg,ExpiresAt,DataSource';
    const lines = rows.map((s) =>
      [
        sanitizeCsvCell(s.iccid),
        sanitizeCsvCell(s.imsi ?? ''),
        sanitizeCsvCell(s.phoneNumber ?? ''),
        sanitizeCsvCell(s.carrier),
        sanitizeCsvCell(s.apn),
        sanitizeCsvCell(s.dataUsedMb),
        sanitizeCsvCell(s.dataLimitMb),
        sanitizeCsvCell(s.status),
        sanitizeCsvCell(s.assignedToDevice?.imei ?? ''),
        sanitizeCsvCell(s.assignedToVehicle?.registrationNumber ?? ''),
        sanitizeCsvCell(s.expiresAt ? s.expiresAt.toISOString().slice(0, 10) : ''),
        sanitizeCsvCell(s.dataSource),
      ].join(','),
    );
    return [header, ...lines].join('\n');
  }
}

@Controller('api/sim')
export class SimManagementController {
  constructor(private readonly service: SimManagementService) {}

  @Get('cards')
  listCards(
    @TenantId() tenantId: string,
    @Query('carrier') carrier?: string,
    @Query('status') status?: string,
    @Query('assigned') assigned?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.listCards(tenantId, { carrier, status, assigned, search, page, pageSize });
  }

  @Get('alerts')
  alerts(@TenantId() tenantId: string) {
    return this.service.getAlerts(tenantId);
  }

  @Get('export')
  async exportCsv(@TenantId() tenantId: string, @Res() res: Response) {
    const csv = await this.service.exportCsv(tenantId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-sim-inventory.csv"');
    res.send(csv);
  }

  @Post('cards')
  createCard(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body: SimCardInputDto,
  ) {
    return this.service.createCard(tenantId, body, user?.email);
  }

  @Patch('cards/:id')
  updateCard(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: SimCardInputDto,
  ) {
    return this.service.updateCard(tenantId, id, body, user?.email);
  }

  @Delete('cards/:id')
  deleteCard(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
  ) {
    return this.service.softDeleteCard(tenantId, id, user?.email);
  }

  @Get('cards/:id/usage')
  usage(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.getUsageAndHistory(tenantId, id);
  }

  @Get('cards/:id/live-status')
  liveStatus(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.getLiveCarrierData(tenantId, id);
  }

  @Post('cards/:id/suspend')
  suspend(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
  ) {
    return this.service.setCarrierState(tenantId, id, 'suspend', user?.email);
  }

  @Post('cards/:id/activate')
  activate(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
  ) {
    return this.service.setCarrierState(tenantId, id, 'activate', user?.email);
  }

  @Post('cards/:id/plan')
  changePlan(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: { newLimitMb: number },
  ) {
    return this.service.changePlan(tenantId, id, Number(body.newLimitMb), user?.email);
  }

  @Post('cards/:id/reveal-apn-password')
  revealApnPassword(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
  ) {
    return this.service.revealApnPassword(tenantId, id, user);
  }

  @Post('bulk-import')
  bulkImport(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body: { csv?: string; rows?: SimCardInputDto[] },
  ) {
    return this.service.bulkImport(tenantId, body, user?.email);
  }
}

@Module({
  imports: [CarrierIntegrationModule],
  controllers: [SimManagementController],
  providers: [SimManagementService],
  exports: [SimManagementService],
})
export class SimManagementModule {}
