import { forwardRef, Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module.js';
import { GatewayModule } from '../gateway/gateway.module.js';
import { TelemetryModule } from '../telemetry/telemetry.module.js';
import { PositionPollerService } from './position-poller.service.js';
import { PositionsWsService } from './positions-ws.service.js';

@Module({
  imports: [TelemetryModule, AlertsModule, forwardRef(() => GatewayModule)],
  providers: [PositionsWsService, PositionPollerService],
  exports: [PositionsWsService],
})
export class RealtimeModule {}
