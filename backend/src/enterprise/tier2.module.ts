import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Legacy Tier 2 companion routes for `/api/video`.
 * Canonical `GET /api/video/events`, `POST /api/video/upload`, and
 * `POST /api/video/webhook` are owned exclusively by `VideoTelematicsModule`.
 */
@Controller('api/video')
export class VideoController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('devices')
  listDevices(@TenantId() tenantId: string) {
    return this.prisma.dashcamDevice.findMany({
      where: { tenantId },
      include: { vehicle: { select: { registrationNumber: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('events/:id/review')
  reviewEvent(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.prisma.videoEvent.updateMany({
      where: { id, tenantId },
      data: { reviewedBy: 'ops@fleetpulse.com.au', reviewedAt: new Date() },
    });
  }
}

@Controller('api/shipments')
export class ShipmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Get('customers')
  listCustomers(@TenantId() tenantId: string) {
    return this.prisma.customer.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
  }

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.shipment.findMany({
      where: { tenantId },
      include: {
        customer: { select: { name: true, email: true } },
        vehicle: { select: { registrationNumber: true, lastLatitude: true, lastLongitude: true } },
        driver: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Get(':id')
  async getOne(@TenantId() tenantId: string, @Param('id') id: string) {
    const s = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      include: {
        customer: true,
        vehicle: { select: { registrationNumber: true, lastLatitude: true, lastLongitude: true, lastSpeedKmh: true } },
        driver: { select: { name: true, phone: true } },
      },
    });
    if (!s) throw new NotFoundException('Shipment not found.');
    return s;
  }

  @Post(':id/pod')
  async completeDeliveryPod(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { podSignatureUrl?: string; podPhotoUrl?: string; podNote?: string },
  ) {
    const shipment = await this.prisma.shipment.findFirst({
      where: { id, tenantId },
      include: { customer: true },
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    const updated = await this.prisma.shipment.update({
      where: { id: shipment.id },
      data: {
        status: 'DELIVERED',
        podSignatureUrl: body.podSignatureUrl ?? 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        podPhotoUrl: body.podPhotoUrl ?? null,
        podNote: body.podNote?.trim() || 'Delivered with electronic Proof of Delivery.',
        deliveredAt: new Date(),
      },
    });
    await this.notifications.sendMultiChannel(tenantId, {
      channels: ['EMAIL', 'SMS'],
      emailTo: shipment.customer.email,
      phoneTo: shipment.customer.phone ?? undefined,
      subject: `Your shipment ${shipment.code} has been delivered`,
      message: `ePOD captured at ${new Date().toISOString()}. Note: ${updated.podNote}`,
      template: 'EPOD_DELIVERED',
    });
    return { shipment: updated, customerNotified: true };
  }
}

@Controller('api/routes')
export class RoutesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  list(@TenantId() tenantId: string) {
    return this.prisma.plannedRoute.findMany({
      where: { tenantId },
      include: {
        vehicle: { select: { registrationNumber: true } },
        driver: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('optimize')
  async optimize(
    @TenantId() tenantId: string,
    @Body()
    body: {
      name?: string;
      stops: Array<{ name: string; lat: number; lon: number }>;
      vehicleId?: string;
      driverId?: string;
    },
  ) {
    if (!Array.isArray(body.stops) || body.stops.length < 2) {
      throw new BadRequestException('At least 2 stops are required.');
    }
    const calcPathKm = (pts: Array<{ lat: number; lon: number }>) => {
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += haversineKm(pts[i - 1], pts[i]) * 1.28; // road factor
      return Number(total.toFixed(1));
    };

    const originalDistanceKm = calcPathKm(body.stops);
    // Greedy nearest-neighbor heuristic starting at stops[0]
    const remaining = body.stops.slice(1);
    const ordered: Array<{ name: string; lat: number; lon: number; etaMin: number }> = [
      { ...body.stops[0], etaMin: 0 },
    ];
    let cumMin = 0;
    while (remaining.length > 0) {
      const curr = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineKm(curr, remaining[i]);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      cumMin += Math.max(8, Math.round((bestDist * 1.28) / 0.72)); // ~43 km/h metro avg
      ordered.push({ ...next, etaMin: cumMin });
    }
    const optimizedDistanceKm = calcPathKm(ordered);
    const fuelSavedPct = originalDistanceKm > 0
      ? Number(Math.max(0, ((originalDistanceKm - optimizedDistanceKm) / originalDistanceKm) * 100).toFixed(1))
      : 0;

    const saved = await this.prisma.plannedRoute.create({
      data: {
        tenantId,
        name: body.name?.trim() || `Optimized Route ${new Date().toISOString().slice(0, 10)}`,
        corridor: 'Sydney Metro',
        vehicleId: body.vehicleId ?? null,
        driverId: body.driverId ?? null,
        stopsJson: body.stops as object,
        optimizedOrderJson: ordered as object,
        originalDistanceKm,
        optimizedDistanceKm,
        fuelSavedPct,
        status: 'DRAFT',
      },
    });
    return { route: saved, orderedStops: ordered, originalDistanceKm, optimizedDistanceKm, fuelSavedPct };
  }

  @Post(':id/dispatch')
  async dispatch(@TenantId() tenantId: string, @Param('id') id: string) {
    const res = await this.prisma.plannedRoute.updateMany({
      where: { id, tenantId },
      data: { status: 'DISPATCHED' },
    });
    if (res.count === 0) throw new NotFoundException('Route not found.');
    return { dispatched: true, id };
  }
}

@Module({ controllers: [VideoController, ShipmentsController, RoutesController] })
export class Tier2Module {}
