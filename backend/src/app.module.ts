import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { JwtAuthGuard } from './auth/jwt-auth.guard.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AnalyticsPlusModule } from './analytics-plus/analytics-plus.module.js';
import { AssetTrackingModule } from './assets/assets.module.js';
import { CoachingModule } from './coaching/coaching.module.js';
import { CarrierIntegrationModule } from './carrier-integration/carrier-integration.module.js';
import { DeviceCompatibilityModule } from './device-compatibility/device-compatibility.module.js';
import { DeviceOnboardingModule } from './device-onboarding/device-onboarding.module.js';
import { DeviceStatusModule } from './device-status/device-status.module.js';
import { DriversV2Module } from './drivers/drivers-v2.module.js';
import { EldModule } from './eld/eld.module.js';
import { EsgModule } from './esg/esg.module.js';
import { FuelCardsModule } from './fuel-cards/fuel-cards.module.js';
import { GatewayModule } from './gateway/gateway.module.js';
import { GpsSimulatorModule } from './simulator/gps-simulator.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { SimManagementModule } from './sim-management/sim-management.module.js';
import { OperationsModule } from './operations/operations.module.js';
import { PredictiveMaintenanceModule } from './predictive-maintenance/predictive-maintenance.module.js';
import { RoutingModule } from './routing/routing.module.js';
import { SecurityModule } from './security/security.module.js';
import { VideoTelematicsModule } from './video-telematics/video-telematics.module.js';
import { WorkOrdersModule } from './work-orders/work-orders.module.js';
import { YardManagementModule } from './yard/yard.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { SimModule } from './sim/sim.module.js';
import { TripsModule } from './trips/trips.module.js';
import { TroubleshootingModule } from './troubleshooting/troubleshooting.module.js';
import { TyreManagementModule } from './tyres/tyres.module.js';
import { VehiclesModule } from './vehicles/vehicles.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { BillingModule } from './billing/billing.module.js';
import { JwtAuthMiddleware } from './auth/jwt-auth.middleware.js';
import { RequestIdMiddleware } from './common/request-id.middleware.js';
import { SydneyTimezoneInterceptor } from './common/sydney-timezone.interceptor.js';
import { InsightsModule } from './insights/insights.module.js';
import { BmsModule } from './bms/bms.module.js';
import { ChartsModule } from './charts/charts.module.js';
import { CloudDownloadModule } from './cloud-download/cloud-download.module.js';
import { CrmModule } from './crm/crm.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DeveloperModule } from './developer/developer.module.js';
import { Tier1Module } from './enterprise/tier1.module.js';
import { Tier2Module } from './enterprise/tier2.module.js';
import { Tier3Module } from './enterprise/tier3.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { ELogModule } from './elog/elog.module.js';
import { FuelModule } from './fuel/fuel.module.js';
import { MockDataModule } from './mock-data/mock-data.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { ObdModule } from './obd/obd.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { RedisModule } from './redis/redis.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RfidModule } from './rfid/rfid.module.js';
import { SeedModule } from './seed/seed.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { TemperatureModule } from './temperature/temperature.module.js';
import { TelemetryModule } from './telemetry/telemetry.module.js';
import { CargoSafetyModule } from './cargo-safety/cargo-safety.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'fleetpulse-backend',
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 120,
      },
    ]),
    PrismaModule,
    RedisModule,
    NotificationsModule,
    AuthModule,
    AdminModule,
    BillingModule,
    TelemetryModule,
    MockDataModule,
    DashboardModule,
    ChartsModule,
    SeedModule,
    ReportsModule,
    AlertsModule,
    FuelModule,
    BmsModule,
    ObdModule,
    TemperatureModule,
    RfidModule,
    DocumentsModule,
    ELogModule,
    CrmModule,
    CloudDownloadModule,
    SettingsModule,
    RealtimeModule,
    CargoSafetyModule,
    DeveloperModule,
    Tier1Module,
    Tier2Module,
    Tier3Module,
    InsightsModule,
    VehiclesModule,
    SimModule,
    ExpensesModule,
    TripsModule,
    AddressesModule,
    DeviceOnboardingModule,
    DriversV2Module,
    OperationsModule,
    SecurityModule,
    AnalyticsPlusModule,
    IntegrationsModule,
    VideoTelematicsModule,
    WorkOrdersModule,
    RoutingModule,
    FuelCardsModule,
    CoachingModule,
    AssetTrackingModule,
    EsgModule,
    PredictiveMaintenanceModule,
    EldModule,
    YardManagementModule,
    GatewayModule,
    CarrierIntegrationModule,
    SimManagementModule,
    DeviceStatusModule,
    GpsSimulatorModule,
    DeviceCompatibilityModule,
    TroubleshootingModule,
    TyreManagementModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: SydneyTimezoneInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware, JwtAuthMiddleware).forRoutes('*');
  }
}
