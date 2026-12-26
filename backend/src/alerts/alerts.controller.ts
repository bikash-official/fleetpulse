import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CurrentUser,
  TenantId,
  type AuthenticatedUser,
} from '../common/tenant.decorator.js';
import { AlertsService } from './alerts.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/alerts')
export class AlertsController {
  constructor(
    private readonly alertsService: AlertsService,
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  listAlerts(
    @TenantId() tenantId: string,
    @Query('priority') priority?: string,
    @Query('ack') ack?: string,
  ) {
    return this.alertsService.listAlerts(tenantId, priority, ack);
  }

  @Get('counts')
  getCounts(@TenantId() tenantId: string) {
    return this.alertsService.getCounts(tenantId);
  }

  @Post(':id/ack')
  acknowledge(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
  ) {
    return this.alertsService.acknowledgeAlert(
      tenantId,
      id,
      user?.email ?? 'admin@fleetpulse.com.au',
    );
  }

  @Get('rules')
  listRules(@TenantId() tenantId: string) {
    return this.alertsService.listRules(tenantId);
  }

  @Post('rules')
  createRule(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name: string;
      ruleType: string;
      thresholdValue?: number;
      thresholdUnit?: string;
      channels?: string[];
    },
  ) {
    return this.alertsService.createRule(tenantId, body);
  }

  @Patch('rules/:id')
  updateRule(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body()
    body: {
      name?: string;
      thresholdValue?: number;
      channels?: string[];
      isEnabled?: boolean;
    },
  ) {
    return this.alertsService.updateRule(tenantId, id, body);
  }

  @Delete('rules/:id')
  deleteRule(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.alertsService.deleteRule(tenantId, id);
  }

  @Post('rules/:id/test-send')
  async testSendRule(@TenantId() tenantId: string, @Param('id') id: string) {
    const rules = await this.alertsService.listRules(tenantId);
    const rule = rules.find((r) => r.id === id);
    const channels = Array.isArray(rule?.channels)
      ? (rule.channels as Array<'EMAIL' | 'SMS' | 'PUSH'>)
      : (['EMAIL', 'SMS', 'PUSH'] as Array<'EMAIL' | 'SMS' | 'PUSH'>);
    const deliveries = await this.notificationsService.sendMultiChannel(tenantId, {
      channels,
      subject: `[Test Alert] ${rule?.name ?? 'FleetPulse Rule'}`,
      message: `Test notification dispatched for rule ${rule?.code ?? id} (${rule?.ruleType ?? 'ALERT'}).`,
      template: 'RULE_TEST',
    });
    return { tenantId, ruleId: id, deliveries };
  }

  @Get('email-logs')
  getEmailLogs(@TenantId() tenantId: string) {
    return this.notificationsService.getEmailLogs(tenantId);
  }

  @Post(':id/resolve')
  async resolveAlert(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { note?: string },
  ) {
    const res = await this.prisma.alert.updateMany({
      where: { id, tenantId, deletedAt: null },
      data: {
        isAcknowledged: true,
        resolvedAt: new Date(),
        resolvedBy: user?.email ?? 'admin@fleetpulse.com.au',
        resolutionNote: body.note?.trim() || 'Resolved by operator',
      },
    });
    return { resolved: res.count > 0, id };
  }

  @Get('escalations')
  listEscalations(@TenantId() tenantId: string) {
    return this.prisma.alertEscalationRule.findMany({
      where: { tenantId },
      orderBy: { escalateAfterMin: 'asc' },
    });
  }

  @Post('escalations')
  createEscalation(
    @TenantId() tenantId: string,
    @Body() body: { name?: string; priority?: string; escalateAfterMin?: number; targetRole?: string; channels?: string[] },
  ) {
    return this.prisma.alertEscalationRule.create({
      data: {
        tenantId,
        name: body.name?.trim() || 'Default Escalation',
        priority: (body.priority ?? 'HIGH').toUpperCase(),
        escalateAfterMin: Math.max(1, Number(body.escalateAfterMin ?? 15)),
        targetRole: (body.targetRole ?? 'MANAGER').toUpperCase(),
        channels: body.channels ?? ['EMAIL', 'SMS'],
      },
    });
  }
}
