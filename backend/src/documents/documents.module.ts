import { BadRequestException, Body, Controller, Delete, Get, Module, Param, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/documents')
export class DocumentsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('ownerType') ownerType?: string,
    @Query('expiringDays') expiringDays?: string,
  ) {
    const days = expiringDays ? Number(expiringDays) : null;
    const docs = await this.prisma.document.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(ownerType ? { ownerType: ownerType.toUpperCase() } : {}),
        ...(days && Number.isFinite(days)
          ? { expiryDate: { lte: new Date(Date.now() + days * 86400000) } }
          : {}),
      },
      orderBy: { expiryDate: 'asc' },
    });
    const expiringWithin30d = docs.filter(
      (d) => d.expiryDate.getTime() <= Date.now() + 30 * 86400000,
    ).length;
    return { tenantId, count: docs.length, expiringWithin30d, documents: docs };
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body()
    body: {
      ownerType: string;
      ownerId: string;
      name: string;
      docType?: string;
      number: string;
      expiryDate: string;
    },
  ) {
    if (!body.name?.trim() || !body.number?.trim() || !body.expiryDate) {
      throw new BadRequestException('name, number, and expiryDate are required.');
    }
    const expiry = new Date(body.expiryDate);
    const expiringSoon = expiry.getTime() <= Date.now() + 30 * 86400000;
    return this.prisma.document.create({
      data: {
        tenantId,
        code: `DOC-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        ownerType: (body.ownerType || 'VEHICLE').toUpperCase(),
        ownerId: body.ownerId || 'unassigned',
        name: body.name.trim(),
        docType: (body.docType || 'REGISTRATION').toUpperCase(),
        number: body.number.trim(),
        expiryDate: expiry,
        status: expiringSoon ? 'EXPIRING_SOON' : 'VALID',
      },
    });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    await this.prisma.document.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, id };
  }
}

@Module({ controllers: [DocumentsController] })
export class DocumentsModule {}
