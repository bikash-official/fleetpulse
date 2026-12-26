import { Controller, ForbiddenException, Post } from '@nestjs/common';
import { FULL_FLEET_TENANT_ID, SeedService } from './seed.service.js';

@Controller('api/seed')
export class SeedController {
  constructor(private readonly seedService: SeedService) {}

  @Post('full-fleet')
  async seedFullFleet() {
    if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
      throw new ForbiddenException('Demo seeding is disabled in production.');
    }
    return this.seedService.seedFullFleet(FULL_FLEET_TENANT_ID);
  }
}
