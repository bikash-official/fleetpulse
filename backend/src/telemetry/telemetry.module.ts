import { Module } from '@nestjs/common';
import { TelemetryEngineController } from './telemetry-engine.controller.js';
import { TelemetryEngineService } from './telemetry-engine.service.js';

@Module({
  controllers: [TelemetryEngineController],
  providers: [TelemetryEngineService],
  exports: [TelemetryEngineService],
})
export class TelemetryModule {}
