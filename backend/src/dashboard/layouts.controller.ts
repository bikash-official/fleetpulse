import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  CurrentUser,
  TenantId,
  type AuthenticatedUser,
} from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const ALL_15_WIDGETS = [
  'OBJECT_AVAILABILITY',
  'FLEET_STATUS',
  'IMMOBILIZE_STATUS',
  'DATA_FREQUENCY',
  'OBJECT_BRAND_MODEL',
  'IMMOBILIZE_CONFIG',
  'INACTIVE_DEVICES',
  'OBJECT_GROUP',
  'APPLICATION_USAGE',
  'TICKETS_BY_STATUS',
  'ALERTS',
  'FAULTY_DEVICES',
  'MODEL_WISE_DEVICE',
  'TODAY_ACTIVITY',
  'TODAY_DISTANCE',
] as const;

@Controller('api/dashboard/layouts')
export class DashboardLayoutsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
  ) {
    let layouts = await this.prisma.dashboardLayout.findMany({
      where: {
        tenantId,
        OR: user?.userId
          ? [{ userId: null }, { userId: user.userId }]
          : [{ userId: null }],
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });

    if (layouts.length === 0) {
      await this.prisma.dashboardLayout.createMany({
        data: [
          {
            tenantId,
            userId: null,
            name: 'Overview',
            isDefault: true,
            orderJson: [...ALL_15_WIDGETS],
            visible: [...ALL_15_WIDGETS],
          },
          {
            tenantId,
            userId: null,
            name: 'Pankaj',
            isDefault: false,
            orderJson: ['OBJECT_AVAILABILITY', 'FLEET_STATUS', 'ALERTS'],
            visible: ['OBJECT_AVAILABILITY', 'FLEET_STATUS', 'ALERTS'],
          },
        ],
      });
      layouts = await this.prisma.dashboardLayout.findMany({
        where: { tenantId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
    }

    return layouts;
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | undefined,
    @Body()
    body: {
      name: string;
      visible?: string[];
      orderJson?: string[];
      tenantWide?: boolean;
    },
  ) {
    if (!body.name?.trim()) {
      throw new BadRequestException('Layout name is required.');
    }
    const visible = Array.isArray(body.visible) && body.visible.length > 0
      ? body.visible
      : ['OBJECT_AVAILABILITY', 'FLEET_STATUS', 'ALERTS'];
    return this.prisma.dashboardLayout.create({
      data: {
        tenantId,
        userId: body.tenantWide ? null : (user?.userId ?? null),
        name: body.name.trim(),
        isDefault: false,
        orderJson: body.orderJson ?? visible,
        visible,
      },
    });
  }

  @Patch(':id')
  async update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { name?: string; orderJson?: string[]; visible?: string[] },
  ) {
    const existing = await this.prisma.dashboardLayout.findFirst({
      where: { id, tenantId },
    });
    if (!existing) throw new NotFoundException('Dashboard layout not found.');
    return this.prisma.dashboardLayout.update({
      where: { id: existing.id },
      data: {
        ...(body.name?.trim() ? { name: body.name.trim() } : {}),
        ...(body.orderJson !== undefined ? { orderJson: body.orderJson } : {}),
        ...(body.visible !== undefined ? { visible: body.visible } : {}),
      },
    });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.dashboardLayout.deleteMany({
      where: { id, tenantId, isDefault: false },
    });
    if (res.count === 0) {
      throw new BadRequestException('Cannot delete default or missing layout.');
    }
    return { deleted: true, id };
  }
}
