import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TenantId } from '../common/tenant.decorator.js';
import type { BulkVehicleRowDto } from './settings.dto.js';
import { SettingsService } from './settings.service.js';

function parseCsvBuffer(buf: Buffer): BulkVehicleRowDto[] {
  const lines = buf
    .toString('utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const idx = (name: string, fallback: number) => {
    const found = headers.indexOf(name);
    return found >= 0 ? found : fallback;
  };
  return lines.slice(1).map((line) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    return {
      registrationNumber: cols[idx('registrationnumber', 0)] ?? '',
      name: cols[idx('name', 1)] ?? '',
      companyName: cols[idx('companyname', 2)] || 'FleetPulse Logistics Pty Ltd',
      branchName: cols[idx('branchname', 3)] || 'Sydney Metro Hub',
      make: cols[idx('make', 4)] || undefined,
      model: cols[idx('model', 5)] || undefined,
      imei: cols[idx('imei', 6)] || undefined,
    };
  });
}

@Controller('api/vehicles')
export class VehiclesBulkController {
  constructor(private readonly settingsService: SettingsService) {}

  @Post('bulk')
  bulkUpsert(
    @TenantId() tenantId: string,
    @Body() body: { rows: BulkVehicleRowDto[] },
  ) {
    return this.settingsService.bulkUpsertVehicles(tenantId, body.rows ?? []);
  }

  @Post('bulk/upload')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  bulkUploadCsv(
    @TenantId() tenantId: string,
    @UploadedFile() file: { buffer?: Buffer; originalname?: string } | undefined,
  ) {
    if (!file?.buffer) {
      throw new BadRequestException('CSV file field "file" is required.');
    }
    const rows = parseCsvBuffer(file.buffer);
    return this.settingsService.bulkUpsertVehicles(tenantId, rows);
  }
}
