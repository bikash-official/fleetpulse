import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../auth/jwt-auth.guard.js';
import { assertSafeWebhookUrl, maskCardNumber } from '../common/ssrf-guard.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const MAX_PAGE_LIMIT = 200;
const MAX_IMPORT_ROWS = 500;
const ALLOWED_ZAPIER_EVENTS = ['NEW_ALERT', 'NEW_TRIP', 'NEW_FUEL_RECORD'] as const;

function parseLimit(raw?: string, fallback = 100): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), MAX_PAGE_LIMIT);
}

function parseOffset(raw?: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function parseValidDate(raw?: string): Date {
  if (!raw) return new Date();
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`Invalid timestamp: ${raw}`);
  }
  return d;
}

@Roles('SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER')
@Controller('api/integrations')
export class IntegrationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async getOverview(@TenantId() tenantId: string) {
    const [fuelCount, lastFuel, tollCount, lastToll, zapierCount, lastZap, accountingRows, driverCount] =
      await Promise.all([
        this.prisma.fuelCardTransaction.count({ where: { tenantId } }),
        this.prisma.fuelCardTransaction.findFirst({
          where: { tenantId },
          orderBy: { transactionAt: 'desc' },
          select: { transactionAt: true },
        }),
        this.prisma.tollTransaction.count({ where: { tenantId } }),
        this.prisma.tollTransaction.findFirst({
          where: { tenantId },
          orderBy: { crossedAt: 'desc' },
          select: { crossedAt: true },
        }),
        this.prisma.zapierSubscription.count({ where: { tenantId, active: true } }),
        this.prisma.zapierSubscription.findFirst({
          where: { tenantId },
          orderBy: { updatedAt: 'desc' },
          select: { updatedAt: true },
        }),
        this.prisma.accountingConnection.findMany({
          where: { tenantId },
          select: { provider: true, connected: true, autoSync: true, lastSyncedAt: true },
        }),
        this.prisma.driver.count({ where: { tenantId, deletedAt: null } }),
      ]);

    const xeroConfigured = Boolean(process.env.XERO_CLIENT_ID && process.env.XERO_CLIENT_SECRET);
    const myobConfigured = Boolean(process.env.MYOB_CLIENT_ID && process.env.MYOB_CLIENT_SECRET);
    const tfnswConfigured = Boolean(process.env.TFNSW_API_KEY);
    const shellConfigured = Boolean(process.env.SHELL_API_KEY);
    const bpConfigured = Boolean(process.env.BP_CLIENT_ID && process.env.BP_CLIENT_SECRET);

