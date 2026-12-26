import { Module } from '@nestjs/common';
import { ELogController } from './elog.controller.js';
import { ELogService } from './elog.service.js';

@Module({
  controllers: [ELogController],
  providers: [ELogService],
  exports: [ELogService],
})
export class ELogModule {}
