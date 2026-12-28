import { BadRequestException, Body, Controller, Get, Module, Post } from '@nestjs/common';
import { Roles } from '../auth/jwt-auth.guard.js';
import { maskCardNumber } from '../common/ssrf-guard.js';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Roles('SUPER_ADMIN', 'RESELLER', 'OWNER', 'MANAGER')
@Controller('api/fuel-cards')
export class FuelCardsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('providers')
  providers() {
    return [
      { code: 'AMPOL', name: 'Ampol Cardlock', mode: 'csv-import' },
      { code: 'BP', name: 'BP Fuel Card', mode: 'csv-import' },
      { code: 'CALTEX', name: 'Caltex StarCard', mode: 'csv-import' },
      { code: 'VIVA', name: 'Viva Energy Shell Card', mode: 'csv-import' },
      { code: 'WEX', name: 'WEX Motorpass', mode: 'api-adapter-stub' },
      { code: 'FUELMAN', name: 'Fuelman Fleet', mode: 'api-adapter-stub' },
    ];
  }

  @Get('mappings')
  async listMappings(@TenantId() tenantId: string) {
    const rows = await this.prisma.fuelCardMapping.findMany({ where: { tenantId }, orderBy: { cardNumber: 'asc' }, take: 200 });
    return rows.map((r) => ({ ...r, cardNumber: maskCardNumber(r.cardNumber) }));
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Post('mappings')
  async upsertMapping(
    @TenantId() tenantId: string,
    @Body() body: { provider: string; cardNumber: string; registrationNumber: string },
  ) {
    if (!body?.cardNumber?.trim() || !body?.registrationNumber?.trim() || !body?.provider?.trim()) {
      throw new BadRequestException('provider, cardNumber, and registrationNumber are required.');
    }
    const maskedCard = maskCardNumber(body.cardNumber);
    const veh = await this.prisma.vehicle.findFirst({ where: { tenantId, registrationNumber: body.registrationNumber.trim(), deletedAt: null } });
    return this.prisma.fuelCardMapping.upsert({
      where: { tenantId_cardNumber: { tenantId, cardNumber: maskedCard } },
      update: { provider: body.provider.trim().toUpperCase(), registrationNumber: body.registrationNumber.trim(), vehicleId: veh?.id ?? null },
      create: { tenantId, provider: body.provider.trim().toUpperCase(), cardNumber: maskedCard, registrationNumber: body.registrationNumber.trim(), vehicleId: veh?.id ?? null },
    });
  }

  @Get('reconciliation')
  async reconciliation(@TenantId() tenantId: string) {
    const [txs, mappings, records] = await Promise.all([
      this.prisma.fuelCardTransaction.findMany({
        where: { tenantId },
        include: { vehicle: { select: { registrationNumber: true } } },
        orderBy: { transactionAt: 'desc' },
      }),
      this.prisma.fuelCardMapping.count({ where: { tenantId } }),
      this.prisma.fuelRecord.aggregate({ where: { tenantId, voidedAt: null }, _sum: { liters: true, costAud: true } }),
    ]);
    const cardTotalAud = Number(txs.reduce((s, t) => s + t.amountAud, 0).toFixed(2));
    const cardTotalL = Number(txs.reduce((s, t) => s + t.liters, 0).toFixed(1));
    const unmatched = txs.filter((t) => t.matchedStatus === 'UNMATCHED').length;
    const anomalies = txs.filter((t) => t.amountAud > 260 || t.liters > 130);
    return {
      cardTotalAud,
      cardTotalL,
      manualLedgerAud: Number((records._sum.costAud ?? 0).toFixed(2)),
      manualLedgerL: Number((records._sum.liters ?? 0).toFixed(1)),
      varianceAud: Number((cardTotalAud - (records._sum.costAud ?? 0)).toFixed(2)),
      mappingsCount: mappings,
      unmatchedCount: unmatched,
      anomaliesCount: anomalies.length,
      transactions: txs.map((t) => ({ ...t, cardNumber: maskCardNumber(t.cardNumber) })),
    };
  }

  @Post('preview-import')
  async previewImport(
    @TenantId() tenantId: string,
    @Body() body: { rows: Array<{ provider: string; cardNumber: string; liters: number; amountAud: number; station?: string }> },
  ) {
    const mappings = await this.prisma.fuelCardMapping.findMany({ where: { tenantId } });
    const mapByCard = new Map(mappings.map((m) => [m.cardNumber, m]));
    return (body.rows ?? []).map((r) => {
      const m = mapByCard.get(r.cardNumber?.trim());
      return { ...r, matchedRegistration: m?.registrationNumber ?? null, willMatch: Boolean(m) };
    });
  }
}

@Module({ controllers: [FuelCardsController] })
export class FuelCardsModule {}
