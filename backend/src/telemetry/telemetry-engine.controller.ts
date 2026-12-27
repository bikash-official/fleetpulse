import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Roles } from '../auth/jwt-auth.guard.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { TelemetryEngineService } from './telemetry-engine.service.js';

@Controller('api/telemetry')
export class TelemetryEngineController {
  constructor(private readonly telemetryEngine: TelemetryEngineService) {}

  @Get('health')
  async getHealth() {
    return this.telemetryEngine.checkHealth();
  }

  @Get('devices')
  async getLiveDevices(@TenantId() tenantId: string) {
    const devices = await this.telemetryEngine.getLiveDevices(tenantId);
    return {
      tenantId,
      count: devices.length,
      devices,
    };
  }

  @Get('positions')
  async getLivePositions(@TenantId() tenantId: string) {
    const positions = await this.telemetryEngine.getLivePositions(tenantId);
    return {
      tenantId,
      count: positions.length,
      positions,
    };
  }

  @Get('routes')
  async getHistoricalRoute(
    @TenantId() tenantId: string,
    @Query('deviceId') deviceId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const route = await this.telemetryEngine.getHistoricalRoute(
      tenantId,
      deviceId,
      from ?? defaultFrom.toISOString(),
      to ?? now.toISOString(),
    );

    return {
      tenantId,
      deviceId,
      pointsCount: route.length,
      route,
    };
  }

  @Roles('SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'DISPATCHER', 'OPERATOR')
  @Post('commands/otp')
  async requestCommandOtp(
    @TenantId() tenantId: string,
    @Body() body: { vehicleId: string; commandType: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.telemetryEngine.issueCommandOtp(tenantId, body.vehicleId, body.commandType, {
      userId: user?.userId,
      email: user?.email,
    });
  }

  @Roles('SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'DISPATCHER', 'OPERATOR')
  @Post('commands')
  async sendCommand(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      commandType: string;
      notes?: string;
      challengeId?: string;
      otpCode?: string;
      confirmMovingOverride?: boolean;
    },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.telemetryEngine.sendCommand(
      tenantId,
      body.vehicleId,
      body.commandType,
      body.notes,
      user?.email,
      {
        challengeId: body.challengeId,
        otpCode: body.otpCode,
        confirmMovingOverride: body.confirmMovingOverride,
        userId: user?.userId,
      },
    );
  }

  @Get('commands')
  async listCommandLogs(@TenantId() tenantId: string) {
    return this.telemetryEngine.listCommandLogs(tenantId);
  }

  @Get('device-health')
  async getDeviceHealth(@TenantId() tenantId: string) {
    return this.telemetryEngine.getDeviceHealth(tenantId);
  }
}
