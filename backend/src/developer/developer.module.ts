import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { Roles } from '../auth/jwt-auth.guard.js';
import { assertSafeWebhookUrl, assertSafeWebhookUrlWithDns } from '../common/ssrf-guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const API_KEY_SCOPES = [
  'READ_TELEMETRY',
  'SEND_COMMAND',
  'READ_REPORTS',
  'FULL',
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const OPENAPI_3_1_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'FleetPulse Enterprise Telematics API',
    version: '2.0.0',
    description:
      'Multi-tenant GPS fleet management, EV BMS, NHVR E-Log compliance, remote commands, scheduled reports, and HMAC-signed webhooks.',
  },
  servers: [
    { url: 'http://localhost:3011', description: 'Local Development' },
    { url: 'https://app.fleetpulse.com.au', description: 'AWS Sydney Production (ap-southeast-2)' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      apiKeyAuth: { type: 'apiKey', in: 'header', name: 'x-api-key' },
    },
  },
  security: [{ bearerAuth: [] }],
  tags: [
    { name: 'Auth' },
    { name: 'Devices' },
    { name: 'Positions' },
    { name: 'Commands' },
    { name: 'Geofences' },
    { name: 'Alerts' },
    { name: 'Reports' },
    { name: 'Webhooks' },
  ],
  paths: {
    '/api/auth/login': { post: { tags: ['Auth'], summary: 'Exchange email & password for HS256 JWT + refresh token' } },
    '/api/auth/register': { post: { tags: ['Auth'], summary: 'Create tenant (ABN mod-89 validated) + admin user + 14-day trial' } },
    '/api/auth/me': { get: { tags: ['Auth'], summary: 'Return authenticated user profile & tenant context' } },
    '/api/telemetry/devices': { get: { tags: ['Devices'], summary: 'List tenant-scoped GPS devices & online status' } },
    '/api/settings/devices/provision': { post: { tags: ['Devices'], summary: 'Provision Teltonika/Concox/Queclink IMEI & return installer card' } },
    '/api/telemetry/positions': { get: { tags: ['Positions'], summary: 'Latest positions for active tenant fleet' } },
    '/api/telemetry/routes': { get: { tags: ['Positions'], summary: 'Historical breadcrumb route points (from/to ISO-8601)' } },
    '/api/telemetry/commands': {
      post: { tags: ['Commands'], summary: 'Send engineStop (D002), engineResume, DOOR_LOCK, DOOR_UNLOCK, positionSingle' },
      get: { tags: ['Commands'], summary: 'Immutable CommandLog audit history' },
    },
    '/api/settings/geofences': {
      get: { tags: ['Geofences'], summary: 'List polygon/circle geofences' },
      post: { tags: ['Geofences'], summary: 'Create geofence zone' },
    },
    '/api/alerts': { get: { tags: ['Alerts'], summary: 'List alerts filterable by priority & ack status' } },
    '/api/alerts/{id}/ack': { post: { tags: ['Alerts'], summary: 'Acknowledge alert' } },
    '/api/sos': { post: { tags: ['Alerts'], summary: 'Trigger SOS/Panic event (Email + SMS + Push)' } },
    '/api/reports/categories': { get: { tags: ['Reports'], summary: '17 categories / 118 templates catalog' } },
    '/api/reports/{category}/{type}': { get: { tags: ['Reports'], summary: 'Generate live report JSON dataset' } },
    '/api/reports/{category}/{type}/export': { get: { tags: ['Reports'], summary: 'Export report as PDF, XLSX, or CSV (20/min throttle)' } },
    '/api/developer/webhooks': {
      get: { tags: ['Webhooks'], summary: 'List outbound HMAC-SHA256 webhook endpoints' },
      post: { tags: ['Webhooks'], summary: 'Register webhook URL & event subscriptions' },
    },
    '/api/developer/webhooks/{id}/test': { post: { tags: ['Webhooks'], summary: 'Fire signed test webhook with 3× retry backoff' } },
  },
};

