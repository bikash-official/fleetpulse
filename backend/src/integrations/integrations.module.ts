import { BadRequestException, Body, Controller, Delete, Get, Module, NotFoundException, Param, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/integrations')
export class IntegrationsController {
  constructor(private readonly prisma: PrismaService) {}

  // ---- Phase 10.1: Fuel Cards (Ampol, BP, Caltex, Viva) ----
  @Get('fuel-cards')
  listFuelCards(@TenantId() tenantId: string) {
    return this.prisma.fuelCardTransaction.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { transactionAt: 'desc' },
    });
  }

  @Post('fuel-cards/import')
  async importFuelCards(
    @TenantId() tenantId: string,
    @Body()
    body: {
      rows: Array<{
        provider: string;
        cardNumber: string;
        transactionAt?: string;
        liters: number;
        amountAud: number;
        station?: string;
        registrationNumber?: string;
      }>;
    },
  ) {
    let created = 0;
    let matched = 0;
    for (const r of body.rows ?? []) {
      const veh = r.registrationNumber
        ? await this.prisma.vehicle.findFirst({ where: { tenantId, registrationNumber: r.registrationNumber.trim() } })
        : null;
      const rawCard = String(r.cardNumber ?? '').replace(/\s+/g, '');
      const maskedCard = rawCard.length > 4 ? `****-${rawCard.slice(-4)}` : '0000-0000';
      await this.prisma.fuelCardTransaction.create({
        data: {
          tenantId,
          vehicleId: veh?.id ?? null,
          provider: (r.provider || 'AMPOL').toUpperCase(),
          cardNumber: maskedCard,
          transactionAt: r.transactionAt ? new Date(r.transactionAt) : new Date(),
          liters: Number(r.liters ?? 0),
          amountAud: Number(r.amountAud ?? 0),
          station: r.station ?? null,
          matchedStatus: veh ? 'MATCHED' : 'UNMATCHED',
        },
      });
      created++;
      if (veh) matched++;
    }
    return { created, matched, unmatched: created - matched };
  }

  @Post('fuel-cards/:id/reconcile')
  async reconcileFuelCard(@TenantId() tenantId: string, @Param('id') id: string) {
    const tx = await this.prisma.fuelCardTransaction.findFirst({ where: { id, tenantId } });
    if (!tx) throw new NotFoundException('Fuel card transaction not found.');
    return this.prisma.fuelCardTransaction.update({ where: { id }, data: { matchedStatus: 'RECONCILED' } });
  }

  // ---- Phase 10.2: Toll Roads (Linkt, E-Toll, NorthConnex) ----
  @Get('tolls')
  listTolls(@TenantId() tenantId: string) {
    return this.prisma.tollTransaction.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { crossedAt: 'desc' },
    });
  }

  @Post('tolls/import')
  async importTolls(
    @TenantId() tenantId: string,
    @Body()
    body: {
      rows: Array<{
        provider: string;
        tagNumber: string;
        gantry: string;
        amountAud: number;
        crossedAt?: string;
        registrationNumber?: string;
      }>;
    },
  ) {
    let created = 0;
    for (const r of body.rows ?? []) {
      const veh = r.registrationNumber
        ? await this.prisma.vehicle.findFirst({ where: { tenantId, registrationNumber: r.registrationNumber.trim() } })
        : null;
      await this.prisma.tollTransaction.create({
        data: {
          tenantId,
          vehicleId: veh?.id ?? null,
          provider: (r.provider || 'LINKT').toUpperCase(),
          tagNumber: r.tagNumber || 'TAG-NSW',
          gantry: r.gantry || 'M4 WestConnex',
          crossedAt: r.crossedAt ? new Date(r.crossedAt) : new Date(),
          amountAud: Number(r.amountAud ?? 0),
          allocated: Boolean(veh),
        },
      });
      created++;
    }
    return { created };
  }

  // ---- Phase 10.4: Zapier Subscriptions ----
  @Get('zapier/subscriptions')
  listZapier(@TenantId() tenantId: string) {
    return this.prisma.zapierSubscription.findMany({ where: { tenantId }, orderBy: { createdAt: 'desc' } });
  }

  @Post('zapier/subscriptions')
  async subscribeZapier(
    @TenantId() tenantId: string,
    @Body() body: { eventType: string; targetUrl: string },
  ) {
    const allowed = ['NEW_ALERT', 'NEW_TRIP', 'NEW_FUEL_RECORD'];
    if (!allowed.includes(body.eventType) || !body.targetUrl?.startsWith('https://')) {
      throw new BadRequestException('eventType must be NEW_ALERT|NEW_TRIP|NEW_FUEL_RECORD and targetUrl must use https://.');
    }
    let parsedHost = '';
    try {
      parsedHost = new URL(body.targetUrl.trim()).hostname.toLowerCase();
    } catch {
      throw new BadRequestException('Invalid webhook targetUrl.');
    }
    if (
      parsedHost === 'localhost' ||
      parsedHost === '127.0.0.1' ||
      parsedHost === '::1' ||
      parsedHost.startsWith('169.254.') ||
      parsedHost.startsWith('10.') ||
      parsedHost.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(parsedHost) ||
      parsedHost.endsWith('.local') ||
      parsedHost.endsWith('.internal')
    ) {
      throw new BadRequestException('Webhook targetUrl must not target private or loopback networks.');
    }
    return this.prisma.zapierSubscription.create({
      data: { tenantId, eventType: body.eventType, targetUrl: body.targetUrl.trim(), active: true },
    });
  }

  @Delete('zapier/subscriptions/:id')
  async deleteZapier(@TenantId() tenantId: string, @Param('id') id: string) {
    const row = await this.prisma.zapierSubscription.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Subscription not found.');
    return this.prisma.zapierSubscription.delete({ where: { id } });
  }
}

@Module({ controllers: [IntegrationsController] })
export class IntegrationsModule {}
