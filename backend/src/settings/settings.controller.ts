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
import { TenantId } from '../common/tenant.decorator.js';
import type {
  CreateAnnouncementDto,
  CreateApiKeyDto,
  CreateDriverDto,
  CreateExpenseCategoryDto,
  CreateGeofenceDto,
  CreatePartDto,
  CreateReminderDto,
  CreateTechnicianDto,
  CreateTechnicianTaskDto,
  CreateUserDto,
  CreateVendorDto,
  ToggleAlertRuleDto,
  UpdateObjectDto,
  UpdateTechnicianLeaveDto,
} from './settings.dto.js';
import { SettingsService } from './settings.service.js';

@Controller('api/settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  // Users
  @Get('users')
  listUsers(@TenantId() tenantId: string) {
    return this.settingsService.listUsers(tenantId);
  }

  @Post('users')
  createUser(@TenantId() tenantId: string, @Body() dto: CreateUserDto) {
    return this.settingsService.createUser(tenantId, dto);
  }

  @Delete('users/:id')
  deleteUser(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteUser(tenantId, id);
  }

  // Objects
  @Get('objects')
  listObjects(
    @TenantId() tenantId: string,
    @Query('search') search?: string,
  ) {
    return this.settingsService.listObjects(tenantId, search);
  }

  @Patch('objects/:id')
  updateObject(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateObjectDto,
  ) {
    return this.settingsService.updateObject(tenantId, id, dto);
  }

  // Alert Rules
  @Get('alert-rules')
  listAlertRules(@TenantId() tenantId: string) {
    return this.settingsService.listAlertRules(tenantId);
  }

  @Patch('alert-rules/:id')
  updateAlertRule(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: ToggleAlertRuleDto,
  ) {
    return this.settingsService.updateAlertRule(tenantId, id, dto);
  }

  // Drivers
  @Get('drivers')
  listDrivers(@TenantId() tenantId: string) {
    return this.settingsService.listDrivers(tenantId);
  }

  @Post('drivers')
  createDriver(@TenantId() tenantId: string, @Body() dto: CreateDriverDto) {
    return this.settingsService.createDriver(tenantId, dto);
  }

  @Delete('drivers/:id')
  deleteDriver(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteDriver(tenantId, id);
  }

  // Master: Announcements, Reminders, Expense Categories
  @Get('announcements')
  listAnnouncements(@TenantId() tenantId: string) {
    return this.settingsService.listAnnouncements(tenantId);
  }

  @Post('announcements')
  createAnnouncement(
    @TenantId() tenantId: string,
    @Body() dto: CreateAnnouncementDto,
  ) {
    return this.settingsService.createAnnouncement(tenantId, dto);
  }

  @Delete('announcements/:id')
  deleteAnnouncement(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteAnnouncement(tenantId, id);
  }

  @Get('reminders')
  listReminders(@TenantId() tenantId: string) {
    return this.settingsService.listReminders(tenantId);
  }

  @Post('reminders')
  createReminder(@TenantId() tenantId: string, @Body() dto: CreateReminderDto) {
    return this.settingsService.createReminder(tenantId, dto);
  }

  @Delete('reminders/:id')
  deleteReminder(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteReminder(tenantId, id);
  }

  @Get('expense-categories')
  listExpenseCategories(@TenantId() tenantId: string) {
    return this.settingsService.listExpenseCategories(tenantId);
  }

  @Post('expense-categories')
  createExpenseCategory(
    @TenantId() tenantId: string,
    @Body() dto: CreateExpenseCategoryDto,
  ) {
    return this.settingsService.createExpenseCategory(tenantId, dto);
  }

  @Delete('expense-categories/:id')
  deleteExpenseCategory(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteExpenseCategory(tenantId, id);
  }

  // Geofences
  @Get('geofences')
  listGeofences(@TenantId() tenantId: string) {
    return this.settingsService.listGeofences(tenantId);
  }

  @Get('geofences/events')
  listGeofenceEvents(
    @TenantId() tenantId: string,
    @Query('geofenceId') geofenceId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    return this.settingsService.listGeofenceEvents(tenantId, geofenceId, Number(limitRaw ?? 100));
  }

  @Post('geofences')
  createGeofence(@TenantId() tenantId: string, @Body() dto: CreateGeofenceDto) {
    return this.settingsService.createGeofence(tenantId, dto);
  }

  @Patch('geofences/:id')
  updateGeofence(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: { name?: string; description?: string; color?: string; isActive?: boolean; address?: string },
  ) {
    return this.settingsService.updateGeofence(tenantId, id, dto);
  }

  @Delete('geofences/:id')
  deleteGeofence(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.deleteGeofence(tenantId, id);
  }

  // Technical
  @Get('technicians')
  listTechnicians(@TenantId() tenantId: string) {
    return this.settingsService.listTechnicians(tenantId);
  }

  @Post('technicians')
  createTechnician(
    @TenantId() tenantId: string,
    @Body() dto: CreateTechnicianDto,
  ) {
    return this.settingsService.createTechnician(tenantId, dto);
  }

  @Patch('technicians/:id/leave')
  updateTechnicianLeave(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateTechnicianLeaveDto,
  ) {
    return this.settingsService.updateTechnicianLeave(tenantId, id, dto);
  }

  @Get('technician-tasks')
  listTechnicianTasks(@TenantId() tenantId: string) {
    return this.settingsService.listTechnicianTasks(tenantId);
  }

  @Post('technician-tasks')
  createTechnicianTask(
    @TenantId() tenantId: string,
    @Body() dto: CreateTechnicianTaskDto,
  ) {
    return this.settingsService.createTechnicianTask(tenantId, dto);
  }

  // Billing
  @Get('tariff-plans')
  listTariffPlans(@TenantId() tenantId: string) {
    return this.settingsService.listTariffPlans(tenantId);
  }

  @Get('parts')
  listParts(@TenantId() tenantId: string) {
    return this.settingsService.listParts(tenantId);
  }

  @Post('parts')
  createPart(@TenantId() tenantId: string, @Body() dto: CreatePartDto) {
    return this.settingsService.createPart(tenantId, dto);
  }

  @Get('vendors')
  listVendors(@TenantId() tenantId: string) {
    return this.settingsService.listVendors(tenantId);
  }

  @Post('vendors')
  createVendor(@TenantId() tenantId: string, @Body() dto: CreateVendorDto) {
    return this.settingsService.createVendor(tenantId, dto);
  }

  // Developer API Keys
  @Get('api-keys')
  listApiKeys(@TenantId() tenantId: string) {
    return this.settingsService.listApiKeys(tenantId);
  }

  @Post('api-keys')
  createApiKey(@TenantId() tenantId: string, @Body() dto: CreateApiKeyDto) {
    return this.settingsService.createApiKey(tenantId, dto);
  }

  @Delete('api-keys/:id')
  revokeApiKey(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.settingsService.revokeApiKey(tenantId, id);
  }

  // Extended Enterprise Settings: Addresses, Audit Logs, Customisation, Invoices, Sub-Users, Consent Assignment
  @Get('addresses')
  listAddresses(@TenantId() tenantId: string) {
    return this.settingsService.listAddresses(tenantId);
  }

  @Get('audit-logs')
  listAuditLogs(@TenantId() tenantId: string) {
    return this.settingsService.listAuditLogs(tenantId);
  }

  @Get('invoices')
  listInvoices(@TenantId() tenantId: string) {
    return this.settingsService.listInvoices(tenantId);
  }

  @Get('technician-leaves')
  listTechnicianLeaves(@TenantId() tenantId: string) {
    return this.settingsService.listTechnicianLeaves(tenantId);
  }

  @Get('customisation')
  getCustomisation(@TenantId() tenantId: string) {
    return this.settingsService.getCustomisation(tenantId);
  }

  @Get('region-config')
  getRegionConfig(
    @TenantId() tenantId: string,
    @Query('region') regionOverride?: string,
  ) {
    return this.settingsService.getRegionConfig(tenantId, regionOverride);
  }

  @Patch('customisation')
  updateCustomisation(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name?: string;
      abn?: string;
      region?: string;
      logoUrl?: string;
      sidebarTitle?: string;
      brandColor?: string;
      defaultAppTier?: string;
      locale?: string;
      currency?: string;
      smsSenderId?: string;
      themeJson?: Record<string, unknown>;
    },
  ) {
    return this.settingsService.updateCustomisation(tenantId, body);
  }

  @Post('terms/accept')
  acceptTerms(
    @TenantId() tenantId: string,
    @Body() body: { version: string; userEmail?: string },
  ) {
    return this.settingsService.acceptTerms(tenantId, body.version || 'v2.0-au-2026', body.userEmail);
  }

  @Get('sub-users')
  listSubUsers(@TenantId() tenantId: string) {
    return this.settingsService.listUsers(tenantId);
  }

  @Post('drivers/:id/assign')
  assignDriver(
    @TenantId() tenantId: string,
    @Param('id') driverId: string,
    @Body()
    body: { vehicleId: string; consentAccepted: boolean; consentNote?: string },
  ) {
    return this.settingsService.assignDriverWithConsent(tenantId, driverId, body);
  }

  @Post('devices/provision')
  provisionDevice(
    @TenantId() tenantId: string,
    @Body()
    body: {
      registrationNumber: string;
      name: string;
      imei: string;
      protocol: 'teltonika' | 'gt06' | 'gl200' | 'jt808' | 'concox' | 'queclink' | 'fp-http' | 'osmand';
      companyName?: string;
      branchName?: string;
      make?: string;
      model?: string;
      apn?: string;
    },
  ) {
    return this.settingsService.provisionDevice(tenantId, body);
  }
}
