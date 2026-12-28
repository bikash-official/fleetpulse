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
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Roles } from '../auth/jwt-auth.guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const HVNL_SCHEDULE_4_COMPONENTS = [
  'Brakes (Service & Park)',
  'Tyres & Wheels',
  'Lights & Reflectors',
  'Steering Mechanism',
  'Mirrors & Visibility',
  'Horn / Warning Device',
  'Windscreen & Wipers',
  'Seatbelts & Restraints',
  'Coupling / Fifth Wheel',
  'Load Restraint Equipment',
  'Fire Extinguisher',
  'First Aid Kit & Triangles',
];

export interface AccountingProvider {
  readonly name: 'XERO' | 'MYOB';
  isConfigured(): boolean;
  requiredEnvVars(): string[];
  buildAuthorizeUrl(tenantId: string): { url: string; state: string; codeChallenge: string; mode: 'unconfigured' | 'oauth-ready' };
  syncInvoice(invoiceNumber: string, totalAud: number, gstAud: number): Promise<{ externalId: string; status: string; mode: 'live' }>;
  syncExpense(category: string, amountAud: number): Promise<{ externalId: string; status: string }>;
  syncVehicleAsset(registration: string, makeModel: string): Promise<{ externalId: string }>;
  pullChartOfAccounts(): Promise<Array<{ code: string; name: string; type: string }>>;
}

export class XeroAdapter implements AccountingProvider {
  readonly name = 'XERO' as const;
  isConfigured(): boolean {
    return Boolean(process.env.XERO_CLIENT_ID && process.env.XERO_CLIENT_SECRET && process.env.XERO_REDIRECT_URI);
  }
  requiredEnvVars(): string[] {
    return ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'XERO_REDIRECT_URI', 'ACCOUNTING_ENC_KEY'];
  }
  buildAuthorizeUrl(_tenantId: string) {
    const state = randomBytes(16).toString('hex');
    const codeChallenge = createHash('sha256').update(state).digest('base64url');
    if (!this.isConfigured()) {
      return { url: '', state, codeChallenge, mode: 'unconfigured' as const };
    }
    const redirect = encodeURIComponent(process.env.XERO_REDIRECT_URI!);
    const url = `https://login.xero.com/identity/connect/authorize?response_type=code&client_id=${encodeURIComponent(process.env.XERO_CLIENT_ID!)}&redirect_uri=${redirect}&scope=openid%20profile%20email%20offline_access%20accounting.transactions%20accounting.settings&state=${state}&code_challenge=${codeChallenge}&code_challenge_method=S256`;
    return { url, state, codeChallenge, mode: 'oauth-ready' as const };
  }
  async syncInvoice(_invoiceNumber: string, _totalAud: number, _gstAud: number): Promise<{ externalId: string; status: string; mode: 'live' }> {
    throw new ServiceUnavailableException('Live Xero invoice sync is not implemented yet — OAuth2 token exchange and REST API call are pending configuration.');
  }
  async syncExpense(_category: string): Promise<{ externalId: string; status: string }> {
    throw new ServiceUnavailableException('Live Xero expense sync is not implemented yet.');
  }
  async syncVehicleAsset(_registration: string): Promise<{ externalId: string }> {
    throw new ServiceUnavailableException('Live Xero asset sync is not implemented yet.');
  }
  async pullChartOfAccounts() {
    return [];
  }
}

export class MyobAdapter implements AccountingProvider {
  readonly name = 'MYOB' as const;
  isConfigured(): boolean {
    return Boolean(process.env.MYOB_CLIENT_ID && process.env.MYOB_CLIENT_SECRET && process.env.MYOB_REDIRECT_URI);
  }
  requiredEnvVars(): string[] {
    return ['MYOB_CLIENT_ID', 'MYOB_CLIENT_SECRET', 'MYOB_REDIRECT_URI', 'ACCOUNTING_ENC_KEY'];
  }
  buildAuthorizeUrl(_tenantId: string) {
    const state = randomBytes(16).toString('hex');
    const codeChallenge = createHash('sha256').update(state).digest('base64url');
    if (!this.isConfigured()) {
      return { url: '', state, codeChallenge, mode: 'unconfigured' as const };
    }
    const redirect = encodeURIComponent(process.env.MYOB_REDIRECT_URI!);
    const url = `https://secure.myob.com/oauth2/v1/authorize?response_type=code&client_id=${encodeURIComponent(process.env.MYOB_CLIENT_ID!)}&redirect_uri=${redirect}&scope=CompanyFile&state=${state}`;
    return { url, state, codeChallenge, mode: 'oauth-ready' as const };
  }
  async syncInvoice(_invoiceNumber: string): Promise<{ externalId: string; status: string; mode: 'live' }> {
    throw new ServiceUnavailableException('Live MYOB invoice sync is not implemented yet — OAuth2 token exchange and REST API call are pending configuration.');
  }
  async syncExpense(_category: string): Promise<{ externalId: string; status: string }> {
    throw new ServiceUnavailableException('Live MYOB expense sync is not implemented yet.');
  }
  async syncVehicleAsset(_registration: string): Promise<{ externalId: string }> {
    throw new ServiceUnavailableException('Live MYOB asset sync is not implemented yet.');
  }
  async pullChartOfAccounts() {
    return [];
  }
}

