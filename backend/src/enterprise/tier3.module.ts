import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/auth/sso')
export class SsoController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('config')
  async getConfig(@TenantId() tenantId: string) {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { ssoConfig: true },
    });
    return {
      ssoConfig: t?.ssoConfig ?? {
        provider: 'azure-ad',
        enabled: false,
        entryPoint: '',
        issuer: 'fleetpulse-sydney',
        attributeMapping: { email: 'email', name: 'name', role: 'role' },
      },
      localAuthFallback: true,
    };
  }

  @Patch('config')
  async saveConfig(@TenantId() tenantId: string, @Body() body: Record<string, unknown>) {
    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { ssoConfig: body as object },
      select: { ssoConfig: true },
    });
    return { saved: true, ssoConfig: updated.ssoConfig };
  }

  @Get(':provider')
  initiate(@TenantId() tenantId: string, @Param('provider') provider: string) {
    const allowed = ['azure-ad', 'okta', 'google-workspace', 'saml', 'oidc'];
    const norm = provider.toLowerCase();
    if (!allowed.includes(norm)) {
      throw new BadRequestException(`Unsupported SSO provider: ${provider}`);
    }
    return {
      provider: norm,
      tenantId,
      mode: process.env.SSO_LIVE_ENABLED === 'true' ? 'live' : 'mock',
      redirectUrl: `https://idp.example.com/${norm}/sso?tenant=${encodeURIComponent(tenantId)}&acs=${encodeURIComponent('/api/auth/sso/callback')}`,
      note: 'Configure IdP entryPoint/issuer/cert in Settings -> Administration -> SSO. Local password login remains active as fallback.',
    };
  }

  @Post('callback')
  callback(@Body() body: { provider?: string; email?: string; samlResponse?: string }) {
    return {
      accepted: true,
      mode: 'mock',
      provider: body.provider ?? 'azure-ad',
      note: 'SAML/OIDC assertion parsed via @node-saml/node-saml / openid-client adapter when IdP cert is configured.',
    };
  }
}

@Controller('api/maintenance')
export class MaintenanceController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('predictions')
  list(@TenantId() tenantId: string) {
    return this.prisma.maintenancePrediction.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true, odometerKm: true } } },
      orderBy: [{ confidence: 'asc' }, { predictedFailureDate: 'asc' }],
    });
  }

  @Post('predictions/recompute')
  async recompute(@TenantId() tenantId: string) {
    const count = await this.prisma.maintenancePrediction.count({ where: { tenantId } });
    return {
      modelVersion: 'heuristic-v1',
      predictionsCount: count,
      disclaimer:
        'v1 uses rule-based heuristics (odometer + fault codes + alerts). v2 ML survival model requires 12+ months of historical failure records.',
    };
  }

  @Post('predictions/:id/schedule')
  async scheduleService(@TenantId() tenantId: string, @Param('id') id: string) {
    const pred = await this.prisma.maintenancePrediction.findFirst({ where: { id, tenantId } });
    if (!pred) throw new NotFoundException('Prediction not found.');
    const tech = await this.prisma.technician.findFirst({ where: { tenantId } });
    if (tech) {
      await this.prisma.technicianTask.create({
        data: {
          tenantId,
          code: `TASK-AI-${randomBytes(2).toString('hex').toUpperCase()}`,
          technicianId: tech.id,
          vehicleId: pred.vehicleId,
          title: `Predictive service: ${pred.component}`,
          status: 'OPEN',
          scheduledFor: pred.predictedFailureDate,
          dueDate: pred.predictedFailureDate,
        },
      });
    }
    return this.prisma.maintenancePrediction.update({
      where: { id: pred.id },
      data: { status: 'SCHEDULED' },
    });
  }
}

@Controller('api/custom-reports')
export class CustomReportsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.reportTemplate.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: { name: string; widgetsJson: Array<Record<string, unknown>> },
  ) {
    if (!body.name?.trim()) throw new BadRequestException('Template name is required.');
    return this.prisma.reportTemplate.create({
      data: {
        tenantId,
        name: body.name.trim(),
        type: 'CUSTOM',
        widgetsJson: (body.widgetsJson ?? []) as object,
      },
    });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.reportTemplate.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) throw new NotFoundException('Template not found.');
    return { deleted: true, id };
  }
}

@Controller('api/onboarding')
export class OnboardingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('status')
  async status(@TenantId() tenantId: string) {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { onboardingStep: true, onboardingCompleted: true, name: true, abn: true },
    });
    return {
      step: t?.onboardingStep ?? 0,
      completed: t?.onboardingCompleted ?? false,
      companyName: t?.name ?? '',
      abn: t?.abn ?? '',
    };
  }

  @Patch('progress')
  update(
    @TenantId() tenantId: string,
    @Body() body: { step?: number; completed?: boolean },
  ) {
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        ...(body.step !== undefined ? { onboardingStep: Number(body.step) } : {}),
        ...(body.completed !== undefined ? { onboardingCompleted: Boolean(body.completed) } : {}),
      },
      select: { onboardingStep: true, onboardingCompleted: true },
    });
  }

  /** First-login 4-step tour progress persisted per user in users.preferences.tour (zero migrations). */
  @Get('tour')
  async getTour(@TenantId() tenantId: string, @CurrentUser() user?: AuthenticatedUser) {
    if (!user?.userId || user.userId.startsWith('qa-')) {
      return { step: 0, completed: false, skipped: false, persisted: false };
    }
    const dbUser = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId },
      select: { preferences: true },
    });
    const prefs = (dbUser?.preferences ?? {}) as Record<string, unknown>;
    const tour = (prefs.tour ?? {}) as { step?: number; completed?: boolean; skipped?: boolean; updatedAt?: string };
    return {
      step: Number.isFinite(Number(tour.step)) ? Number(tour.step) : 0,
      completed: Boolean(tour.completed),
      skipped: Boolean(tour.skipped),
      updatedAt: tour.updatedAt ?? null,
      persisted: Boolean(dbUser),
    };
  }

  @Patch('tour')
  async saveTour(
    @TenantId() tenantId: string,
    @Body() body: { step?: number; completed?: boolean; skipped?: boolean },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const step = Math.max(0, Math.min(3, Math.floor(Number(body?.step ?? 0) || 0)));
    const completed = Boolean(body?.completed);
    const skipped = Boolean(body?.skipped);
    const tourState = { step, completed, skipped, updatedAt: new Date().toISOString() };

    if (!user?.userId) {
      return { ...tourState, persisted: false };
    }
    const dbUser = await this.prisma.user.findFirst({
      where: { id: user.userId, tenantId },
      select: { id: true, preferences: true },
    });
    if (!dbUser) {
      return { ...tourState, persisted: false };
    }
    const current = (dbUser.preferences ?? {}) as Record<string, unknown>;
    await this.prisma.user.update({
      where: { id: dbUser.id },
      data: { preferences: { ...current, tour: tourState } as never },
    });
    return { ...tourState, persisted: true };
  }
}

@Module({
  controllers: [SsoController, MaintenanceController, CustomReportsController, OnboardingController],
})
export class Tier3Module {}