    return {
      tenantId,
      counts: {
        fuelCardTransactions: fuelCount,
        tollTransactions: tollCount,
        zapierSubscriptions: zapierCount,
        drivers: driverCount,
      },
      lastActivity: {
        fuelCards: lastFuel?.transactionAt ?? null,
        tolls: lastToll?.crossedAt ?? null,
        zapier: lastZap?.updatedAt ?? null,
      },
      providers: [
        { code: 'AMPOL', category: 'FUEL_CARD', name: 'Ampol Cardlock', status: 'CSV_IMPORT_ONLY', apiAvailable: false, note: 'No public self-serve REST API; CSV import supported (native Xero/MYOB via myAmpol portal).' },
        { code: 'BP', category: 'FUEL_CARD', name: 'BP Plus', status: bpConfigured ? 'PENDING_ADAPTER' : 'CSV_IMPORT_ONLY', apiAvailable: true, note: 'bp API Marketplace requires ANZ OAuth2 client credentials approval; CSV import supported.' },
        { code: 'CALTEX', category: 'FUEL_CARD', name: 'Caltex StarCard', status: 'CSV_IMPORT_ONLY', apiAvailable: false, note: 'CSV statement import supported; legacy Caltex network aligns with Ampol/Chevron B2B feeds.' },
        { code: 'VIVA', category: 'FUEL_CARD', name: 'Viva Energy (Shell Card)', status: shellConfigured ? 'PENDING_ADAPTER' : 'CSV_IMPORT_ONLY', apiAvailable: true, note: 'Shell Developer Portal provides Card Transaction Data API upon commercial onboarding; CSV import supported.' },
        { code: 'LINKT', category: 'TOLL', name: 'Linkt (Transurban)', status: 'CSV_IMPORT_ONLY', apiAvailable: false, note: 'No public self-serve account transaction API; commercial B2B feed or CSV import required.' },
        { code: 'ETOLL', category: 'TOLL', name: 'E-Toll (Transport for NSW)', status: tfnswConfigured ? 'PRICING_API_ONLY' : 'CSV_IMPORT_ONLY', apiAvailable: false, note: 'TfNSW Open Data exposes Toll Calculator pricing only; account statements require CSV or corporate B2B SFTP.' },
        { code: 'NORTHCONNEX', category: 'TOLL', name: 'NorthConnex', status: tfnswConfigured ? 'PRICING_API_ONLY' : 'CSV_IMPORT_ONLY', apiAvailable: false, note: 'Transurban-operated motorway; no public transaction API; CSV import supported.' },
        {
          code: 'XERO',
          category: 'ACCOUNTING',
          name: 'Xero',
          status: xeroConfigured ? 'OAUTH_READY' : 'PENDING_CREDENTIALS',
          apiAvailable: true,
          connected: Boolean(accountingRows.find((r) => r.provider === 'XERO' && r.connected && xeroConfigured)),
          lastSyncedAt: accountingRows.find((r) => r.provider === 'XERO')?.lastSyncedAt ?? null,
          note: xeroConfigured ? 'OAuth credentials detected; live REST sync pending token exchange implementation.' : 'Requires XERO_CLIENT_ID, XERO_CLIENT_SECRET, XERO_REDIRECT_URI, and ACCOUNTING_ENC_KEY.',
        },
        {
          code: 'MYOB',
          category: 'ACCOUNTING',
          name: 'MYOB Business',
          status: myobConfigured ? 'OAUTH_READY' : 'PENDING_CREDENTIALS',
          apiAvailable: true,
          connected: Boolean(accountingRows.find((r) => r.provider === 'MYOB' && r.connected && myobConfigured)),
          lastSyncedAt: accountingRows.find((r) => r.provider === 'MYOB')?.lastSyncedAt ?? null,
          note: myobConfigured ? 'OAuth credentials detected; live REST sync pending token exchange implementation.' : 'Requires MYOB_CLIENT_ID, MYOB_CLIENT_SECRET, MYOB_REDIRECT_URI, and ACCOUNTING_ENC_KEY.',
        },
        {
          code: 'ZAPIER',
          category: 'AUTOMATION',
          name: 'Zapier Webhooks',
          status: 'SUBSCRIPTIONS_ONLY',
          apiAvailable: true,
          activeSubscriptions: zapierCount,
          note: 'HTTPS subscriptions saved with SSRF checks. Outbound dispatch worker for NEW_ALERT, NEW_TRIP, and NEW_FUEL_RECORD is pending wiring.',
        },
      ],
    };
  }

  // ---- Phase 10.1: Fuel Cards (Ampol, BP, Caltex, Viva) ----
  @Get('fuel-cards')
  async listFuelCards(
    @TenantId() tenantId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    const rows = await this.prisma.fuelCardTransaction.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { transactionAt: 'desc' },
      take: parseLimit(limit),
      skip: parseOffset(offset),
    });
    return rows.map((r) => ({ ...r, cardNumber: maskCardNumber(r.cardNumber) }));
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('fuel-cards/import')
  async importFuelCards(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body()
    body: {
      rows: Array<{
        provider: string;
        cardNumber: string;
        transactionAt?: string;
        liters: number;
        amountAud: number;
        station?: string;
        registrationNumber?: string;
      }>;
    },
  ) {
    if (!Array.isArray(body?.rows) || body.rows.length === 0) {
      throw new BadRequestException('rows must be a non-empty array.');
    }
    if (body.rows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`Maximum ${MAX_IMPORT_ROWS} rows per import batch.`);
    }

    let created = 0;
    let matched = 0;
    let skippedDuplicates = 0;
    for (const r of body.rows) {
      const liters = Number(r.liters);
      const amountAud = Number(r.amountAud);
      if (!Number.isFinite(liters) || liters < 0 || !Number.isFinite(amountAud) || amountAud < 0) {
        throw new BadRequestException('liters and amountAud must be non-negative finite numbers.');
      }
      const provider = String(r.provider || 'AMPOL').trim().toUpperCase();
      const maskedCard = maskCardNumber(r.cardNumber);
      const transactionAt = parseValidDate(r.transactionAt);

      const duplicate = await this.prisma.fuelCardTransaction.findFirst({
        where: { tenantId, provider, cardNumber: maskedCard, transactionAt, amountAud },
        select: { id: true },
      });
      if (duplicate) {
        skippedDuplicates++;
        continue;
      }

      const veh = r.registrationNumber?.trim()
        ? await this.prisma.vehicle.findFirst({
            where: { tenantId, registrationNumber: r.registrationNumber.trim(), deletedAt: null },
          })
        : null;

      await this.prisma.fuelCardTransaction.create({
        data: {
          tenantId,
          vehicleId: veh?.id ?? null,
          provider,
          cardNumber: maskedCard,
          transactionAt,
          liters,
          amountAud,
          station: r.station?.trim() || null,
          matchedStatus: veh ? 'MATCHED' : 'UNMATCHED',
        },
      });
      created++;
      if (veh) matched++;
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'FUEL_CARD_IMPORT',
        entity: 'FuelCardTransaction',
        userEmail: user?.email ?? 'system',
        meta: { created, matched, skippedDuplicates, batchSize: body.rows.length },
      },
    });
    return { created, matched, unmatched: created - matched, skippedDuplicates };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('fuel-cards/:id/reconcile')
  async reconcileFuelCard(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
  ) {
    const tx = await this.prisma.fuelCardTransaction.findFirst({ where: { id, tenantId } });
    if (!tx) throw new NotFoundException('Fuel card transaction not found.');
    const updated = await this.prisma.fuelCardTransaction.update({
      where: { id },
      data: { matchedStatus: 'RECONCILED' },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'FUEL_CARD_RECONCILED',
        entity: 'FuelCardTransaction',
        entityId: id,
        userEmail: user?.email ?? 'system',
      },
    });
    return { ...updated, cardNumber: maskCardNumber(updated.cardNumber) };
  }

  // ---- Phase 10.2: Toll Roads (Linkt, E-Toll, NorthConnex) ----
  @Get('tolls')
  listTolls(
    @TenantId() tenantId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.prisma.tollTransaction.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { crossedAt: 'desc' },
      take: parseLimit(limit),
      skip: parseOffset(offset),
    });
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('tolls/import')
  async importTolls(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body()
    body: {
      rows: Array<{
        provider: string;
        tagNumber: string;
        gantry: string;
        amountAud: number;
        crossedAt?: string;
        registrationNumber?: string;
      }>;
    },
  ) {
    if (!Array.isArray(body?.rows) || body.rows.length === 0) {
      throw new BadRequestException('rows must be a non-empty array.');
    }
    if (body.rows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`Maximum ${MAX_IMPORT_ROWS} rows per import batch.`);
    }

    let created = 0;
    let skippedDuplicates = 0;
    for (const r of body.rows) {
      const amountAud = Number(r.amountAud);
      if (!Number.isFinite(amountAud) || amountAud < 0) {
        throw new BadRequestException('amountAud must be a non-negative finite number.');
      }
      const provider = String(r.provider || 'LINKT').trim().toUpperCase();
      const tagNumber = String(r.tagNumber || '').trim();
      const gantry = String(r.gantry || '').trim();
      if (!tagNumber || !gantry) {
        throw new BadRequestException('tagNumber and gantry are required for toll rows.');
      }
      const crossedAt = parseValidDate(r.crossedAt);

      const duplicate = await this.prisma.tollTransaction.findFirst({
        where: { tenantId, provider, tagNumber, gantry, crossedAt, amountAud },
        select: { id: true },
      });
      if (duplicate) {
        skippedDuplicates++;
        continue;
      }

      const veh = r.registrationNumber?.trim()
        ? await this.prisma.vehicle.findFirst({
            where: { tenantId, registrationNumber: r.registrationNumber.trim(), deletedAt: null },
          })
        : null;
      await this.prisma.tollTransaction.create({
        data: {
          tenantId,
          vehicleId: veh?.id ?? null,
          provider,
          tagNumber,
          gantry,
          crossedAt,
          amountAud,
          allocated: Boolean(veh),
        },
      });
      created++;
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'TOLL_IMPORT',
        entity: 'TollTransaction',
        userEmail: user?.email ?? 'system',
        meta: { created, skippedDuplicates, batchSize: body.rows.length },
      },
    });
    return { created, skippedDuplicates };
  }

  // ---- Phase 10.4: Zapier Subscriptions ----
  @Get('zapier/subscriptions')
  listZapier(
    @TenantId() tenantId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.prisma.zapierSubscription.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: parseLimit(limit),
      skip: parseOffset(offset),
    });
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('zapier/subscriptions')
  async subscribeZapier(
    @TenantId() tenantId: string,
    @Body() body: { eventType: string; targetUrl: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    if (!(ALLOWED_ZAPIER_EVENTS as readonly string[]).includes(body?.eventType)) {
      throw new BadRequestException('eventType must be NEW_ALERT|NEW_TRIP|NEW_FUEL_RECORD and targetUrl must use https://.');
    }
    const parsed = assertSafeWebhookUrl(body.targetUrl);
    const created = await this.prisma.zapierSubscription.create({
      data: { tenantId, eventType: body.eventType, targetUrl: parsed.toString(), active: true },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'ZAPIER_SUBSCRIPTION_CREATED',
        entity: 'ZapierSubscription',
        entityId: created.id,
        userEmail: user?.email ?? 'system',
        meta: { eventType: created.eventType, host: parsed.hostname },
      },
    });
    return created;
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Delete('zapier/subscriptions/:id')
  async deleteZapier(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const row = await this.prisma.zapierSubscription.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Subscription not found.');
    const deleted = await this.prisma.zapierSubscription.delete({ where: { id } });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        action: 'ZAPIER_SUBSCRIPTION_DELETED',
        entity: 'ZapierSubscription',
        entityId: id,
        userEmail: user?.email ?? 'system',
        meta: { eventType: row.eventType },
      },
    });
    return deleted;
  }
}

@Module({ controllers: [IntegrationsController] })
export class IntegrationsModule {}
