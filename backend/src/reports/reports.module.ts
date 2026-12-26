import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { ScheduledReportsService } from './scheduled-reports.service.js';

@Module({
  controllers: [ReportsController],
  providers: [ReportsService, ScheduledReportsService],
  exports: [ReportsService, ScheduledReportsService],
})
export class ReportsModule {}
