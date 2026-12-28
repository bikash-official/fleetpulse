import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  type MiddlewareConsumer,
  Module,
  type NestMiddleware,
  type NestModule,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import { Roles } from '../auth/jwt-auth.guard.js';
import { CanonicalRole, isPlatformOwner, isResellerOrAbove, normalizeRole } from '../auth/roles.js';
import { CarrierIntegrationModule, CarrierIntegrationService } from '../carrier-integration/carrier-integration.module.js';
import { CurrentUser, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { parsePagination } from '../common/validation.js';
import { GatewayModule, GatewayService } from '../gateway/gateway.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PositionsWsService } from '../realtime/positions-ws.service.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { RedisService } from '../redis/redis.service.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { TelemetryEngineService } from '../telemetry/telemetry-engine.service.js';

const PLAN_MRR: Record<string, number> = {
  'PLAN-STARTER': 49,
  'PLAN-GROWTH': 149,
  'PLAN-BUSINESS': 499,
  'PLAN-ENTERPRISE': 1499,
};

function maskTail(val?: string | null): string | null {
  if (!val) return null;
  return val.length > 6 ? `••••${val.slice(-4)}` : '••••';
}

@Injectable()
export class AdminRequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('AdminAPI');

  use(req: Request, res: Response, next: NextFunction): void {
    const start = performance.now();
    res.on('finish', () => {
      const durationMs = Number((performance.now() - start).toFixed(1));
      const user = (req as Request & { user?: AuthenticatedUser }).user;
      const msg = `${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs}ms) role=${user?.role ?? 'anon'}`;
      if (res.statusCode >= 500) this.logger.error(msg);
      else if (res.statusCode >= 400 || durationMs > 1000) this.logger.warn(msg);
      else this.logger.log(msg);
    });
    next();
  }
}

@Roles('SUPER_ADMIN', 'RESELLER')
@Controller('api/admin')
export class AdminController {
  private readonly logger = new Logger(AdminController.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly gateway: GatewayService,
    private readonly positionsWs: PositionsWsService,
    private readonly telemetryEngine: TelemetryEngineService,
    private readonly carriers: CarrierIntegrationService,
  ) {}

