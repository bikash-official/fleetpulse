import { Module } from '@nestjs/common';
import { DeviceOnboardingController } from './device-onboarding.controller.js';
import { DeviceOnboardingService } from './device-onboarding.service.js';

@Module({
  controllers: [DeviceOnboardingController],
  providers: [DeviceOnboardingService],
  exports: [DeviceOnboardingService],
})
export class DeviceOnboardingModule {}
