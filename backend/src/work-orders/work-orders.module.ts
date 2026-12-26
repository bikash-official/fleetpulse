import { BadRequestException, Body, Controller, Get, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/work-orders')
export class WorkOrdersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('status') status?: string) {
    return this.prisma.workOrder.findMany({
      where: { tenantId, ...(status ? { status: status.toUpperCase() } : {}) },
      include: {
        vehicle: { select: { id: true, registrationNumber: true, name: true } },
        technician: { select: { id: true, name: true } },
        parts: { include: { part: { select: { sku: true, name: true } } } },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      vehicleId: string;
      technicianId?: string;
      title: string;
      description?: string;
      priority?: string;
      laborHours?: number;
      laborRate?: number;
      parts?: Array<{ partId: string; quantity: number }>;
    },
  ) {
    if (!body.vehicleId || !body.title?.trim()) throw new BadRequestException('vehicleId and title are required.');
    const laborHours = Number(body.laborHours ?? 2);
    const laborRate = Number(body.laborRate ?? 115);
    let partsTotal = 0;
    const preparedParts: Array<{ partId: string; quantity: number; unitCost: number; totalCost: number }> = [];

    for (const p of body.parts ?? []) {
      const part = await this.prisma.part.findFirst({ where: { id: p.partId, tenantId } });
      if (!part) continue;
      const qty = Math.max(1, Number(p.quantity));
      const lineTotal = qty * part.unitPriceAud;
      partsTotal += lineTotal;
      preparedParts.push({ partId: part.id, quantity: qty, unitCost: part.unitPriceAud, totalCost: lineTotal });
      await this.prisma.part.update({ where: { id: part.id }, data: { stockQuantity: Math.max(0, part.stockQuantity - qty) } });
    }

    const totalCost = Number((laborHours * laborRate + partsTotal).toFixed(2));
    return this.prisma.workOrder.create({
      data: {
        tenantId,
        code: `WO-${randomBytes(3).toString('hex').toUpperCase()}`,
        vehicleId: body.vehicleId,
        technicianId: body.technicianId || null,
        title: body.title.trim(),
        description: body.description ?? null,
        priority: (body.priority ?? 'MEDIUM').toUpperCase(),
        status: 'OPEN',
        laborHours,
        laborRate,
        totalCost,
        approvalRequired: totalCost >= 1000,
        scheduledAt: new Date(Date.now() + 86_400_000),
        parts: { create: preparedParts },
      },
      include: { vehicle: { select: { registrationNumber: true } }, technician: { select: { name: true } }, parts: true },
    });
  }

  @Patch(':id/status')
  async updateStatus(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    const wo = await this.prisma.workOrder.findFirst({ where: { id, tenantId } });
    if (!wo) throw new NotFoundException('Work order not found.');
    const next = body.status.toUpperCase();
    return this.prisma.workOrder.update({
      where: { id },
      data: {
        status: next,
        ...(next === 'IN_PROGRESS' && !wo.startedAt ? { startedAt: new Date() } : {}),
        ...(next === 'COMPLETED' ? { completedAt: new Date() } : {}),
      },
    });
  }

  @Patch(':id/approve')
  async approve(
    @TenantId() tenantId: string,
    @CurrentUser() user: AuthenticatedUser | null,
    @Param('id') id: string,
  ) {
    const wo = await this.prisma.workOrder.findFirst({ where: { id, tenantId } });
    if (!wo) throw new NotFoundException('Work order not found.');
    return this.prisma.workOrder.update({
      where: { id },
      data: { approvedBy: user?.email ?? 'manager', approvedAt: new Date() },
    });
  }

  @Get('parts')
  async listParts(@TenantId() tenantId: string) {
    const parts = await this.prisma.part.findMany({
      where: { tenantId, deletedAt: null },
      include: { supplier: { select: { name: true, leadTimeDays: true } } },
      orderBy: [{ stockQuantity: 'asc' }, { name: 'asc' }],
    });
    return parts.map((p) => ({ ...p, belowReorder: p.stockQuantity <= p.reorderLevel }));
  }

  @Patch('parts/:id/adjust')
  async adjustStock(@TenantId() tenantId: string, @Param('id') id: string, @Body() body: { delta: number }) {
    const part = await this.prisma.part.findFirst({ where: { id, tenantId } });
    if (!part) throw new NotFoundException('Part not found.');
    return this.prisma.part.update({
      where: { id },
      data: { stockQuantity: Math.max(0, part.stockQuantity + Number(body.delta ?? 0)) },
    });
  }

  @Get('purchase-orders')
  listPurchaseOrders(@TenantId() tenantId: string) {
    return this.prisma.purchaseOrder.findMany({
      where: { tenantId },
      include: { supplier: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('purchase-orders')
  async createPo(
    @TenantId() tenantId: string,
    @Body() body: { supplierId?: string; partId: string; quantity: number },
  ) {
    const part = await this.prisma.part.findFirst({ where: { id: body.partId, tenantId } });
    if (!part) throw new NotFoundException('Part not found.');
    const supplier = body.supplierId
      ? await this.prisma.vendor.findFirst({ where: { id: body.supplierId, tenantId } })
      : await this.prisma.vendor.findFirst({ where: { tenantId } });
    if (!supplier) throw new NotFoundException('Supplier not found.');
    const qty = Math.max(1, Number(body.quantity ?? 10));
    return this.prisma.purchaseOrder.create({
      data: {
        tenantId,
        code: `PO-${randomBytes(3).toString('hex').toUpperCase()}`,
        supplierId: supplier.id,
        partsJson: [{ partId: part.id, sku: part.sku, name: part.name, qty, unitCost: part.unitPriceAud }],
        totalCost: Number((qty * part.unitPriceAud).toFixed(2)),
        status: 'SUBMITTED',
        orderedAt: new Date(),
      },
      include: { supplier: { select: { name: true } } },
    });
  }
}

@Module({ controllers: [WorkOrdersController] })
export class WorkOrdersModule {}