  private assertAdmin(user?: AuthenticatedUser, allowReseller = true) {
    if (user) {
      const ok = allowReseller ? isResellerOrAbove(user.role) : isPlatformOwner(user.role);
      if (!ok) {
        throw new ForbiddenException(
          allowReseller
            ? 'Platform owner or reseller role required.'
            : 'Platform owner (SUPER_ADMIN) role required.',
        );
      }
      return;
    }
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('Platform owner role required.');
    }
  }

  /** Resolves tenant scoping for RESELLER callers (fail-closed if unmatched). Returns null for SUPER_ADMIN. */
  private async getAllowedTenantIds(user?: AuthenticatedUser): Promise<string[] | null> {
    if (!user || isPlatformOwner(user.role)) return null;
    if (normalizeRole(user.role) !== CanonicalRole.RESELLER) {
      throw new ForbiddenException('Platform owner or reseller role required.');
    }
    const reseller = await this.prisma.reseller.findFirst({
      where: { contactEmail: { equals: user.email, mode: 'insensitive' }, isActive: true },
      select: { id: true },
    });
    if (!reseller) return [];
    const tenants = await this.prisma.tenant.findMany({
      where: { resellerId: reseller.id },
      select: { id: true },
    });
    return tenants.map((t) => t.id);
  }

  private async runSafe<T>(label: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof HttpException) throw err;
      const detail = err instanceof Error ? err.message : String(err);
      this.logger.error(`Admin endpoint failure [${label}]: ${detail}`);
      throw new InternalServerErrorException({
        error: 'ADMIN_QUERY_FAILED',
        message: `Failed to load ${label}. Check PostgreSQL connectivity and server logs.`,
        endpoint: label,
      });
    }
  }

  @Get('health')
  async getHealth(@CurrentUser() user?: AuthenticatedUser) {
    const sys = await this.getSystemHealth(user);
    return {
      status: sys.overallStatus,
      backend: 'UP',
      database: sys.dependencies.postgresql,
      redis: sys.dependencies.redis,
      ...sys,
    };
  }

  @Get('system-health')
  async getSystemHealth(@CurrentUser() user?: AuthenticatedUser) {
    this.assertAdmin(user);

    const dbStart = performance.now();
    let dbStatus: 'HEALTHY' | 'DOWN' = 'HEALTHY';
    let dbLatencyMs: number | null = null;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbLatencyMs = Number((performance.now() - dbStart).toFixed(2));
    } catch {
      dbStatus = 'DOWN';
    }

    const [redisPing, traccarHealth, outboxGroups] = await Promise.all([
      this.redis.ping().catch(() => ({ ok: false, latencyMs: null })),
      this.telemetryEngine.checkHealth().catch(() => ({
        status: 'CONNECTION_FAILED' as const,
        online: false,
        configured: false,
        authReady: false,
        version: null,
        newServer: null,
        registrationEnabled: null,
        latencyMs: null,
        detail: 'Telemetry engine health check failed.',
        checkedAt: new Date().toISOString(),
      })),
      this.prisma.telemetryOutbox
        .groupBy({ by: ['status'], _count: { _all: true } })
        .catch(() => []),
    ]);

    const outboxCounts: Record<string, number> = { PENDING: 0, PROCESSING: 0, COMPLETED: 0, FAILED: 0 };
    for (const g of outboxGroups) {
      outboxCounts[g.status] = g._count._all;
    }

    const gw = this.gateway.getMetrics();
    const ws = this.positionsWs.getStats();
    const redisStatus: 'HEALTHY' | 'DEGRADED' = redisPing.ok ? 'HEALTHY' : 'DEGRADED';
    const traccarOpStatus: 'HEALTHY' | 'DEGRADED' | 'DOWN' | 'NOT_CONFIGURED' =
      traccarHealth.status === 'CONNECTED'
        ? 'HEALTHY'
        : traccarHealth.status === 'DISABLED' || traccarHealth.status === 'CONFIGURATION_ERROR'
          ? 'NOT_CONFIGURED'
          : traccarHealth.status === 'CONNECTION_FAILED'
            ? 'DOWN'
            : 'DEGRADED';

    const overallStatus: 'HEALTHY' | 'DEGRADED' | 'DOWN' =
      dbStatus === 'DOWN'
        ? 'DOWN'
        : redisStatus !== 'HEALTHY' || traccarOpStatus === 'DEGRADED' || traccarOpStatus === 'DOWN' || outboxCounts.FAILED > 0
          ? 'DEGRADED'
          : 'HEALTHY';

    const providers = [
      {
        name: 'Stripe Australia',
        status: process.env.STRIPE_SECRET_KEY?.startsWith('sk_') ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
        mode: process.env.STRIPE_SECRET_KEY?.startsWith('sk_') ? 'SANDBOX_OR_LIVE' : 'MOCKED',
      },
      {
        name: 'AWS SES / Twilio SMS',
        status: process.env.TWILIO_ACCOUNT_SID || process.env.AWS_SES_FROM ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
        mode: 'MOCKED',
      },
      {
        name: 'Xero / MYOB / QuickBooks',
        status: process.env.XERO_CLIENT_ID || process.env.MYOB_CLIENT_ID ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
        mode: 'MOCKED',
      },
      ...this.carriers.listProviders().map((c) => ({
        name: c.name,
        status: c.credentialsPresent ? 'CONFIGURED_UNVERIFIED' : 'NOT_CONFIGURED',
        mode: 'MOCKED',
      })),
    ];

    return {
      overallStatus,
      checkedAt: new Date().toISOString(),
      dependencies: {
        postgresql: { status: dbStatus, latencyMs: dbLatencyMs },
        redis: { status: redisStatus, latencyMs: redisPing.latencyMs },
        traccar: { status: traccarOpStatus, engineState: traccarHealth.status, version: traccarHealth.version, authReady: traccarHealth.authReady, latencyMs: traccarHealth.latencyMs, detail: traccarHealth.detail },
        nativeGateway: {
          status: gw.enabled && gw.listeners.every((l) => l.listening) ? 'HEALTHY' : gw.enabled ? 'DEGRADED' : 'NOT_CONFIGURED',
          enabled: gw.enabled,
          listeners: gw.listeners,
          connectedSockets: gw.connectedSockets,
          packetsReceived: gw.packetsReceived,
          malformedFrames: gw.malformedFrames,
          avgProcessingLatencyMs: gw.avgProcessingLatencyMs,
        },
        websocket: {
          status: 'HEALTHY',
          activeConnections: ws.activeConnections,
          uniqueTenants: ws.uniqueTenants,
          redisAvailable: ws.redisAvailable,
        },
        outbox: {
          status: outboxCounts.FAILED > 0 ? 'DEGRADED' : 'HEALTHY',
          counts: outboxCounts,
        },
      },
      externalProviders: providers,
    };
  }

  @Get('troubleshoot')
  async getTroubleshoot(@CurrentUser() user?: AuthenticatedUser) {
    return this.runSafe('troubleshoot', async () => {
      this.assertAdmin(user);
      const [health, faultyDevices, offlineCount, recentErrors] = await Promise.all([
        this.getSystemHealth(user),
        this.prisma.gpsDevice.findMany({
          where: { isFaulty: true },
          include: {
            tenant: { select: { name: true } },
            vehicle: { select: { registrationNumber: true } },
          },
          take: 25,
          orderBy: { updatedAt: 'desc' },
        }),
        this.prisma.gpsDevice.count({ where: { isOnline: false, isFaulty: false } }),
        this.prisma.deviceErrorLog.findMany({
          include: { gpsDevice: { select: { imei: true, model: true } } },
          orderBy: { at: 'desc' },
          take: 25,
        }),
      ]);

      return {
        checkedAt: new Date().toISOString(),
        overallStatus: health.overallStatus,
        dependencies: health.dependencies,
        summary: {
          faultyCount: faultyDevices.length,
          offlineCount,
          failedOutbox: health.dependencies.outbox.counts.FAILED ?? 0,
        },
        faultyDevices: faultyDevices.map((d) => ({
          id: d.id,
          imeiMasked: maskTail(d.imei),
          model: d.model ?? '—',
          protocol: d.protocol,
          tenant: d.tenant.name,
          vehicle: d.vehicle?.registrationNumber ?? 'Unassigned',
        })),
        recentErrors: recentErrors.map((e) => ({
          id: e.id,
          errorCode: e.errorCode,
          description: e.description,
          imeiMasked: maskTail(e.gpsDevice?.imei),
          model: e.gpsDevice?.model ?? null,
          at: e.at,
        })),
      };
    });
  }

  @Get('overview')
  async getOverview(@CurrentUser() user?: AuthenticatedUser) {
    return this.runSafe('overview', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const tenantWhere = allowedTenantIds ? { id: { in: allowedTenantIds } } : {};
      const scopedWhere = allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {};
      const [tenants, deviceStats, auditLogs, vehicleStats, ticketStats, outstandingInvoices, customerCount] =
        await Promise.all([
          this.prisma.tenant.findMany({
            where: tenantWhere,
            orderBy: { createdAt: 'desc' },
            include: {
              _count: { select: { vehicles: true, gpsDevices: true, users: true } },
            },
          }),
          this.prisma.gpsDevice.groupBy({
            by: ['isOnline', 'isFaulty'],
            where: scopedWhere,
            _count: { _all: true },
          }),
          this.prisma.auditLog.findMany({
            where: scopedWhere,
            orderBy: { at: 'desc' },
            take: 40,
          }),
          this.prisma.vehicle.groupBy({
            by: ['status'],
            where: { deletedAt: null, ...scopedWhere },
            _count: { _all: true },
          }),
          this.prisma.ticket.groupBy({
            by: ['status'],
            where: { deletedAt: null, ...scopedWhere },
            _count: { _all: true },
          }),
          this.prisma.invoice.aggregate({
            where: { status: { in: ['OPEN', 'PENDING', 'OVERDUE', 'UNPAID'] }, ...scopedWhere },
            _count: { _all: true },
            _sum: { totalAud: true },
          }),
          this.prisma.customer.count({ where: scopedWhere }),
        ]);

      let online = 0;
      let offline = 0;
      let faulty = 0;
      for (const s of deviceStats) {
        if (s.isFaulty) faulty += s._count._all;
        else if (s.isOnline) online += s._count._all;
        else offline += s._count._all;
      }

      const vByStatus: Record<string, number> = { RUNNING: 0, IDLE: 0, STOPPED: 0, INACTIVE: 0, NO_DATA: 0 };
      for (const vs of vehicleStats) vByStatus[vs.status] = vs._count._all;

      const tByStatus: Record<string, number> = {};
      for (const ts of ticketStats) tByStatus[ts.status] = ts._count._all;

      const mappedTenants = tenants.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        abn: t.abn,
        region: t.region,
        currency: t.currency,
        planCode: t.planCode,
        billingStatus: t.billingStatus,
        isActive: t.isActive,
        mrrAud: t.isActive ? (PLAN_MRR[t.planCode] ?? 0) : 0,
        vehicles: t._count.vehicles,
        devices: t._count.gpsDevices,
        users: t._count.users,
        createdAt: t.createdAt.toISOString(),
      }));

      const totalMrrAud = mappedTenants.reduce((s, t) => s + t.mrrAud, 0);
      return {
        totalTenants: mappedTenants.length,
        activeTenants: mappedTenants.filter((t) => t.isActive).length,
        totalCustomers: customerCount,
        totalVehicles: Object.values(vByStatus).reduce((a, b) => a + b, 0),
        vehiclesByStatus: vByStatus,
        totalMrrAud,
        outstandingInvoices: {
          count: outstandingInvoices._count._all,
          amountAud: Number((outstandingInvoices._sum.totalAud ?? 0).toFixed(2)),
        },
        ticketsByStatus: tByStatus,
        deviceHealth: { total: online + offline + faulty, online, offline, faulty },
        tenants: mappedTenants,
        auditLogs,
      };
    });
  }

  @Get('vehicles')
  async listVehicles(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('tenantId') tenantFilter?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    return this.runSafe('vehicles', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      if (allowedTenantIds && tenantFilter && !allowedTenantIds.includes(tenantFilter)) {
        return { page: 1, pageSize: 25, total: 0, vehicles: [] };
      }
      const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
      const q = search?.trim();
      const where = {
        deletedAt: null,
        ...(tenantFilter
          ? { tenantId: tenantFilter }
          : allowedTenantIds
            ? { tenantId: { in: allowedTenantIds } }
            : {}),
        ...(status ? { status: status.toUpperCase() as 'RUNNING' | 'IDLE' | 'STOPPED' | 'INACTIVE' | 'NO_DATA' } : {}),
        ...(q
          ? {
              OR: [
                { registrationNumber: { contains: q, mode: 'insensitive' as const } },
                { name: { contains: q, mode: 'insensitive' as const } },
                { companyName: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };
      const [total, vehicles] = await Promise.all([
        this.prisma.vehicle.count({ where }),
        this.prisma.vehicle.findMany({
          where,
          include: {
            tenant: { select: { id: true, name: true } },
            gpsDevice: { select: { imei: true, protocol: true, isOnline: true, isFaulty: true } },
          },
          orderBy: { updatedAt: 'desc' },
          skip,
          take: pageSize,
        }),
      ]);
      return {
        page,
        pageSize,
        total,
        vehicles: vehicles.map((v) => ({
          id: v.id,
          registrationNumber: v.registrationNumber,
          name: v.name,
          companyName: v.companyName,
          branchName: v.branchName,
          vehicleGroup: v.vehicleGroup,
          status: v.status,
          lastSpeedKmh: v.lastSpeedKmh,
          lastPositionAt: v.lastPositionAt?.toISOString() ?? null,
          tenant: v.tenant,
          device: v.gpsDevice
            ? {
                imeiMasked: maskTail(v.gpsDevice.imei),
                protocol: v.gpsDevice.protocol,
                isOnline: v.gpsDevice.isOnline,
                isFaulty: v.gpsDevice.isFaulty,
              }
            : null,
        })),
      };
    });
  }

  @Get('devices')
  async listDevices(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('search') search?: string,
    @Query('state') state?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    return this.runSafe('devices', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
      const q = search?.trim();
      const where = {
        ...(allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {}),
        ...(state === 'ONLINE' ? { isOnline: true, isFaulty: false } : {}),
        ...(state === 'OFFLINE' ? { isOnline: false, isFaulty: false } : {}),
        ...(state === 'FAULTY' ? { isFaulty: true } : {}),
        ...(q
          ? {
              OR: [
                { imei: { contains: q, mode: 'insensitive' as const } },
                { model: { contains: q, mode: 'insensitive' as const } },
                { protocol: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };
      const [total, devices] = await Promise.all([
        this.prisma.gpsDevice.count({ where }),
        this.prisma.gpsDevice.findMany({
          where,
          include: {
            tenant: { select: { id: true, name: true } },
            vehicle: { select: { id: true, registrationNumber: true } },
          },
          orderBy: { updatedAt: 'desc' },
          skip,
          take: pageSize,
        }),
      ]);
      return {
        page,
        pageSize,
        total,
        devices: devices.map((d) => ({
          id: d.id,
          imeiMasked: maskTail(d.imei),
          model: d.model ?? '—',
          protocol: d.protocol,
          isOnline: d.isOnline,
          isFaulty: d.isFaulty,
          lastCommunicationAt: d.lastCommunicationAt?.toISOString() ?? null,
          tenant: d.tenant,
          vehicle: d.vehicle,
        })),
      };
    });
  }

  @Get('subscriptions')
  async listSubscriptions(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.runSafe('subscriptions', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const [plans, tenants, invoices] = await Promise.all([
        this.prisma.tariffPlan.findMany({ orderBy: { monthlyPriceAud: 'asc' } }),
        this.prisma.tenant.findMany({
          where: allowedTenantIds ? { id: { in: allowedTenantIds } } : {},
          orderBy: { createdAt: 'desc' },
          select: { id: true, name: true, planCode: true, billingStatus: true, isActive: true, currency: true, _count: { select: { vehicles: true } } },
        }),
        this.prisma.invoice.findMany({
          where: allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {},
          orderBy: { issuedAt: 'desc' },
          take: 100,
          include: { tenant: { select: { id: true, name: true } } },
        }),
      ]);
      return {
        plans,
        subscriptions: tenants.map((t) => ({
          ...t,
          vehicles: t._count.vehicles,
          mrrAud: t.isActive ? (PLAN_MRR[t.planCode] ?? 0) : 0,
        })),
        invoices,
      };
    });
  }

  @Get('support')
  async listSupport(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.listTickets(user, status, search);
  }

  @Get('tickets')
  async listTickets(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.runSafe('tickets', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const q = search?.trim();
      const tickets = await this.prisma.ticket.findMany({
        where: {
          deletedAt: null,
          ...(allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {}),
          ...(status && status !== 'ALL' ? { status: status.toUpperCase() } : {}),
          ...(q
            ? {
                OR: [
                  { code: { contains: q, mode: 'insensitive' as const } },
                  { subject: { contains: q, mode: 'insensitive' as const } },
                ],
              }
            : {}),
        },
        include: { tenant: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 150,
      });
      return { total: tickets.length, tickets };
    });
  }

  @Get('customers')
  async listCustomers(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.runSafe('customers', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const tenantWhere = allowedTenantIds ? { id: { in: allowedTenantIds } } : {};
      const scopedWhere = allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {};
      const [tenants, customers, unlockers] = await Promise.all([
        this.prisma.tenant.findMany({
          where: tenantWhere,
          orderBy: { name: 'asc' },
          include: { _count: { select: { vehicles: true, users: true, customers: true } } },
        }),
        this.prisma.customer.findMany({
          where: scopedWhere,
          include: { tenant: { select: { id: true, name: true } }, _count: { select: { shipments: true } } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        this.prisma.eLogUnlockRequest.findMany({
          where: scopedWhere,
          orderBy: { createdAt: 'desc' },
          take: 50,
          include: { tenant: { select: { id: true, name: true } } },
        }),
      ]);
      return {
        tenants: tenants.map((t) => {
          const themeObj =
            t.themeJson && typeof t.themeJson === 'object' && !Array.isArray(t.themeJson)
              ? (t.themeJson as Record<string, unknown>)
              : null;
          const maxVehicles =
            typeof themeObj?.maxVehicles === 'number' ? themeObj.maxVehicles : null;
          return { ...t, maxVehicles };
        }),
        customers,
        unlockers,
      };
    });
  }

  @Get('users')
  async listUsers(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('group') group?: string,
  ) {
    return this.runSafe('users', async () => {
      this.assertAdmin(user);
      const allowedTenantIds = await this.getAllowedTenantIds(user);
      const scopedWhere = allowedTenantIds ? { tenantId: { in: allowedTenantIds } } : {};
      const users = await this.prisma.user.findMany({
        where: scopedWhere,
        select: {
          id: true,
          tenantId: true,
          name: true,
          email: true,
          role: true,
          deletedAt: true,
          createdAt: true,
          tenant: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      const installers = await this.prisma.technician.findMany({
        where: scopedWhere,
        include: { tenant: { select: { name: true } } },
        orderBy: { name: 'asc' },
        take: 100,
      });
      const safeUsers = users.map((u) => ({
        id: u.id,
        tenantId: u.tenantId,
        name: u.name,
        email: u.email,
        role: u.role,
        canonicalRole: normalizeRole(u.role),
        isActive: u.deletedAt === null,
        createdAt: u.createdAt,
        tenant: u.tenant,
      }));
      const backOffice = safeUsers.filter((u) => isResellerOrAbove(u.role));
      const customerUsers = safeUsers.filter((u) => !isResellerOrAbove(u.role));
      return {
        group: group ?? 'all',
        backOffice,
        customerUsers,
        installers,
        roleCatalog: ['SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER', 'DRIVER'],
      };
    });
  }

  @Get('logs')
  async listLogs(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Query('type') type = 'audit',
    @Query('limit') limitRaw?: string,
  ) {
    return this.runSafe('logs', async () => {
      this.assertAdmin(user);
      const take = Math.min(200, Math.max(10, Number(limitRaw ?? 80) || 80));
      const kind = type.toLowerCase();

      if (kind === 'login') {
        const items = await this.prisma.userAccessLog.findMany({
          where: (await this.getAllowedTenantIds(user)) ? { tenantId: { in: (await this.getAllowedTenantIds(user))! } } : {},
          orderBy: { at: 'desc' },
          take,
        });
        return { type: 'login', total: items.length, items };
      }
      const allowedIds = await this.getAllowedTenantIds(user);
      const logScope = allowedIds ? { tenantId: { in: allowedIds } } : {};
      if (kind === 'device') {
        const items = await this.prisma.deviceErrorLog.findMany({
          where: logScope,
          include: { gpsDevice: { select: { imei: true, model: true } } },
          orderBy: { at: 'desc' },
          take,
        });
        return {
          type: 'device',
          total: items.length,
          items: items.map((e) => ({
            id: e.id,
            tenantId: e.tenantId,
            gpsDeviceId: e.gpsDeviceId,
            errorCode: e.errorCode,
            description: e.description,
            at: e.at,
            gpsDevice: e.gpsDevice ? { model: e.gpsDevice.model, imeiMasked: maskTail(e.gpsDevice.imei) } : null,
            imeiMasked: maskTail(e.gpsDevice?.imei),
          })),
        };
      }
      if (kind === 'mobilizer') {
        const items = await this.prisma.commandLog.findMany({
          where: logScope,
          include: { vehicle: { select: { registrationNumber: true } } },
          orderBy: { sentAt: 'desc' },
          take,
        });
        return { type: 'mobilizer', total: items.length, items };
      }
      if (kind === 'otp') {
        const items = await this.prisma.auditLog.findMany({
          where: {
            ...logScope,
            OR: [{ action: { contains: 'OTP' } }, { action: { contains: 'MFA' } }, { action: { contains: '2FA' } }],
          },
          orderBy: { at: 'desc' },
          take,
        });
        return { type: 'otp', total: items.length, items };
      }
      if (kind === 'system') {
        const items = await this.prisma.telemetryOutbox.findMany({
          where: logScope,
          orderBy: { createdAt: 'desc' },
          take,
        });
        return { type: 'system', total: items.length, items };
      }

      const items = await this.prisma.auditLog.findMany({ where: logScope, orderBy: { at: 'desc' }, take });
      return { type: 'audit', total: items.length, items };
    });
  }

  @Roles('SUPER_ADMIN')
  @Post('tenants')
  async createTenant(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body()
    body: {
      companyName?: string;
      ownerEmail?: string;
      ownerName?: string;
      tier?: string;
      maxVehicles?: number;
      region?: string;
    },
  ) {
    return this.runSafe('create-tenant', async () => {
      this.assertAdmin(user, false);
      const companyName = String(body.companyName ?? '').trim();
      const ownerEmail = String(body.ownerEmail ?? '').trim().toLowerCase();
      const ownerName = String(body.ownerName ?? '').trim() || `${companyName} Owner`;
      if (companyName.length < 2) {
        throw new BadRequestException('Company name must be at least 2 characters.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
        throw new BadRequestException('A valid owner email address is required.');
      }

      const tierMap: Record<string, { planCode: string; defaultMax: number; label: string }> = {
        STARTER: { planCode: 'PLAN-STARTER', defaultMax: 25, label: 'Starter' },
        'PLAN-STARTER': { planCode: 'PLAN-STARTER', defaultMax: 25, label: 'Starter' },
        GROWTH: { planCode: 'PLAN-GROWTH', defaultMax: 100, label: 'Growth' },
        'PLAN-GROWTH': { planCode: 'PLAN-GROWTH', defaultMax: 100, label: 'Growth' },
        BUSINESS: { planCode: 'PLAN-BUSINESS', defaultMax: 250, label: 'Business' },
        'PLAN-BUSINESS': { planCode: 'PLAN-BUSINESS', defaultMax: 250, label: 'Business' },
        ENTERPRISE: { planCode: 'PLAN-ENTERPRISE', defaultMax: 2500, label: 'Enterprise' },
        'PLAN-ENTERPRISE': { planCode: 'PLAN-ENTERPRISE', defaultMax: 2500, label: 'Enterprise' },
      };
      const tierKey = String(body.tier ?? 'BUSINESS').trim().toUpperCase();
      const tierConfig = tierMap[tierKey];
      if (!tierConfig) {
        throw new BadRequestException('Subscription tier must be Starter, Business, or Enterprise.');
      }

      const maxVehicles =
        body.maxVehicles === undefined || body.maxVehicles === null
          ? tierConfig.defaultMax
          : Number(body.maxVehicles);
      if (!Number.isInteger(maxVehicles) || maxVehicles < 1 || maxVehicles > 100000) {
        throw new BadRequestException('Max vehicles limit must be a whole number between 1 and 100,000.');
      }

      const existingOwner = await this.prisma.user.findFirst({
        where: { email: ownerEmail, deletedAt: null },
        select: { id: true },
      });
      if (existingOwner) {
        throw new ConflictException('A user with this owner email already exists.');
      }

      const slugBase = companyName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'tenant';
      const suffix = randomBytes(3).toString('hex');
      const slug = `${slugBase}-${suffix}`;
      const region = body.region?.trim() || 'ap-southeast-2';
      const tempSecret = `${randomBytes(18).toString('base64url')}!A1`;
      const passwordHash = await bcrypt.hash(tempSecret, 12);

      const provisioned = await this.prisma.$transaction(async (tx) => {
        const tenant = await tx.tenant.create({
          data: {
            id: `tenant_${slugBase}_${Date.now().toString(36)}_${suffix}`,
            name: companyName,
            slug,
            region,
            isActive: true,
            planCode: tierConfig.planCode,
            billingStatus: 'ACTIVE',
            themeJson: { maxVehicles, provisionedBy: user?.email ?? 'superadmin@fleetpulse.com.au' },
          },
          select: {
            id: true,
            name: true,
            slug: true,
            region: true,
            planCode: true,
            billingStatus: true,
            isActive: true,
            createdAt: true,
          },
        });

        const owner = await tx.user.create({
          data: {
            tenantId: tenant.id,
            email: ownerEmail,
            name: ownerName,
            role: 'OWNER',
            passwordHash,
            mustChangePassword: true,
          },
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            mustChangePassword: true,
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: tenant.id,
            userId: null,
            userEmail: user?.email ?? 'superadmin@fleetpulse.com.au',
            action: 'TENANT_PROVISIONED',
            entity: 'Tenant',
            entityId: tenant.id,
            afterJson: {
              companyName,
              ownerEmail,
              planCode: tierConfig.planCode,
              maxVehicles,
            },
          },
        });

        return { tenant, owner };
      });

      this.logger.log(
        `[MockWelcomeEmail] Dispatched onboarding invite to ${ownerEmail} for tenant="${companyName}" (${provisioned.tenant.id}) tier=${tierConfig.label} maxVehicles=${maxVehicles}. One-time password setup required.`,
      );

      return {
        tenant: { ...provisioned.tenant, maxVehicles },
        owner: provisioned.owner,
        welcomeEmail: {
          status: 'MOCK_DISPATCHED',
          recipient: ownerEmail,
          note: 'Welcome invite logged via server adapter; owner must set password on first login.',
        },
      };
    });
  }

  @Roles('SUPER_ADMIN')
  @Patch('tenants/:id/status')
  async updateTenantStatus(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    return this.runSafe('tenant-status', async () => {
      this.assertAdmin(user, false);
      const existing = await this.prisma.tenant.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Tenant not found.');

      const updated = await this.prisma.tenant.update({
        where: { id },
        data: {
          isActive: Boolean(body.isActive),
          billingStatus: body.isActive ? 'ACTIVE' : 'SUSPENDED',
        },
        select: { id: true, name: true, isActive: true, billingStatus: true },
      });

      const foundUser = user?.userId
        ? await this.prisma.user.findFirst({ where: { id: user.userId, tenantId: id }, select: { id: true } })
        : null;
      await this.prisma.auditLog.create({
        data: {
          tenantId: id,
          userId: foundUser?.id ?? null,
          userEmail: user?.email ?? 'superadmin@fleetpulse.com.au',
          action: body.isActive ? 'TENANT_REACTIVATED' : 'TENANT_SUSPENDED',
          entity: 'Tenant',
          entityId: id,
        },
      });
      return updated;
    });
  }

  @Get('partners')
  async listPartners(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.listResellers(user);
  }

  @Get('resellers')
  async listResellers(@CurrentUser() user: AuthenticatedUser | undefined) {
    return this.runSafe('resellers', async () => {
      this.assertAdmin(user);
      const isOwner = !user || isPlatformOwner(user.role);
      return this.prisma.reseller.findMany({
        where: isOwner
          ? {}
          : { contactEmail: { equals: user.email, mode: 'insensitive' } },
        include: { _count: { select: { tenants: true } } },
        orderBy: { name: 'asc' },
      });
    });
  }

  @Roles('SUPER_ADMIN')
  @Post('resellers')
  createReseller(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: { code?: string; name?: string; contactEmail?: string; region?: string; commissionPct?: number },
  ) {
    this.assertAdmin(user, false);
    const commission = Number(body.commissionPct ?? 15);
    if (!Number.isFinite(commission) || commission < 0 || commission > 100) {
      throw new BadRequestException('commissionPct must be between 0 and 100.');
    }
    const name = String(body.name ?? 'Partner Reseller').trim();
    const contactEmail = String(body.contactEmail ?? 'partner@fleetpulse.com.au').trim();
    if (!name || !contactEmail.includes('@')) {
      throw new BadRequestException('Valid reseller name and contactEmail are required.');
    }
    return this.runSafe('create-reseller', async () =>
      this.prisma.reseller.create({
        data: {
          code: String(body.code ?? `RES-${Date.now().toString(36).toUpperCase()}`).trim().toUpperCase(),
          name,
          contactEmail,
          region: body.region ?? 'ap-southeast-2',
          commissionPct: commission,
        },
      }),
    );
  }

  @Roles('SUPER_ADMIN')
  @Patch('tenants/:id/reseller')
  async assignReseller(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { resellerId: string | null },
  ) {
    return this.runSafe('assign-reseller', async () => {
      this.assertAdmin(user, false);
      return this.prisma.tenant.update({
        where: { id },
        data: { resellerId: body.resellerId || null },
        select: { id: true, name: true, resellerId: true },
      });
    });
  }
}

@Module({
  imports: [GatewayModule, RealtimeModule, TelemetryModule, CarrierIntegrationModule],
  controllers: [AdminController],
})
export class AdminModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AdminRequestLoggerMiddleware).forRoutes(AdminController);
  }
}
