import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  CurrentUser,
  TenantId,
  type AuthenticatedUser,
} from '../common/tenant.decorator.js';
import { CloudDownloadService } from './cloud-download.service.js';

@Controller('api/cloud-downloads')
export class CloudDownloadController {
  constructor(private readonly service: CloudDownloadService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.service.list(tenantId);
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body()
    body: {
      company: string;
      branch: string;
      plateNo: string;
      channelNo?: number;
      task?: string;
      startAt: string;
      endAt: string;
    },
  ) {
    return this.service.create(tenantId, {
      ...body,
      requestedBy: user?.email ?? 'admin@fleetpulse.com.au',
    });
  }

  @Get(':id/file')
  async downloadFile(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const file = await this.service.getFile(tenantId, id);
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.content);
  }

  @Delete(':id')
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.service.remove(tenantId, id);
  }
}
