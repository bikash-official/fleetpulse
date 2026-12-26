import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { calculateAuGst } from '../common/au-compliance.js';
import { resolvePaymentProvider } from '../common/payment-adapters.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

interface PlanEntitlement {
  maxVehicles: number;
  maxUsers: number;
  monthlyPriceAud: number;
  features: { bms: boolean; elog: boolean; api: boolean; cloudVideo: boolean };
}

const PLAN_LIMITS: Record<string, PlanEntitlement> = {
  'PLAN-STARTER': { maxVehicles: 25, maxUsers: 5, monthlyPriceAud: 49, features: { bms: false, elog: false, api: false, cloudVideo: false } },
  'PLAN-GROWTH': { maxVehicles: 150, maxUsers: 20, monthlyPriceAud: 149, features: { bms: false, elog: true, api: false, cloudVideo: false } },
  'PLAN-BUSINESS': { maxVehicles: 500, maxUsers: 50, monthlyPriceAud: 499, features: { bms: true, elog: true, api: true, cloudVideo: false } },
  'PLAN-ENTERPRISE': { maxVehicles: 5000, maxUsers: 250, monthlyPriceAud: 1499, features: { bms: true, elog: true, api: true, cloudVideo: true } },
};

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  async getEntitlements(tenantId: string) {
    const [tenant, vehicleCount, userCount] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId } }),
      this.prisma.vehicle.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.user.count({ where: { tenantId, deletedAt: null } }),
    ]);
    if (!tenant) throw new NotFoundException('Tenant not found.');

    const plan = PLAN_LIMITS[tenant.planCode] ?? PLAN_LIMITS['PLAN-ENTERPRISE'];
    const trialEndsAt = tenant.trialEndsAt ?? new Date(tenant.createdAt.getTime() + 14 * 86400000);
    const trialDaysLeft = Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86400000));

    return {
      tenantId,
      planCode: tenant.planCode,
      billingStatus: tenant.billingStatus,
      trialEndsAt: trialEndsAt.toISOString(),
      trialDaysLeft,
      gstRegistered: tenant.gstRegistered,
      currency: tenant.currency,
      taxRate: tenant.gstRate,
      stripeCustomerId: tenant.stripeCustomerId,
      usage: { vehicles: vehicleCount, maxVehicles: plan.maxVehicles, users: userCount, maxUsers: plan.maxUsers },
      features: plan.features,
      withinLimits: vehicleCount <= plan.maxVehicles && userCount <= plan.maxUsers,
      dunning: { failedPaymentCount: tenant.failedPaymentCount, pastDueSince: tenant.pastDueSince?.toISOString() ?? null },
    };
  }

  async createCheckout(
    tenantId: string,
    dto: { planCode: string; provider?: string; successUrl?: string; cancelUrl?: string },
  ) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found.');
    const plan = PLAN_LIMITS[dto.planCode];
    if (!plan) throw new BadRequestException(`Unknown planCode: ${dto.planCode}`);

    const provider = resolvePaymentProvider(tenant.region, dto.provider);
    const session = await provider.createCheckoutSession({
      tenantId,
      planCode: dto.planCode,
      planName: dto.planCode.replace('PLAN-', ''),
      amountAud: plan.monthlyPriceAud,
      taxRate: tenant.gstRegistered ? tenant.gstRate : 0,
      currency: tenant.currency,
      successUrl: dto.successUrl ?? 'http://localhost:3000/invoices',
      cancelUrl: dto.cancelUrl ?? 'http://localhost:3000/invoices?canceled=1',
    });

    return session;
  }

  async changePlan(tenantId: string, nextPlanCode: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found.');
    const currentPlan = PLAN_LIMITS[tenant.planCode] ?? PLAN_LIMITS['PLAN-ENTERPRISE'];
    const targetPlan = PLAN_LIMITS[nextPlanCode];
    if (!targetPlan) throw new BadRequestException('Invalid plan code.');

    const dayFraction = 0.5; // Mid-cycle proration calculation
    const diffAud = (targetPlan.monthlyPriceAud - currentPlan.monthlyPriceAud) * dayFraction;
    const proration = calculateAuGst(Math.max(0, diffAud), tenant.gstRegistered ? tenant.gstRate : 0);

    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { planCode: nextPlanCode, billingStatus: 'ACTIVE', failedPaymentCount: 0, pastDueSince: null },
    });

    const inv = await this.prisma.invoice.create({
      data: {
        tenantId,
        invoiceNumber: `INV-PRO-${Date.now().toString(36).toUpperCase()}-${randomBytes(1).toString('hex').toUpperCase()}`,
        tariffPlanName: nextPlanCode.replace('PLAN-', ''),
        vehicleCount: await this.prisma.vehicle.count({ where: { tenantId, deletedAt: null } }),
        subtotalAud: proration.subtotalAud,
        gstAud: proration.gstAud,
        totalAud: proration.totalAud,
        status: 'PAID',
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 30 * 86400000),
        paidAt: new Date(),
      },
    });

    await this.notifications.sendMultiChannel(tenantId, {
      channels: ['EMAIL'],
      subject: `FleetPulse Receipt — ${inv.invoiceNumber}`,
      message: `Plan changed to ${nextPlanCode}. Total inc. GST: A$${inv.totalAud.toFixed(2)}.`,
      template: 'INVOICE_RECEIPT',
    });

    return { previousPlan: tenant.planCode, newPlan: nextPlanCode, proration, invoice: inv };
  }

  async handleWebhook(event: { type: string; tenantId?: string; planCode?: string }) {
    const tenantId = event.tenantId ?? 'tenant_fleetpulse_sydney';
    if (event.type === 'checkout.session.completed' || event.type === 'invoice.payment_succeeded') {
      const planCode = event.planCode ?? 'PLAN-BUSINESS';
      const plan = PLAN_LIMITS[planCode] ?? PLAN_LIMITS['PLAN-BUSINESS'];
      const tax = calculateAuGst(plan.monthlyPriceAud, 0.1);
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: { planCode, billingStatus: 'ACTIVE', failedPaymentCount: 0, pastDueSince: null },
      });
      const invoice = await this.prisma.invoice.create({
        data: {
          tenantId,
          invoiceNumber: `INV-STR-${Date.now().toString(36).toUpperCase()}`,
          tariffPlanName: planCode.replace('PLAN-', ''),
          vehicleCount: await this.prisma.vehicle.count({ where: { tenantId, deletedAt: null } }),
          subtotalAud: tax.subtotalAud,
          gstAud: tax.gstAud,
          totalAud: tax.totalAud,
          status: 'PAID',
          periodStart: new Date(),
          periodEnd: new Date(Date.now() + 30 * 86400000),
          paidAt: new Date(),
        },
      });
      await this.notifications.sendMultiChannel(tenantId, {
        channels: ['EMAIL'],
        subject: `Tax Invoice ${invoice.invoiceNumber} Paid`,
        message: `Thank you for subscribing to ${invoice.tariffPlanName}. Total A$${invoice.totalAud.toFixed(2)} incl. 10% GST.`,
        template: 'INVOICE_RECEIPT',
      });
      return { handled: true, invoice };
    }

    if (event.type === 'invoice.payment_failed') {
      const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
      if (!tenant) return { handled: false };
      const pastDueSince = tenant.pastDueSince ?? new Date();
      const daysPastDue = (Date.now() - pastDueSince.getTime()) / 86400000;
      const nextStatus = daysPastDue >= 7 ? 'SUSPENDED' : 'PAST_DUE';
      await this.prisma.tenant.update({
        where: { id: tenantId },
        data: {
          billingStatus: nextStatus,
          pastDueSince,
          failedPaymentCount: tenant.failedPaymentCount + 1,
        },
      });
      return { handled: true, billingStatus: nextStatus, daysPastDue: Math.floor(daysPastDue) };
    }

    return { handled: false, ignoredType: event.type };
  }

  async runDunningSweep() {
    const pastDueTenants = await this.prisma.tenant.findMany({
      where: { billingStatus: 'PAST_DUE', pastDueSince: { not: null } },
    });
    let suspended = 0;
    for (const t of pastDueTenants) {
      const days = t.pastDueSince ? (Date.now() - t.pastDueSince.getTime()) / 86400000 : 0;
      if (days >= 7) {
        await this.prisma.tenant.update({
          where: { id: t.id },
          data: { billingStatus: 'SUSPENDED' },
        });
        suspended += 1;
      }
    }
    return { checked: pastDueTenants.length, suspended };
  }

  listInvoices(tenantId: string) {
    return this.prisma.invoice.findMany({
      where: { tenantId },
      orderBy: { issuedAt: 'desc' },
    });
  }
}
