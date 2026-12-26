import { Controller, Get, Param } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { ChartsService } from './charts.service.js';

@Controller('api/charts')
export class ChartsController {
  constructor(private readonly chartsService: ChartsService) {}

  @Get('fleet-status')
  getFleetStatus(@TenantId() tenantId: string) {
    return this.chartsService.getFleetStatus(tenantId);
  }

  @Get('availability')
  getAvailability(@TenantId() tenantId: string) {
    return this.chartsService.getAvailability(tenantId);
  }

  @Get('data-frequency')
  getDataFrequency(@TenantId() tenantId: string) {
    return this.chartsService.getDataFrequency(tenantId);
  }

  @Get('brand-model')
  getBrandModel(@TenantId() tenantId: string) {
    return this.chartsService.getBrandModel(tenantId);
  }

  @Get('object-group')
  getObjectGroup(@TenantId() tenantId: string) {
    return this.chartsService.getObjectGroup(tenantId);
  }

  @Get('application-usage')
  getApplicationUsage(@TenantId() tenantId: string) {
    return this.chartsService.getApplicationUsage(tenantId);
  }

  @Get('tickets-status')
  getTicketsStatus(@TenantId() tenantId: string) {
    return this.chartsService.getTicketsStatus(tenantId);
  }

  @Get('inactive-buckets')
  getInactiveBuckets(@TenantId() tenantId: string) {
    return this.chartsService.getInactiveBuckets(tenantId);
  }

  @Get('faulty-error-codes')
  getFaultyErrorCodes(@TenantId() tenantId: string) {
    return this.chartsService.getFaultyErrorCodes(tenantId);
  }

  @Get('devices-vs-project')
  getDevicesVsProject(@TenantId() tenantId: string) {
    return this.chartsService.getDevicesVsProject(tenantId);
  }

  @Get('email-log')
  getEmailLog(@TenantId() tenantId: string) {
    return this.chartsService.getEmailLog(tenantId);
  }

  @Get('web-vs-mobile')
  getWebVsMobile(@TenantId() tenantId: string) {
    return this.chartsService.getWebVsMobile(tenantId);
  }

  @Get('speed-time/:vehicleId')
  getSpeedTime(
    @TenantId() tenantId: string,
    @Param('vehicleId') vehicleId: string,
  ) {
    return this.chartsService.getSpeedTime(tenantId, vehicleId);
  }

  @Get('battery-dist')
  getBatteryDist(@TenantId() tenantId: string) {
    return this.chartsService.getBatteryDist(tenantId);
  }

  @Get('voltage-dist')
  getVoltageDist(@TenantId() tenantId: string) {
    return this.chartsService.getVoltageDist(tenantId);
  }

  @Get('work-hours')
  getWorkHours(@TenantId() tenantId: string) {
    return this.chartsService.getWorkHours(tenantId);
  }
}
