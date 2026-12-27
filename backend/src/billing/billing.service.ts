import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import pdfmake from 'pdfmake';
import Stripe from 'stripe';
import { calculateAuGst } from '../common/au-compliance.js';
import { resolvePaymentProvider } from '../common/payment-adapters.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

let invoiceFontsReady = false;
function ensureInvoiceFonts() {
  if (invoiceFontsReady) return;
  const fontsDir = resolve(import.meta.dirname, '../../node_modules/pdfmake/fonts/Roboto');
  pdfmake.addFonts({
    Roboto: {
      normal: resolve(fontsDir, 'Roboto-Regular.ttf'),
      bold: resolve(fontsDir, 'Roboto-Medium.ttf'),
      italics: resolve(fontsDir, 'Roboto-Italic.ttf'),
      bolditalics: resolve(fontsDir, 'Roboto-MediumItalic.ttf'),
    },
  });
  invoiceFontsReady = true;
}

function getStripeClient(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith('sk_')) return null;
  return new Stripe(key);
}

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

    const stripe = getStripeClient();
    const frontendOrigin = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000').replace(/\/+$/, '');
    if (stripe && (!dto.provider || dto.provider === 'stripe')) {
      const gst = calculateAuGst(plan.monthlyPriceAud, tenant.gstRegistered ? tenant.gstRate : 0);
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        success_url: dto.successUrl ?? `${frontendOrigin}/invoices?paid=1`,
        cancel_url: dto.cancelUrl ?? `${frontendOrigin}/invoices?canceled=1`,
        client_reference_id: tenantId,
        customer: tenant.stripeCustomerId || undefined,
        metadata: { tenantId, planCode: dto.planCode },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: tenant.currency.toLowerCase(),
              unit_amount: Math.round(gst.totalAud * 100),
              recurring: { interval: 'month' },
              product_data: { name: `FleetPulse ${dto.planCode.replace('PLAN-', '')} (incl. AU GST 10%)` },
            },
          },
        ],
      });
      return {
        provider: 'stripe',
        mode: 'live',
        sessionId: session.id,
        url: session.url,
        currency: tenant.currency,
        subtotal: gst.subtotalAud,
        taxAmount: gst.gstAud,
        total: gst.totalAud,
        taxCode: 'txcd_10103001',
      };
    }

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

  async createPortalSession(tenantId: string, returnUrl?: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found.');
    const stripe = getStripeClient();
    const frontendOrigin = (process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000').replace(/\/+$/, '');
    if (stripe && tenant.stripeCustomerId) {
      const session = await stripe.billingPortal.sessions.create({
        customer: tenant.stripeCustomerId,
        return_url: returnUrl ?? `${frontendOrigin}/invoices`,
      });
      return { mode: 'live', url: session.url };
    }
    return {
      mode: 'mock',
      url: returnUrl ?? '/invoices',
      note: 'Configure STRIPE_SECRET_KEY (sk_...) and tenant.stripeCustomerId for the live Stripe Customer Portal.',
    };
  }

  async generateInvoicePdf(tenantId: string, invoiceId: string): Promise<Buffer> {
    const inv = await this.prisma.invoice.findFirst({
      where: { id: invoiceId, tenantId },
      include: { tenant: { select: { name: true, abn: true, currency: true } } },
    });
    if (!inv) throw new NotFoundException('Invoice not found.');
    ensureInvoiceFonts();
    const doc = pdfmake.createPdf({
      pageMargins: [40, 40, 40, 40],
      content: [
        { text: 'FleetPulse Australia — Tax Invoice', fontSize: 18, bold: true, color: '#0B1E3B' },
        { text: `Invoice #${inv.invoiceNumber} · Status: ${inv.status}`, fontSize: 10, color: '#475569', margin: [0, 4, 0, 12] },
        {
          table: {
            widths: ['*', '*'],
            body: [
              [{ text: `Bill To: ${inv.tenant.name}`, bold: true }, { text: `Issued: ${inv.issuedAt.toISOString().slice(0, 10)}`, alignment: 'right' }],
              [{ text: `ABN: ${inv.tenant.abn ?? 'Pending'}` }, { text: `Period: ${inv.periodStart.toISOString().slice(0, 10)} – ${inv.periodEnd.toISOString().slice(0, 10)}`, alignment: 'right' }],
            ],
          },
          layout: 'noBorders',
          margin: [0, 0, 0, 16],
        },
        {
          table: {
            widths: ['*', 65, 85, 80, 90],
            body: [
              [
                { text: 'Description', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B' },
                { text: 'Vehicles', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B', alignment: 'right' },
                { text: 'Subtotal (A$)', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B', alignment: 'right' },
                { text: 'GST 10% (A$)', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B', alignment: 'right' },
                { text: 'Total inc GST', bold: true, color: '#FFFFFF', fillColor: '#0B1E3B', alignment: 'right' },
              ],
              [
                `FleetPulse ${inv.tariffPlanName} Subscription`,
                { text: String(inv.vehicleCount), alignment: 'right' },
                { text: `A$${inv.subtotalAud.toFixed(2)}`, alignment: 'right' },
                { text: `A$${inv.gstAud.toFixed(2)}`, alignment: 'right' },
                { text: `A$${inv.totalAud.toFixed(2)}`, bold: true, alignment: 'right' },
              ],
            ],
          },
          fontSize: 9.5,
          margin: [0, 0, 0, 16],
        },
        { text: 'AU Tax Code: txcd_10103001 · Payment terms: 14 days net · Dunning: 3 retries over 7 days before suspension.', fontSize: 8.5, color: '#64748b' },
      ],
    });
    const buffer = await doc.getBuffer();
    return Buffer.from(buffer);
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

  async handleWebhook(
    event: { type: string; tenantId?: string; planCode?: string },
    signature?: string,
  ) {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    const strictMode =
      process.env.NODE_ENV === 'production' ||
      process.env.STRICT_AUTH === 'true' ||
      process.env.ALLOW_HEADER_TENANT === 'false';

    if (!webhookSecret) {
      if (strictMode) {
        throw new ServiceUnavailableException(
          'Billing webhook processing is disabled because STRIPE_WEBHOOK_SECRET is not configured.',
        );
      }
      throw new UnauthorizedException(
        'Billing webhook rejected: STRIPE_WEBHOOK_SECRET is required to verify signatures.',
      );
    }

    if (!signature?.trim()) {
      throw new UnauthorizedException('Missing stripe-signature header.');
    }

    const tenantId = event?.tenantId?.trim();
    if (!tenantId) {
      throw new BadRequestException('Verified webhook event must include tenantId.');
    }

    const stripe = getStripeClient();
    if (!stripe) {
      throw new ServiceUnavailableException('Stripe client is not configured.');
    }
    try {
      // Verify webhook signature header against serialized event payload
      stripe.webhooks.constructEvent(JSON.stringify(event), signature, webhookSecret);
    } catch {
      throw new UnauthorizedException('Invalid billing webhook signature.');
    }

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
