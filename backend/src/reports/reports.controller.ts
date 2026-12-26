import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { TenantId } from '../common/tenant.decorator.js';
import { ReportsService } from './reports.service.js';
import { ScheduledReportsService } from './scheduled-reports.service.js';

@Controller('api/reports')
export class ReportsController {
  constructor(
    private readonly reportsService: ReportsService,
    private readonly scheduledReports: ScheduledReportsService,
  ) {}

  @Get('categories')
  getCategories() {
    return this.reportsService.getCategories();
  }

  @Get('filters/options')
  getFilterOptions(@TenantId() tenantId: string) {
    return this.reportsService.getFilterOptions(tenantId);
  }

  @Get('saved-filters')
  listSavedFilters(@TenantId() tenantId: string) {
    return this.reportsService.listSavedFilters(tenantId);
  }

  @Post('save-filter')
  saveFilter(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name: string;
      category: string;
      reportType: string;
      filtersJson: Record<string, unknown>;
    },
  ) {
    return this.reportsService.saveFilter(tenantId, body);
  }

  @Delete('saved-filters/:id')
  deleteSavedFilter(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.reportsService.deleteSavedFilter(tenantId, id);
  }

  @Get('schedules')
  listSchedules(@TenantId() tenantId: string) {
    return this.scheduledReports.listWithNextRun(tenantId);
  }

  @Post('schedule')
  async createSchedule(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name: string;
      category: string;
      reportType: string;
      cron: string;
      recipients: string[];
      format?: string;
    },
  ) {
    const created = await this.reportsService.createSchedule(tenantId, body);
    await this.scheduledReports.enqueueRepeatable(tenantId, created.id, created.cron);
    return created;
  }

  @Post('schedules/:id/run')
  forceRunSchedule(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.scheduledReports.executeSchedule(tenantId, id);
  }

  @Delete('schedules/:id')
  deleteSchedule(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.scheduledReports.deleteSchedule(tenantId, id);
  }

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get(':category/:type/export')
  async exportReport(
    @TenantId() tenantId: string,
    @Param('category') category: string,
    @Param('type') type: string,
    @Query('format') format: string = 'csv',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleIds') vehicleIds?: string,
    @Query('company') company?: string,
    @Query('branch') branch?: string,
    @Query('driverId') driverId?: string,
    @Res() res?: Response,
  ) {
    const normalized = format === 'pdf' || format === 'xlsx' ? format : 'csv';
    const file = await this.reportsService.exportReport(
      tenantId,
      category,
      type,
      normalized,
      {
        from,
        to,
        vehicleIds: vehicleIds ? vehicleIds.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
        company: company || undefined,
        branch: branch || undefined,
        driverId: driverId || undefined,
      },
    );
    res?.setHeader('Content-Type', file.mimeType);
    res?.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res?.send(file.buffer);
  }

  @Get(':category/:type')
  getReport(
    @TenantId() tenantId: string,
    @Param('category') category: string,
    @Param('type') type: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleIds') vehicleIds?: string,
    @Query('company') company?: string,
    @Query('branch') branch?: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.reportsService.generateReport(tenantId, category, type, {
      from,
      to,
      vehicleIds: vehicleIds ? vehicleIds.split(',').map((id) => id.trim()).filter(Boolean) : undefined,
      company: company || undefined,
      branch: branch || undefined,
      driverId: driverId || undefined,
    });
  }
}
