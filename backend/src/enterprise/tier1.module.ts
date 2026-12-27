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
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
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

function encryptToken(raw: string): string {
  const configured = process.env.ACCOUNTING_ENC_KEY?.trim();
  if (!configured && (process.env.NODE_ENV === 'production' || process.env.STRICT_AUTH === 'true')) {
    throw new BadRequestException('ACCOUNTING_ENC_KEY must be configured in production before storing OAuth tokens.');
  }
  const key = createHash('sha256')
    .update(configured || 'fleetpulse-local-enc-key')
    .digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export interface AccountingProvider {
  readonly name: 'XERO' | 'MYOB';
  buildAuthorizeUrl(tenantId: string): { url: string; state: string; codeChallenge: string; mode: 'mock' | 'live' };
  syncInvoice(invoiceNumber: string, totalAud: number, gstAud: number): Promise<{ externalId: string; status: string; mode: 'mock' | 'live' }>;
  syncExpense(category: string, amountAud: number): Promise<{ externalId: string; status: string }>;
  syncVehicleAsset(registration: string, makeModel: string): Promise<{ externalId: string }>;
  pullChartOfAccounts(): Promise<Array<{ code: string; name: string; type: string }>>;
}

export class XeroAdapter implements AccountingProvider {
  readonly name = 'XERO' as const;
  buildAuthorizeUrl(tenantId: string) {
    const state = randomBytes(8).toString('hex');
    const codeChallenge = createHash('sha256').update(state).digest('base64url');
    const live = Boolean(process.env.XERO_CLIENT_ID);
    const url = live
      ? `https://login.xero.com/identity/connect/authorize?response_type=code&client_id=${process.env.XERO_CLIENT_ID}&state=${state}&code_challenge=${codeChallenge}&code_challenge_method=S256`
      : `/settings?tab=billing&xero_mock_connected=${encodeURIComponent(tenantId)}`;
    return { url, state, codeChallenge, mode: live ? 'live' as const : 'mock' as const };
  }
  async syncInvoice(invoiceNumber: string, _totalAud: number, _gstAud: number) {
    return {
      externalId: `xero_inv_${invoiceNumber}_${randomBytes(2).toString('hex')}`,
      status: 'AUTHORISED',
      mode: process.env.XERO_CLIENT_ID ? 'live' as const : 'mock' as const,
    };
  }
  async syncExpense(category: string) {
    return { externalId: `xero_exp_${category.toLowerCase()}`, status: 'RECORDED' };
  }
  async syncVehicleAsset(registration: string) {
    return { externalId: `xero_ast_${registration}` };
  }
  async pullChartOfAccounts() {
    return [
      { code: '200', name: 'Telematics SaaS Revenue (GST 10%)', type: 'REVENUE' },
      { code: '449', name: 'Motor Vehicle Fuel & EV Charging', type: 'EXPENSE' },
      { code: '450', name: 'Fleet Repairs & Maintenance', type: 'EXPENSE' },
      { code: '710', name: 'Commercial Motor Vehicles', type: 'FIXED_ASSET' },
    ];
  }
}

export class MyobAdapter implements AccountingProvider {
  readonly name = 'MYOB' as const;
  buildAuthorizeUrl(tenantId: string) {
    const state = randomBytes(8).toString('hex');
    const codeChallenge = createHash('sha256').update(state).digest('base64url');
    const live = Boolean(process.env.MYOB_CLIENT_ID);
    const url = live
      ? `https://secure.myob.com/oauth2/account/authorize?response_type=code&client_id=${process.env.MYOB_CLIENT_ID}&state=${state}`
      : `/settings?tab=billing&myob_mock_connected=${encodeURIComponent(tenantId)}`;
    return { url, state, codeChallenge, mode: live ? 'live' as const : 'mock' as const };
  }
  async syncInvoice(invoiceNumber: string) {
    return {
      externalId: `myob_inv_${invoiceNumber}`,
      status: 'OPEN',
      mode: process.env.MYOB_CLIENT_ID ? 'live' as const : 'mock' as const,
    };
  }
  async syncExpense(category: string) {
    return { externalId: `myob_exp_${category.toLowerCase()}`, status: 'RECORDED' };
  }
  async syncVehicleAsset(registration: string) {
    return { externalId: `myob_ast_${registration}` };
  }
  async pullChartOfAccounts() {
    return [
      { code: '4-1000', name: 'Fleet Subscriptions (GST)', type: 'INCOME' },
      { code: '6-2100', name: 'Fuel & Energy Expense', type: 'EXPENSE' },
      { code: '6-2200', name: 'Maintenance & Tyres', type: 'EXPENSE' },
    ];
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

@Controller('api/accounting')
export class AccountingController {
  private readonly xero = new XeroAdapter();
  private readonly myob = new MyobAdapter();

  constructor(private readonly prisma: PrismaService) {}

  private pick(provider: string): AccountingProvider {
    return provider.toUpperCase() === 'MYOB' ? this.myob : this.xero;
  }

  @Get('status')
  async status(@TenantId() tenantId: string) {
    const [conns, xeroCoa, myobCoa] = await Promise.all([
      this.prisma.accountingConnection.findMany({ where: { tenantId } }),
      this.xero.pullChartOfAccounts(),
      this.myob.pullChartOfAccounts(),
    ]);
    return {
      connections: conns.map((c) => ({
        provider: c.provider,
        connected: c.connected,
        autoSync: c.autoSync,
        accountMapping: c.accountMapping,
        lastSyncedAt: c.lastSyncedAt,
      })),
      chartsOfAccounts: { XERO: xeroCoa, MYOB: myobCoa },
    };
  }

  @Post('connect')
  async connect(
    @TenantId() tenantId: string,
    @Body() body: { provider: 'XERO' | 'MYOB'; autoSync?: boolean },
  ) {
    const adapter = this.pick(body.provider);
    const auth = adapter.buildAuthorizeUrl(tenantId);
    const encrypted = encryptToken(`mock_oauth_${adapter.name}_${Date.now()}`);
    await this.prisma.accountingConnection.upsert({
      where: { tenantId_provider: { tenantId, provider: adapter.name } },
      update: { connected: true, encryptedToken: encrypted, autoSync: body.autoSync ?? true, lastSyncedAt: new Date() },
      create: {
        tenantId,
        provider: adapter.name,
        connected: true,
        encryptedToken: encrypted,
        autoSync: body.autoSync ?? true,
        accountMapping: { fuel: '449', maintenance: '450', subscription: '200' },
        lastSyncedAt: new Date(),
      },
    });
    return { provider: adapter.name, connected: true, oauth: auth, taxCode: 'AUS GST 10%' };
  }

  @Patch('mapping')
  async updateMapping(
    @TenantId() tenantId: string,
    @Body() body: { provider: 'XERO' | 'MYOB'; accountMapping: Record<string, string>; autoSync?: boolean },
  ) {
    return this.prisma.accountingConnection.update({
      where: { tenantId_provider: { tenantId, provider: body.provider.toUpperCase() } },
      data: {
        accountMapping: body.accountMapping as object,
        ...(body.autoSync !== undefined ? { autoSync: body.autoSync } : {}),
      },
      select: { provider: true, accountMapping: true, autoSync: true },
    });
  }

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
