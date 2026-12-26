import { Global, Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service.js';
import { WebPushController } from './web-push.controller.js';

@Global()
@Module({
  controllers: [WebPushController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
