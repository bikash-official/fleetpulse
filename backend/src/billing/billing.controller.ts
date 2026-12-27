import { Body, Controller, Get, Headers, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public, Roles } from '../auth/jwt-auth.guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import { BillingService } from './billing.service.js';

@Controller('api/billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('entitlements')
  getEntitlements(@TenantId() tenantId: string) {
    return this.billingService.getEntitlements(tenantId);
  }

  @Get('invoices')
  listInvoices(@TenantId() tenantId: string) {
    return this.billingService.listInvoices(tenantId);
  }

  @Get('invoices/:id/pdf')
  async downloadInvoicePdf(@TenantId() tenantId: string, @Param('id') id: string, @Res() res: Response) {
    const pdf = await this.billingService.generateInvoicePdf(tenantId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fleetpulse-invoice-${id}.pdf"`);
    res.send(pdf);
  }

  @Post('portal')
  createPortal(@TenantId() tenantId: string, @Body() body: { returnUrl?: string }) {
    return this.billingService.createPortalSession(tenantId, body?.returnUrl);
  }

  @Post('checkout')
  createCheckout(
    @TenantId() tenantId: string,
    @Body() body: { planCode: string; provider?: string; successUrl?: string; cancelUrl?: string },
  ) {
    return this.billingService.createCheckout(tenantId, body);
  }

  @Post('change-plan')
  changePlan(
    @TenantId() tenantId: string,
    @Body() body: { planCode: string },
  ) {
    return this.billingService.changePlan(tenantId, body.planCode);
  }

  @Public()
  @Post('webhook')
  handleWebhook(
    @Body() body: { type: string; tenantId?: string; planCode?: string },
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.billingService.handleWebhook(body, signature);
  }

  @Roles('SUPER_ADMIN', 'OWNER', 'ADMIN')
  @Post('dunning/run')
  runDunning() {
    return this.billingService.runDunningSweep();
  }
}
