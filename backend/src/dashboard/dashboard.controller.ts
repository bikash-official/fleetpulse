import { Controller, Get, Query } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { DashboardService } from './dashboard.service.js';

@Controller('api/dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('metrics')
  async getMetrics(@TenantId() tenantId: string) {
    return this.dashboardService.getFleetMetrics(tenantId);
  }

  @Get('summary')
  async getSummary(@TenantId() tenantId: string) {
    return this.dashboardService.getFleetMetrics(tenantId);
  }

  @Get('vehicles')
  async getTrackingVehicles(
    @TenantId() tenantId: string,
    @Query('search') search?: string,
  ) {
    const vehicles = await this.dashboardService.getTrackingVehicles(
      tenantId,
      search,
    );
    return {
      tenantId,
      count: vehicles.length,
      vehicles,
    };
  }

  @Get('charts')
  async getChartsAnalytics(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.dashboardService.getChartsAnalytics(tenantId, vehicleId);
  }
}
