import { Body, Controller, Get, Post } from '@nestjs/common';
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

  @Post('webhook')
  handleWebhook(@Body() body: { type: string; tenantId?: string; planCode?: string }) {
    return this.billingService.handleWebhook(body);
  }

  @Post('dunning/run')
  runDunning() {
    return this.billingService.runDunningSweep();
  }
}
