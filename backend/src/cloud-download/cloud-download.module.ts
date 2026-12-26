import { Module } from '@nestjs/common';
import { CloudDownloadController } from './cloud-download.controller.js';
import { CloudDownloadService } from './cloud-download.service.js';

@Module({
  controllers: [CloudDownloadController],
  providers: [CloudDownloadService],
  exports: [CloudDownloadService],
})
export class CloudDownloadModule {}
