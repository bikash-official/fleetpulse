import {
  BadRequestException,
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
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { assertNonEmptyString, assertOptionalString } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/sim')
export class SimController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('carriers')
  listCarriers(@TenantId() tenantId: string) {
    return this.prisma.simCarrier.findMany({
      where: { tenantId },
      include: { _count: { select: { simResources: true } } },
      orderBy: { name: 'asc' },
    });
  }

  @Post('carriers')
  createCarrier(
    @TenantId() tenantId: string,
    @Body() body: { code?: string; name?: string; country?: string; apiBaseUrl?: string },
  ) {
    const code = assertNonEmptyString(body.code, 'code', 40).toUpperCase();
    const name = assertNonEmptyString(body.name, 'name', 120);
    return this.prisma.simCarrier.create({
      data: {
        tenantId,
        code,
        name,
        country: assertOptionalString(body.country, 'country', 10) ?? 'AU',
        apiBaseUrl: assertOptionalString(body.apiBaseUrl, 'apiBaseUrl', 300) ?? null,
        apiMode: 'MOCK', // Real carrier API requests are explicitly disabled pending credentials & approval.
      },
    });
  }

  @Get('resources')
  async listResources(@TenantId() tenantId: string) {
    const resources = await this.prisma.simResource.findMany({
      where: { tenantId },
      include: {
        carrier: { select: { name: true, code: true, apiMode: true } },
        vehicle: { select: { id: true, registrationNumber: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return {
      tenantId,
      notice:
        'SIM-network location provides approximate cell-tower accuracy only — never precise GPS, telemetry, or vehicle-control capability.',
      summary: {
        total: resources.length,
        active: resources.filter((r) => r.status === 'ACTIVE').length,
        consentGranted: resources.filter((r) => r.consentStatus === 'GRANTED').length,
        consentRevoked: resources.filter((r) => r.consentStatus === 'REVOKED').length,
      },
      resources,
    };
  }

  @Post('resources')
  async createResource(
    @TenantId() tenantId: string,
    @Body() body: { carrierId?: string; iccid?: string; msisdn?: string; apn?: string; vehicleId?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const carrierId = assertNonEmptyString(body.carrierId, 'carrierId', 128);
    const carrier = await this.prisma.simCarrier.findFirst({ where: { id: carrierId, tenantId } });
    if (!carrier) throw new NotFoundException('SIM carrier not found.');
    const iccid = assertNonEmptyString(body.iccid, 'iccid', 32);

    const sim = await this.prisma.simResource.create({
      data: {
        tenantId,
        carrierId: carrier.id,
        vehicleId: body.vehicleId || null,
        iccid,
        msisdn: assertOptionalString(body.msisdn, 'msisdn', 32) ?? null,
        apn: assertOptionalString(body.apn, 'apn', 80) ?? 'iot.1nce.net',
        trackingMode: 'SIM_NETWORK_APPROX',
        consentStatus: 'GRANTED',
        consentCapturedAt: new Date(),
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: user?.email ?? 'dev-operator@fleetpulse.local',
        action: 'SIM_RESOURCE_CREATED',
        entity: 'SimResource',
        entityId: sim.id,
        meta: { iccid, carrier: carrier.code },
      },
    });
    return sim;
  }

  @Patch('resources/:id/consent')
  async updateConsent(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const sim = await this.prisma.simResource.findFirst({ where: { id, tenantId } });
    if (!sim) throw new NotFoundException('SIM resource not found.');
    const status = String(body.status ?? '').toUpperCase();
    if (status !== 'GRANTED' && status !== 'REVOKED') {
      throw new BadRequestException('status must be GRANTED or REVOKED.');
    }
    const updated = await this.prisma.simResource.update({
      where: { id: sim.id },
      data: {
        consentStatus: status,
        ...(status === 'GRANTED' ? { consentCapturedAt: new Date(), consentRevokedAt: null } : { consentRevokedAt: new Date() }),
      },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: user?.email ?? 'dev-operator@fleetpulse.local',
        action: `SIM_CONSENT_${status}`,
        entity: 'SimResource',
        entityId: sim.id,
        meta: { iccid: sim.iccid },
      },
    });
    return updated;
  }

  @Post('resources/:id/locate')
  async requestSimLocation(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const sim = await this.prisma.simResource.findFirst({
      where: { id, tenantId },
      include: { carrier: true },
    });
    if (!sim) throw new NotFoundException('SIM resource not found.');
    if (sim.consentStatus !== 'GRANTED') {
      await this.prisma.locationRequestLog.create({
        data: {
          tenantId,
          simResourceId: sim.id,
          vehicleId: sim.vehicleId,
          provider: sim.carrier.code,
          mode: 'MOCK',
          status: 'BLOCKED_NO_CONSENT',
          errorMessage: 'Location consent has been revoked.',
          requestedBy: user?.email ?? 'dev-operator@fleetpulse.local',
        },
      });
      throw new ForbiddenException('SIM location request blocked: consent revoked.');
    }

    // Never invokes live carrier APIs in dev — explicitly records MOCK approximate cell lookup.
    const log = await this.prisma.locationRequestLog.create({
      data: {
        tenantId,
        simResourceId: sim.id,
        vehicleId: sim.vehicleId,
        provider: sim.carrier.code,
        mode: 'MOCK',
        accuracyM: 850,
        latitude: -33.8688,
        longitude: 151.2093,
        status: 'MOCK_APPROXIMATE',
        errorMessage: 'Simulated carrier cell-tower response (no live carrier API invoked).',
        requestedBy: user?.email ?? 'dev-operator@fleetpulse.local',
      },
    });
    return {
      mode: 'MOCK',
      trackingSource: 'SIM_NETWORK_APPROX',
      accuracyLabel: 'Approximate (~850m cell radius — NOT precise GPS)',
      log,
    };
  }

  @Get('logs')
  listLogs(@TenantId() tenantId: string) {
    return this.prisma.locationRequestLog.findMany({
      where: { tenantId },
      include: {
        simResource: { select: { iccid: true, msisdn: true } },
        vehicle: { select: { registrationNumber: true } },
      },
      orderBy: { requestedAt: 'desc' },
      take: 100,
    });
  }
}

@Module({ controllers: [SimController] })
export class SimModule {}
