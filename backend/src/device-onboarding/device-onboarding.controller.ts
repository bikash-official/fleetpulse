import { Body, Controller, Get, Param, Patch, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../auth/jwt-auth.guard.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { DeviceOnboardingService } from './device-onboarding.service.js';

@Controller('api/onboarding')
export class DeviceOnboardingController {
  constructor(private readonly service: DeviceOnboardingService) {}

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('device-models')
  listDeviceModels() {
    return this.service.listDeviceModels();
  }

  @Roles('SUPER_ADMIN', 'RESELLER')
  @Get('device-choices')
  listDeviceChoices() {
    return this.service.listCustomerDeviceChoices();
  }

  @Get('carriers')
  listCarriers() {
    return this.service.listCarriers();
  }

  @Get('devices')
  listDevices(
    @TenantId() tenantId: string,
    @Query('model') model?: string,
    @Query('status') status?: string,
    @Query('carrier') carrier?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listDevices(tenantId, { model, status, carrier, search });
  }

  @Get('devices/export')
  async exportDevices(@TenantId() tenantId: string, @Res() res: Response) {
    const csv = await this.service.exportDevicesCsv(tenantId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-devices.csv"');
    res.send(csv);
  }

  @Post('devices')
  createDevice(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body()
    body: {
      imei: string;
      serialNumber?: string;
      deviceName?: string;
      modelId?: string;
      model?: string;
      protocol?: string;
      simCardId?: string;
      vehicleId?: string;
      installationDate?: string;
      technicianId?: string;
      notes?: string;
      hasElock?: boolean;
    },
  ) {
    return this.service.createDevice(tenantId, body, user?.email);
  }

  @Post('devices/bulk')
  bulkDevices(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body()
    body: { rows: Array<{ imei: string; model?: string; serialNumber?: string; iccid?: string; vehicleRegistration?: string }> },
  ) {
    return this.service.bulkImportDevices(tenantId, body.rows ?? [], user?.email);
  }

  @Post('devices/:id/assign-vehicle')
  assignVehicle(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: { vehicleId: string; reassign?: boolean },
  ) {
    return this.service.assignVehicle(tenantId, id, body.vehicleId, user?.email, { reassign: Boolean(body.reassign) });
  }

  @Post('devices/:id/assign-sim')
  assignSim(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body() body: { simCardId: string },
  ) {
    return this.service.assignSim(tenantId, id, body.simCardId, user?.email);
  }

  @Get('devices/:id/config-card')
  async configCard(@TenantId() tenantId: string, @Param('id') id: string, @Res() res: Response) {
    const pdf = await this.service.generateConfigCardPdf(tenantId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fleetpulse-install-card-${id}.pdf"`);
    res.send(pdf);
  }

  @Post('generate-installation-card')
  async generateInstallationCard(
    @TenantId() tenantId: string,
    @Body()
    body: {
      deviceId?: string;
      reportingIntervalSec?: number;
      apn?: string;
      apnUser?: string;
      apnPassword?: string;
      supportContact?: string;
    },
    @Res() res: Response,
  ) {
    const pdf = await this.service.generateConfigCardPdf(tenantId, String(body.deviceId ?? ''), {
      reportingIntervalSec: body.reportingIntervalSec,
      apnOverride: body.apn,
      apnUser: body.apnUser,
      apnPassword: body.apnPassword,
      supportContact: body.supportContact,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fleetpulse-install-card-${body.deviceId ?? 'device'}.pdf"`);
    res.send(pdf);
  }

  @Get('device-models/:id/wiring-diagram')
  async wiringDiagram(@Param('id') id: string, @Res() res: Response) {
    const svg = await this.service.generateWiringDiagramSvg(id);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.send(svg);
  }

  @Post('verify-device')
  verifyDevice(
    @TenantId() tenantId: string,
    @Body() body: { deviceId?: string; imei?: string },
  ) {
    return this.service.verifyDevice(tenantId, body);
  }

  @Get('sim-cards')
  listSims(
    @TenantId() tenantId: string,
    @Query('carrier') carrier?: string,
    @Query('status') status?: string,
    @Query('search') search?: string,
  ) {
    return this.service.listSimCards(tenantId, { carrier, status, search });
  }

  @Post('sim-cards')
  createSim(
    @TenantId() tenantId: string,
    @Body()
    body: {
      iccid: string;
      imsi?: string;
      phoneNumber?: string;
      carrier: string;
      apn?: string;
      apnUser?: string;
      apnPassword?: string;
      notes?: string;
      dataLimitMb?: number;
      dataUsedMb?: number;
      status?: string;
      expiresAt?: string;
    },
  ) {
    return this.service.createSimCard(tenantId, body);
  }

  @Post('sim-cards/bulk')
  bulkSims(
    @TenantId() tenantId: string,
    @Body() body: { rows: Array<{ iccid: string; imsi?: string; carrier: string; apn?: string; dataLimitMb?: number }> },
  ) {
    return this.service.bulkImportSimCards(tenantId, body.rows ?? []);
  }

  @Patch('sim-cards/:id')
  updateSim(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status?: string; dataUsedMb?: number; dataLimitMb?: number },
  ) {
    return this.service.updateSimCard(tenantId, id, body);
  }

  @Get('installations')
  listInstallations(@TenantId() tenantId: string) {
    return this.service.listInstallations(tenantId);
  }

  @Post('installations')
  scheduleInstallation(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body: { deviceId: string; vehicleId?: string; technicianId?: string; scheduledAt?: string; notes?: string },
  ) {
    return this.service.scheduleInstallation(tenantId, body, user?.email);
  }

  @Patch('installations/:id')
  updateInstallation(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body()
    body: {
      status?: string;
      technicianId?: string;
      notes?: string;
      beforePhotoUrl?: string;
      afterPhotoUrl?: string;
      wiringPhotoUrl?: string;
    },
  ) {
    return this.service.updateInstallation(tenantId, id, body);
  }

  @Patch('installations/:id/complete')
  completeInstallation(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
    @Body()
    body: {
      beforePhotoUrl?: string;
      afterPhotoUrl?: string;
      wiringPhotoUrl?: string;
      signOffUrl?: string;
      notes?: string;
      verifyOnline?: boolean;
    },
  ) {
    return this.service.completeInstallation(tenantId, id, body, user?.email);
  }

  @Get('progress')
  getProgress(@TenantId() tenantId: string, @CurrentUser() user: AuthenticatedUser | null) {
    return this.service.getProgress(tenantId, user?.email ?? 'default');
  }

  @Post('progress')
  recordStep(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Body() body: { step: string; metadata?: Record<string, unknown> },
  ) {
    return this.service.recordStep(tenantId, user?.email ?? 'default', body.step, body.metadata);
  }
}
