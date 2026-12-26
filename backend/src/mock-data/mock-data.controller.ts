import { Controller, ForbiddenException, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { MockDataService } from './mock-data.service.js';

@Controller('api/mock-data')
export class MockDataController {
  constructor(private readonly mockDataService: MockDataService) {}

  private assertDevOnly() {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
      throw new ForbiddenException('Mock data endpoints are disabled in production.');
    }
  }

  @Post('seed')
  async seedSydneyFleet(@TenantId() tenantId: string) {
    this.assertDevOnly();
    return this.mockDataService.seedSydneyFleet(tenantId);
  }

  @Post('tick')
  async simulateMovementTick(@TenantId() tenantId: string) {
    this.assertDevOnly();
    return this.mockDataService.simulateMovementTick(tenantId);
  }
}
