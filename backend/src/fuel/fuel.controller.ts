import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import type {
  CreateFuelAdjustmentDto,
  CreateFuelRecordDto,
  CreateFuelSensorDto,
  CreateFuelSensorReadingDto,
  FuelRecordListQuery,
  ReviewFuelAdjustmentDto,
  UpdateFuelRecordDto,
  VoidFuelRecordDto,
} from './fuel.dto.js';
import { FuelService } from './fuel.service.js';

const RECEIPTS_ROOT = resolve(import.meta.dirname, '../../downloads/fuel-receipts');
const ALLOWED_RECEIPT_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

@Controller('api/fuel')
export class FuelController {
  constructor(private readonly fuel: FuelService) {
    if (!existsSync(RECEIPTS_ROOT)) {
      mkdirSync(RECEIPTS_ROOT, { recursive: true });
    }
  }

  // Backwards-compatible summary list used by existing widgets
  @Get()
  listLegacy(
    @TenantId() tenantId: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('type') type?: string,
  ) {
    return this.fuel.listLegacy(tenantId, vehicleId, type);
  }

  @Get('dashboard')
  dashboard(
    @TenantId() tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.fuel.getDashboard(tenantId, { from, to, vehicleId });
  }

  @Get('options')
  options(@TenantId() tenantId: string) {
    return this.fuel.getOptions(tenantId);
  }

  @Get('records')
  listRecords(@TenantId() tenantId: string, @Query() query: FuelRecordListQuery) {
    return this.fuel.listRecords(tenantId, query);
  }

  @Get('records/:id')
  getRecord(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.fuel.getRecordDetail(tenantId, id);
  }

  @Post('records')
  createRecord(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelRecordDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.createRecord(tenantId, body, user);
  }

  @Patch('records/:id')
  updateRecord(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: UpdateFuelRecordDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.updateRecord(tenantId, id, body, user);
  }

  @Post('records/:id/void')
  voidRecord(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: VoidFuelRecordDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.voidRecord(tenantId, id, body, user);
  }

  @Get('refuelling')
  listRefuelling(@TenantId() tenantId: string, @Query() query: FuelRecordListQuery) {
    return this.fuel.listRecords(tenantId, { ...query, type: 'REFILL' });
  }

  @Post('refuelling')
  @UseInterceptors(
    FileInterceptor('receipt', {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  createRefuelling(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelRecordDto,
    @UploadedFile() file?: { buffer?: Buffer; originalname?: string; mimetype?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    let receiptUrl: string | null | undefined = body.receiptUrl;
    if (file?.buffer && file.originalname) {
      const ext = extname(file.originalname).toLowerCase();
      if (!ALLOWED_RECEIPT_EXTS.has(ext)) {
        throw new BadRequestException('Receipt must be JPG, PNG, WebP, or PDF.');
      }
      const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `${safeTenant}-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`;
      writeFileSync(join(RECEIPTS_ROOT, filename), file.buffer);
      receiptUrl = `/api/fuel/receipts/${filename}`;
    }
    return this.fuel.createRecord(
      tenantId,
      { ...body, type: 'REFILL', receiptUrl },
      user,
    );
  }

  @Get('receipts/:filename')
  getReceipt(
    @TenantId() tenantId: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, '_');
    if (
      filename.includes('..') ||
      filename.includes('/') ||
      filename.includes('\\') ||
      !filename.startsWith(`${safeTenant}-`)
    ) {
      throw new NotFoundException('Receipt not found.');
    }
    const full = join(RECEIPTS_ROOT, filename);
    if (!existsSync(full)) {
      throw new NotFoundException('Receipt not found.');
    }
    const ext = extname(filename).toLowerCase();
    const mime =
      ext === '.pdf'
        ? 'application/pdf'
        : ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.send(readFileSync(full));
  }

  @Get('consumption')
  consumption(
    @TenantId() tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('driverId') driverId?: string,
  ) {
    return this.fuel.getConsumption(tenantId, { from, to, vehicleId, driverId });
  }

  @Get('sensors')
  listSensors(@TenantId() tenantId: string, @Query('vehicleId') vehicleId?: string) {
    return this.fuel.listSensors(tenantId, vehicleId);
  }

  @Post('sensors')
  createSensor(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelSensorDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.createSensor(tenantId, body, user);
  }

  @Patch('sensors/:id/calibration')
  calibrateSensor(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { calibrationStatus?: string; healthStatus?: string; errorMessage?: string | null },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.updateSensorCalibration(tenantId, id, body, user);
  }

  @Get('sensors/:id/readings')
  sensorReadings(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.fuel.getSensorReadings(tenantId, id);
  }

  @Post('sensors/readings')
  recordSensorReading(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelSensorReadingDto,
  ) {
    return this.fuel.recordSensorReading(tenantId, body);
  }

  @Get('adjustments')
  listAdjustments(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.fuel.listAdjustments(tenantId, status, vehicleId);
  }

  @Post('adjustments')
  createAdjustment(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelAdjustmentDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.createAdjustment(tenantId, body, user);
  }

  @Post('adjustments/:id/review')
  reviewAdjustment(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: ReviewFuelAdjustmentDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.reviewAdjustment(tenantId, id, body, user);
  }

  @Get('trends')
  trends(
    @TenantId() tenantId: string,
    @Query('granularity') granularity?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.fuel.getTrends(tenantId, { granularity, from, to, vehicleId });
  }

  @Get('economy')
  economy(
    @TenantId() tenantId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.fuel.getEconomy(tenantId, { from, to, vehicleId });
  }

  @Get('alerts')
  alerts(@TenantId() tenantId: string) {
    return this.fuel.getFuelAlerts(tenantId);
  }

  @Get('reports/:reportType/export')
  async exportReport(
    @TenantId() tenantId: string,
    @Param('reportType') reportType: string,
    @Query('format') format = 'csv',
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
    @Res() res?: Response,
  ) {
    const file = await this.fuel.exportReport(tenantId, reportType, format, { from, to, vehicleId });
    res!.setHeader('Content-Type', file.mimeType);
    res!.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res!.send(file.buffer);
  }

  @Get('reports/:reportType')
  report(
    @TenantId() tenantId: string,
    @Param('reportType') reportType: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('vehicleId') vehicleId?: string,
  ) {
    return this.fuel.getReport(tenantId, reportType, { from, to, vehicleId });
  }

  // Legacy endpoints preserved for backwards compatibility
  @Get('latest/:vehicleId')
  latest(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fuel.latestForVehicle(tenantId, vehicleId);
  }

  @Get('history/:vehicleId')
  history(@TenantId() tenantId: string, @Param('vehicleId') vehicleId: string) {
    return this.fuel.historyForVehicle(tenantId, vehicleId);
  }

  @Post()
  createLegacy(
    @TenantId() tenantId: string,
    @Body() body: CreateFuelRecordDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.createRecord(tenantId, body, user);
  }

  @Patch(':id')
  patchLegacy(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: UpdateFuelRecordDto,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.fuel.updateRecord(tenantId, id, body, user);
  }
}
