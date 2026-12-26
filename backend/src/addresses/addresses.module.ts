import { Body, Controller, Delete, Get, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { TenantId } from '../common/tenant.decorator.js';
import { assertNonEmptyString, assertOptionalString } from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/addresses')
export class AddressesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string, @Query('category') category?: string) {
    return this.prisma.addressBookEntry.findMany({
      where: {
        tenantId,
        ...(category ? { category: category.toUpperCase() } : {}),
      },
      orderBy: { name: 'asc' },
    });
  }

  @Post()
  create(
    @TenantId() tenantId: string,
    @Body() body: { name?: string; category?: string; address?: string; latitude?: number; longitude?: number; notes?: string },
  ) {
    const name = assertNonEmptyString(body.name, 'name', 120);
    const address = assertNonEmptyString(body.address, 'address', 300);
    return this.prisma.addressBookEntry.create({
      data: {
        tenantId,
        code: `ADDR-${randomBytes(3).toString('hex').toUpperCase()}`,
        name,
        category: (assertOptionalString(body.category, 'category', 40) ?? 'DEPOT').toUpperCase(),
        address,
        latitude: body.latitude != null ? Number(body.latitude) : null,
        longitude: body.longitude != null ? Number(body.longitude) : null,
        notes: assertOptionalString(body.notes, 'notes', 300) ?? null,
      },
    });
  }

  @Delete(':id')
  async remove(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.addressBookEntry.deleteMany({ where: { id, tenantId } });
    if (res.count === 0) throw new NotFoundException('Address not found.');
    return { deleted: true, id };
  }
}

@Module({ controllers: [AddressesController] })
export class AddressesModule {}
