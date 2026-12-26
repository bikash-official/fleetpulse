import {
  Body,
  Controller,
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
import { ELogService } from './elog.service.js';

@Controller('api/elog')
export class ELogController {
  constructor(private readonly elogService: ELogService) {}

  @Get('entries')
  listEntries(
    @TenantId() tenantId: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.elogService.listEntries(tenantId, driverId);
  }

  @Post('entries')
  createEntry(
    @TenantId() tenantId: string,
    @Body()
    body: {
      driverId: string;
      vehicleId?: string;
      geofenceId?: string;
      date: string;
      driveHours: number;
      workHours: number;
      restHours: number;
      notes?: string;
    },
  ) {
    return this.elogService.createEntry(tenantId, body);
  }

  @Get('violations')
  listViolations(@TenantId() tenantId: string) {
    return this.elogService.listViolations(tenantId);
  }

  @Get('unlock-requests')
  listUnlockRequests(@TenantId() tenantId: string) {
    return this.elogService.listUnlockRequests(tenantId);
  }

  @Post('unlock-requests')
  createUnlockRequest(
    @TenantId() tenantId: string,
    @Body() body: { driverId: string; entryId?: string; reason: string },
  ) {
    return this.elogService.createUnlockRequest(tenantId, body);
  }

  @Patch('unlock-requests/:id')
  reviewUnlockRequest(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Param('id') id: string,
    @Body() body: { status: 'APPROVED' | 'REJECTED' },
  ) {
    return this.elogService.reviewUnlockRequest(
      tenantId,
      id,
      body.status,
      user?.email ?? 'admin@fleetpulse.com.au',
    );
  }

  @Get('cycles')
  getCycles(
    @TenantId() tenantId: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.elogService.getCycles(tenantId, driverId);
  }
}
