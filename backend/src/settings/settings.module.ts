import { Module } from '@nestjs/common';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';
import { VehiclesBulkController } from './vehicles-bulk.controller.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';

@Module({
  imports: [TelemetryModule],
  controllers: [SettingsController, VehiclesBulkController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
