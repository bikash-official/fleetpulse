import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PLAN_MRR: Record<string, number> = {
  'PLAN-STARTER': 49,
  'PLAN-GROWTH': 149,
  'PLAN-BUSINESS': 499,
  'PLAN-ENTERPRISE': 1499,
};

@Controller('api/admin')
export class AdminController {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(user?: AuthenticatedUser) {
    if (process.env.NODE_ENV === 'production' && (!user || !['SUPER_ADMIN', 'ADMIN', 'OWNER'].includes(user.role))) {
      throw new ForbiddenException('Super-admin role required.');
    }
  }

  @Get('overview')
  async getOverview(@CurrentUser() user?: AuthenticatedUser) {
    this.assertAdmin(user);
    const [tenants, deviceStats, auditLogs] = await Promise.all([
      this.prisma.tenant.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { vehicles: true, gpsDevices: true, users: true } },
        },
      }),
      this.prisma.gpsDevice.groupBy({
        by: ['isOnline', 'isFaulty'],
        _count: { _all: true },
      }),
      this.prisma.auditLog.findMany({
        orderBy: { at: 'desc' },
        take: 40,
      }),
    ]);

    let online = 0;
    let offline = 0;
    let faulty = 0;
    for (const s of deviceStats) {
      if (s.isFaulty) faulty += s._count._all;
      else if (s.isOnline) online += s._count._all;
      else offline += s._count._all;
    }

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
      totalMrrAud,
      deviceHealth: { total: online + offline + faulty, online, offline, faulty },
      tenants: mappedTenants,
      auditLogs,
    };
  }

  @Patch('tenants/:id/status')
  async updateTenantStatus(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { isActive: boolean },
  ) {
    this.assertAdmin(user);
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

    await this.prisma.auditLog.create({
      data: {
        tenantId: id,
        userId: user?.userId ?? null,
        userEmail: user?.email ?? 'superadmin@fleetpulse.com.au',
        action: body.isActive ? 'TENANT_REACTIVATED' : 'TENANT_SUSPENDED',
        entity: 'Tenant',
        entityId: id,
      },
    });
    return updated;
  }

  @Get('resellers')
  listResellers(@CurrentUser() user: AuthenticatedUser | undefined) {
    this.assertAdmin(user);
    return this.prisma.reseller.findMany({
      include: { _count: { select: { tenants: true } } },
      orderBy: { name: 'asc' },
    });
  }

  @Post('resellers')
  createReseller(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body() body: { code?: string; name?: string; contactEmail?: string; region?: string; commissionPct?: number },
  ) {
    this.assertAdmin(user);
    return this.prisma.reseller.create({
      data: {
        code: String(body.code ?? `RES-${Date.now().toString(36).toUpperCase()}`).toUpperCase(),
        name: String(body.name ?? 'Partner Reseller'),
        contactEmail: String(body.contactEmail ?? 'partner@fleetpulse.com.au'),
        region: body.region ?? 'ap-southeast-2',
        commissionPct: Number(body.commissionPct ?? 15),
      },
    });
  }

  @Patch('tenants/:id/reseller')
  async assignReseller(
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { resellerId: string | null },
  ) {
    this.assertAdmin(user);
    return this.prisma.tenant.update({
      where: { id },
      data: { resellerId: body.resellerId || null },
      select: { id: true, name: true, resellerId: true },
    });
  }
}

@Module({ controllers: [AdminController] })
export class AdminModule {}
