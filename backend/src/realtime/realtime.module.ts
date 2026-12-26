import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { PositionPollerService } from './position-poller.service.js';
import { PositionsWsService } from './positions-ws.service.js';

@Module({
  imports: [TelemetryModule, AlertsModule],
  providers: [PositionsWsService, PositionPollerService],
  exports: [PositionsWsService],
})
export class RealtimeModule {}