@Controller('api/dvir')
export class DvirController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('components')
  getComponents() {
    return { standard: 'AU HVNL Schedule 4', components: HVNL_SCHEDULE_4_COMPONENTS };
  }

  @Get()
  list(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.prisma.dvirReport.findMany({
      where: {
        tenantId,
        ...(status ? { status: status.toUpperCase() } : {}),
        ...(vehicleId ? { vehicleId } : {}),
        ...(driverId ? { driverId } : {}),
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true, isImmobilized: true } },
        driver: { select: { name: true, licenseNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get('vehicle/:id/history')
  vehicleHistory(@TenantId() tenantId: string, @Param('id') vehicleId: string) {
    return this.prisma.dvirReport.findMany({
      where: { tenantId, vehicleId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  @Get('defects/summary')
  async defectsSummary(@TenantId() tenantId: string) {
    const reports = await this.prisma.dvirReport.findMany({
      where: { tenantId },
      select: { status: true, defects: true },
    });
    const byComponent: Record<string, number> = {};
    for (const r of reports) {
      const list = Array.isArray(r.defects) ? (r.defects as Array<{ component?: string }>) : [];
      for (const d of list) {
        const key = d.component || 'Other';
        byComponent[key] = (byComponent[key] ?? 0) + 1;
      }
    }
    return {
      total: reports.length,
      pass: reports.filter((r) => r.status === 'PASS').length,
      conditional: reports.filter((r) => r.status === 'CONDITIONAL').length,
      fail: reports.filter((r) => r.status === 'FAIL').length,
      byComponent,
    };
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      driverId?: string;
      type?: string;
      status?: string;
      defects?: Array<{ component: string; severity: string; note?: string; photoUrl?: string }>;
      odometerKm?: number;
      signatureUrl?: string;
    },
  ) {
    if (!body.vehicleId) throw new BadRequestException('vehicleId is required.');
    const defects = body.defects ?? [];
    const hasCritical = defects.some((d) => d.severity === 'CRITICAL');
    const derivedStatus = hasCritical ? 'FAIL' : (body.status ?? (defects.length > 0 ? 'CONDITIONAL' : 'PASS'));
    return this.prisma.dvirReport.create({
      data: {
        tenantId,
        vehicleId: body.vehicleId,
        driverId: body.driverId ?? null,
        type: body.type ?? 'PRE_TRIP',
        status: derivedStatus,
        defects: defects as object,
        odometerKm: Number(body.odometerKm ?? 0),
        signatureUrl: body.signatureUrl ?? null,
      },
    });
  }

  @Post(':id/submit')
  async submit(@TenantId() tenantId: string, @Param('id') id: string) {
    const report = await this.prisma.dvirReport.findFirst({ where: { id, tenantId } });
    if (!report) throw new NotFoundException('DVIR report not found.');
    const defects = Array.isArray(report.defects)
      ? (report.defects as Array<{ component?: string; severity?: string }>)
      : [];
    const critical = defects.some((d) => d.severity === 'CRITICAL');

    const updated = await this.prisma.dvirReport.update({
      where: { id: report.id },
      data: { submittedAt: new Date(), status: critical ? 'FAIL' : report.status },
    });

    let immobilized = false;
    if (critical) {
      await this.prisma.vehicle.updateMany({
        where: { id: report.vehicleId, tenantId },
        data: { isImmobilized: true },
      });
      await this.prisma.alert.create({
        data: {
          tenantId,
          code: `ALT-DVIR-${randomBytes(3).toString('hex').toUpperCase()}`,
          vehicleId: report.vehicleId,
          type: 'DVIR_CRITICAL',
          priority: 'HIGH',
          severity: 'CRITICAL',
          message: `CRITICAL DVIR defect submitted — vehicle immobilized pending mechanic review.`,
        },
      });
      immobilized = true;
    }

    return { report: updated, locked: true, vehicleImmobilized: immobilized };
  }

  @Post(':id/review')
  async review(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { reviewedBy?: string; clearImmobilize?: boolean },
  ) {
    const report = await this.prisma.dvirReport.findFirst({ where: { id, tenantId } });
    if (!report) throw new NotFoundException('DVIR report not found.');
    const updated = await this.prisma.dvirReport.update({
      where: { id: report.id },
      data: { reviewedAt: new Date(), reviewedBy: body.reviewedBy ?? 'ops@fleetpulse.com.au' },
    });
    if (body.clearImmobilize) {
      await this.prisma.vehicle.updateMany({
        where: { id: report.vehicleId, tenantId },
        data: { isImmobilized: false },
      });
    }
    return updated;
  }
}

@Roles('SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER')
@Controller('api/accounting')
export class AccountingController {
  private readonly xero = new XeroAdapter();
  private readonly myob = new MyobAdapter();

  constructor(private readonly prisma: PrismaService) {}

  private pick(provider: string): AccountingProvider {
    return String(provider ?? '').toUpperCase() === 'MYOB' ? this.myob : this.xero;
  }

  @Get('status')
  async status(@TenantId() tenantId: string) {
    const conns = await this.prisma.accountingConnection.findMany({ where: { tenantId } });
    const providers = [this.xero, this.myob].map((adapter) => {
      const existing = conns.find((c) => c.provider === adapter.name);
      const configured = adapter.isConfigured();
      return {
        provider: adapter.name,
        configured,
        mode: configured ? 'OAUTH_READY' : 'PENDING_CONFIGURATION',
        connected: Boolean(existing?.connected && configured),
        autoSync: Boolean(existing?.autoSync),
        accountMapping: existing?.accountMapping ?? null,
        lastSyncedAt: existing?.lastSyncedAt ?? null,
        requiredEnvVars: configured ? [] : adapter.requiredEnvVars(),
      };
    });
    return {
      connections: providers,
      chartsOfAccounts: { XERO: [], MYOB: [] },
    };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('connect')
  async connect(
    @TenantId() tenantId: string,
    @Body() body: { provider: 'XERO' | 'MYOB'; autoSync?: boolean },
  ) {
    const adapter = this.pick(body?.provider);
    if (!adapter.isConfigured()) {
      throw new ServiceUnavailableException(
        `${adapter.name} OAuth is pending configuration. Set ${adapter.requiredEnvVars().join(', ')} before connecting.`,
      );
    }
    const auth = adapter.buildAuthorizeUrl(tenantId);
    return {
      provider: adapter.name,
      connected: false,
      status: 'AUTHORIZATION_REQUIRED',
      oauth: auth,
      note: 'Redirect the tenant owner to oauth.url to complete PKCE/OAuth2 authorization. Token exchange callback is pending implementation.',
    };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Patch('mapping')
  async updateMapping(
    @TenantId() tenantId: string,
    @Body() body: { provider: 'XERO' | 'MYOB'; accountMapping: Record<string, string>; autoSync?: boolean },
  ) {
    const existing = await this.prisma.accountingConnection.findUnique({
      where: { tenantId_provider: { tenantId, provider: body.provider.toUpperCase() } },
    });
    if (!existing) {
      throw new NotFoundException(`No ${body.provider.toUpperCase()} connection exists for this tenant yet.`);
    }
    return this.prisma.accountingConnection.update({
      where: { tenantId_provider: { tenantId, provider: body.provider.toUpperCase() } },
      data: {
        accountMapping: body.accountMapping as object,
        ...(body.autoSync !== undefined ? { autoSync: body.autoSync } : {}),
      },
      select: { provider: true, accountMapping: true, autoSync: true },
    });
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('sync-invoice/:id')
  async syncInvoice(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { provider?: 'XERO' | 'MYOB' },
  ) {
    const inv = await this.prisma.invoice.findFirst({ where: { id, tenantId } });
    if (!inv) throw new NotFoundException('Invoice not found.');
    const adapter = this.pick(body.provider ?? 'XERO');
    const synced = await adapter.syncInvoice(inv.invoiceNumber, inv.totalAud, inv.gstAud);
    return { invoiceNumber: inv.invoiceNumber, taxCode: 'AUS GST 10%', ...synced };
  }
}

@Module({ controllers: [DvirController, AccountingController] })
export class Tier1Module {}
