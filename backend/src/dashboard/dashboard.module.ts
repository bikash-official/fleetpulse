import { Module } from '@nestjs/common';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { DashboardLayoutsController } from './layouts.controller.js';

@Module({
  controllers: [DashboardController, DashboardLayoutsController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