export function signWebhookPayload(payload: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}`;
}

@Injectable()
export class WebhooksService {
  private readonly logger = new Logger(WebhooksService.name);

  constructor(private readonly prisma: PrismaService) {}

  async verifyScopedApiKey(tenantId: string, rawKey: string | undefined, requiredScope: ApiKeyScope) {
    if (!rawKey?.trim()) {
      throw new UnauthorizedException('x-api-key header is required.');
    }
    const keyHash = createHash('sha256').update(rawKey.trim()).digest('hex');
    const found = await this.prisma.apiKey.findFirst({
      where: { tenantId, keyHash, revokedAt: null, deletedAt: null },
    });
    if (!found) {
      throw new UnauthorizedException('Invalid or revoked API key.');
    }
    const allowed = found.scopes.includes('FULL') || found.scopes.includes(requiredScope);
    if (!allowed) {
      throw new ForbiddenException(`API key lacks required scope: ${requiredScope}`);
    }
    await this.prisma.apiKey.update({
      where: { id: found.id },
      data: { lastUsedAt: new Date() },
    });
    return { valid: true, keyName: found.name, scopes: found.scopes, requiredScope };
  }

  async dispatchWebhook(
    tenantId: string,
    endpointId: string,
    event: string,
    data: Record<string, unknown>,
  ) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({
      where: { id: endpointId, tenantId, deletedAt: null },
    });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found.');

    const payloadObj = {
      id: `evt_${randomBytes(6).toString('hex')}`,
      event,
      tenantId,
      timestamp: new Date().toISOString(),
      data,
    };
    const payloadStr = JSON.stringify(payloadObj);
    const signature = signWebhookPayload(payloadStr, endpoint.secret);

    let attempts = 0;
    let statusCode: number | null = null;
    let errorMessage: string | null = null;
    let status = 'FAILED';

    // Validate destination against DNS-rebinding & private/loopback ranges on every dispatch.
    const safeUrl = await assertSafeWebhookUrlWithDns(endpoint.url);

    // 3× exponential backoff retry loop (250ms, 500ms, 1000ms)
    for (let i = 0; i < 3; i++) {
      attempts = i + 1;
      try {
        const res = await fetch(safeUrl.toString(), {
          method: 'POST',
          redirect: 'manual',
          headers: {
            'Content-Type': 'application/json',
            'x-fleetpulse-event': event,
            'x-fleetpulse-signature': signature,
          },
          body: payloadStr,
          signal: AbortSignal.timeout(4000),
        });
        statusCode = res.status;
        if (res.ok) {
          status = 'DELIVERED';
          errorMessage = null;
          break;
        }
        errorMessage = `HTTP ${res.status}`;
      } catch (err) {
        errorMessage = err instanceof Error ? err.message : String(err);
      }
      if (i < 2) {
        await new Promise((r) => setTimeout(r, 250 * 2 ** i));
      }
    }

    this.logger.log(`Webhook ${event} -> ${endpoint.url} (${status}, attempts=${attempts})`);
    return this.prisma.webhookDelivery.create({
      data: {
        tenantId,
        endpointId: endpoint.id,
        event,
        payloadJson: payloadObj as object,
        signature,
        statusCode,
        attempts,
        status,
        errorMessage,
      },
    });
  }
}

@Controller('api/developer')
export class DeveloperController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly webhooks: WebhooksService,
  ) {}

  @Get('openapi.json')
  getOpenApiSpec() {
    return OPENAPI_3_1_SPEC;
  }

  @Get('scopes')
  getScopes() {
    return {
      scopes: API_KEY_SCOPES,
      descriptions: {
        READ_TELEMETRY: 'Read vehicles, live positions, routes, BMS, OBD, and temperature.',
        SEND_COMMAND: 'Dispatch immobilizer (D002), E-Lock, and locate commands.',
        READ_REPORTS: 'Execute and export all 17 FleetPulse report categories.',
        FULL: 'Full programmatic workspace access.',
      },
    };
  }

  @Post('api-keys/verify')
  verifyKey(
    @TenantId() tenantId: string,
    @Headers('x-api-key') apiKey: string | undefined,
    @Body() body: { requiredScope?: ApiKeyScope },
  ) {
    return this.webhooks.verifyScopedApiKey(
      tenantId,
      apiKey,
      body.requiredScope ?? 'READ_TELEMETRY',
    );
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Get('webhooks')
  listWebhooks(@TenantId() tenantId: string) {
    return this.prisma.webhookEndpoint.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, url: true, events: true, active: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('webhooks')
  async createWebhook(
    @TenantId() tenantId: string,
    @Body() body: { url: string; events?: string[] },
  ) {
    const parsed = assertSafeWebhookUrl(body?.url);
    const secret = `whsec_${randomBytes(16).toString('hex')}`;
    const created = await this.prisma.webhookEndpoint.create({
      data: {
        tenantId,
        url: parsed.toString(),
        events: body.events?.length ? body.events : ['alert.created', 'position.updated', 'device.offline'],
        secret,
        active: true,
      },
    });
    return { ...created, note: 'Store this HMAC-SHA256 signing secret securely; it is shown once.' };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Delete('webhooks/:id')
  async deleteWebhook(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.webhookEndpoint.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date(), active: false },
    });
    if (res.count === 0) throw new NotFoundException('Webhook endpoint not found.');
    return { deleted: true, id };
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('webhooks/:id/test')
  testWebhook(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.webhooks.dispatchWebhook(tenantId, id, 'alert.created', {
      vehicle: 'NSW-001',
      rule: 'OVERSPEED',
      speedKmh: 108,
      message: 'FleetPulse HMAC-SHA256 signed test webhook',
    });
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Get('webhooks/deliveries')
  listDeliveries(@TenantId() tenantId: string) {
    return this.prisma.webhookDelivery.findMany({
      where: { tenantId },
      orderBy: { deliveredAt: 'desc' },
      take: 40,
    });
  }
}

@Module({
  controllers: [DeveloperController],
  providers: [WebhooksService],
  exports: [WebhooksService],
})
export class DeveloperModule {}
