import { Module } from '@nestjs/common';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { MockDataController } from './mock-data.controller.js';
import { MockDataService } from './mock-data.service.js';

@Module({
  imports: [TelemetryModule],
  controllers: [MockDataController],
  providers: [MockDataService],
  exports: [MockDataService],
})
export class MockDataModule {}
