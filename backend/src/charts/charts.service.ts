import { Injectable } from '@nestjs/common';
import { VehicleStatus } from '@prisma/client';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ChartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardService: DashboardService,
  ) {}

  async getFleetStatus(tenantId: string) {
    const m = await this.dashboardService.getFleetMetrics(tenantId);
    return {
      tenantId,
      data: [
        { name: 'Running', value: m.running, color: '#22c55e' },
        { name: 'Idle', value: m.idle, color: '#f59e0b' },
        { name: 'Stopped', value: m.stopped, color: '#ef4444' },
        { name: 'Inactive', value: m.inactive, color: '#64748b' },
        { name: 'No Data', value: m.noData, color: '#94a3b8' },
      ],
    };
  }

  async getAvailability(tenantId: string) {
    const m = await this.dashboardService.getFleetMetrics(tenantId);
    const unavailable = m.totalVehicles - m.availableVehicles;
    return {
      tenantId,
      availabilityPercentage: m.availabilityPercentage,
      availableVehicles: m.availableVehicles,
      totalVehicles: m.totalVehicles,
      data: [
        { name: 'Available', value: m.availableVehicles, color: '#22c55e' },
        { name: 'Unavailable', value: Math.max(0, unavailable), color: '#64748b' },
      ],
    };
  }

  async getDataFrequency(tenantId: string) {
    const latestPositions = await this.prisma.position.findMany({
      where: { tenantId },
      distinct: ['vehicleId'],
      orderBy: { fixTime: 'desc' },
      select: { attributes: true },
    });
    const buckets: Record<string, number> = {
      '10s': 0,
      '30s': 0,
      '60s': 0,
      '120s': 0,
      '300s+': 0,
    };
    for (const pos of latestPositions) {
      const attrs = (pos.attributes ?? {}) as Record<string, unknown>;
      const sec = Number(attrs.reportIntervalSec ?? 60);
      if (sec <= 10) buckets['10s'] += 1;
      else if (sec <= 30) buckets['30s'] += 1;
      else if (sec <= 60) buckets['60s'] += 1;
      else if (sec <= 120) buckets['120s'] += 1;
      else buckets['300s+'] += 1;
    }
    return {
      tenantId,
      data: Object.entries(buckets).map(([interval, devices]) => ({ interval, devices })),
    };
  }

  async getBrandModel(tenantId: string) {
    const groups = await this.prisma.vehicle.groupBy({
      by: ['make'],
      where: { tenantId, deletedAt: null },
      _count: { _all: true },
    });
    return {
      tenantId,
      data: groups
        .map((g) => ({ brand: g.make ?? 'Unknown', count: g._count._all }))
        .sort((a, b) => b.count - a.count),
    };
  }

  async getObjectGroup(tenantId: string) {
    const groups = await this.prisma.vehicle.groupBy({
      by: ['vehicleGroup'],
      where: { tenantId, deletedAt: null },
      _count: { _all: true },
    });
    return {
      tenantId,
      data: groups
        .map((g) => ({ group: g.vehicleGroup ?? 'General Fleet', count: g._count._all }))
        .sort((a, b) => b.count - a.count),
    };
  }

  async getApplicationUsage(tenantId: string) {
    const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const vehicles = await this.prisma.vehicle.findMany({
      where: { tenantId, deletedAt: null },
      select: { companyName: true, lastPositionAt: true },
    });
    const map = new Map<string, { company: string; loggedIn: number; notLoggedIn: number }>();
    for (const v of vehicles) {
      const name = v.companyName.replace(/ Pty Ltd| Australia/g, '');
      const rec = map.get(name) ?? { company: name, loggedIn: 0, notLoggedIn: 0 };
      if (v.lastPositionAt && v.lastPositionAt >= cutoff24h) rec.loggedIn += 1;
      else rec.notLoggedIn += 1;
      map.set(name, rec);
    }
    return { tenantId, data: Array.from(map.values()) };
  }

  async getTicketsStatus(tenantId: string) {
    const groups = await this.prisma.ticket.groupBy({
      by: ['status'],
      where: { tenantId, deletedAt: null },
      _count: { _all: true },
    });
    const map: Record<string, number> = { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 };
    for (const g of groups) map[g.status] = g._count._all;
    return {
      tenantId,
      open: map.OPEN,
      closed: map.CLOSED,
      total: map.OPEN + map.IN_PROGRESS + map.CLOSED,
      data: [
        { status: 'Open', count: map.OPEN, color: '#ef4444' },
        { status: 'In Progress', count: map.IN_PROGRESS, color: '#f59e0b' },
        { status: 'Closed', count: map.CLOSED, color: '#22c55e' },
      ],
    };
  }

  async getInactiveBuckets(tenantId: string) {
    const m = await this.dashboardService.getFleetMetrics(tenantId);
    return {
      tenantId,
      data: [
        { bucket: '> 7 days', count: m.inactiveBreakdown.over7Days, color: '#f59e0b' },
        { bucket: '> 30 days', count: m.inactiveBreakdown.over30Days, color: '#f97316' },
        { bucket: '> 90 days', count: m.inactiveBreakdown.over90Days, color: '#dc2626' },
      ],
    };
  }

  async getFaultyErrorCodes(tenantId: string) {
    const logs = await this.prisma.deviceErrorLog.groupBy({
      by: ['errorCode'],
      where: { tenantId },
      _count: { _all: true },
    });
    const lookup = new Map<number, number>();
    for (const g of logs) lookup.set(g.errorCode, g._count._all);
    const codeLabels: Record<number, string> = {
      1: 'GNSS Open',
      4: 'SIM Signal',
      7: 'Backup Batt',
      10: 'CAN Timeout',
    };
    const buckets = [1, 4, 7, 10].map((code) => ({
      errorCode: code,
      label: `${code} (${codeLabels[code]})`,
      count: lookup.get(code) ?? 0,
    }));
    return { tenantId, data: buckets };
  }

  async getDevicesVsProject(tenantId: string) {
    const vehicles = await this.prisma.vehicle.groupBy({
      by: ['companyName'],
      where: { tenantId, deletedAt: null },
      _count: { _all: true },
    });
    const activeByModel = await this.prisma.gpsDevice.groupBy({
      by: ['model'],
      where: { tenantId },
      _count: { _all: true },
    });
    return {
      tenantId,
      byProject: vehicles.map((g) => ({
        project: g.companyName.replace(/ Pty Ltd| Australia/g, ''),
        devices: g._count._all,
      })),
      byModel: activeByModel.map((g) => ({
        model: g.model ?? 'FP-PRO-4G',
        devices: g._count._all,
      })),
    };
  }

  async getEmailLog(tenantId: string) {
    const groups = await this.prisma.emailLog.groupBy({
      by: ['status'],
      where: { tenantId },
      _count: { _all: true },
    });
    const map: Record<string, number> = { SENT: 0, FAILED: 0 };
    for (const g of groups) map[g.status] = g._count._all;
    return {
      tenantId,
      data: [
        { status: 'Sent', count: map.SENT, color: '#22c55e' },
        { status: 'Failed', count: map.FAILED, color: '#ef4444' },
      ],
    };
  }

  async getWebVsMobile(tenantId: string) {
    const groups = await this.prisma.userAccessLog.groupBy({
      by: ['device'],
      where: { tenantId },
      _count: { _all: true },
    });
    const map: Record<string, number> = { WEB: 0, MOBILE: 0 };
    for (const g of groups) map[g.device] = g._count._all;
    return {
      tenantId,
      data: [
        { channel: 'Web Portal', count: map.WEB, color: '#1D4ED8' },
        { channel: 'Mobile App', count: map.MOBILE, color: '#0ea5e9' },
      ],
    };
  }

  async getSpeedTime(tenantId: string, vehicleId: string) {
    let targetId = vehicleId;
    if (targetId === 'default' || !targetId) {
      const first = await this.prisma.vehicle.findFirst({
        where: { tenantId, status: VehicleStatus.RUNNING },
        orderBy: { registrationNumber: 'asc' },
        select: { id: true },
      });
      targetId = first?.id ?? '';
    }
    const pts = targetId
      ? await this.prisma.position.findMany({
          where: { tenantId, vehicleId: targetId },
          orderBy: { fixTime: 'asc' },
          take: 24,
          select: { fixTime: true, speedKmh: true },
        })
      : [];
    return {
      tenantId,
      vehicleId: targetId,
      data: pts.map((p) => ({
        time: p.fixTime.toISOString().slice(11, 16),
        speedKmh: Math.round(p.speedKmh),
      })),
    };
  }

  async getBatteryDist(tenantId: string) {
    const positions = await this.prisma.position.findMany({
      where: { tenantId },
      distinct: ['vehicleId'],
      orderBy: { fixTime: 'desc' },
      select: { attributes: true },
    });
    const buckets: Record<string, number> = {
      '0–25%': 0,
      '26–50%': 0,
      '51–75%': 0,
      '76–100%': 0,
    };
    for (const pos of positions) {
      const attrs = (pos.attributes ?? {}) as Record<string, unknown>;
      const batt = Number(attrs.batteryLevel ?? 85);
      if (batt <= 25) buckets['0–25%'] += 1;
      else if (batt <= 50) buckets['26–50%'] += 1;
      else if (batt <= 75) buckets['51–75%'] += 1;
      else buckets['76–100%'] += 1;
    }
    return {
      tenantId,
      data: Object.entries(buckets).map(([range, count]) => ({ range, count })),
    };
  }

  async getVoltageDist(tenantId: string) {
    const positions = await this.prisma.position.findMany({
      where: { tenantId },
      distinct: ['vehicleId'],
      orderBy: { fixTime: 'desc' },
      select: { attributes: true },
    });
    const buckets: Record<string, number> = {
      '< 11.8V': 0,
      '11.8–12.5V': 0,
      '12.6–13.5V': 0,
      '> 13.5V': 0,
    };
    for (const pos of positions) {
      const attrs = (pos.attributes ?? {}) as Record<string, unknown>;
      const volt = Number(attrs.voltage ?? 12.6);
      if (volt <= 0) continue;
      if (volt < 11.8) buckets['< 11.8V'] += 1;
      else if (volt <= 12.5) buckets['11.8–12.5V'] += 1;
      else if (volt <= 13.5) buckets['12.6–13.5V'] += 1;
      else buckets['> 13.5V'] += 1;
    }
    return {
      tenantId,
      data: Object.entries(buckets).map(([range, count]) => ({ range, count })),
    };
  }

  async getWorkHours(tenantId: string) {
    const vehicles = await this.prisma.vehicle.findMany({
      where: { tenantId, deletedAt: null },
      select: { companyName: true, status: true },
    });
    const map = new Map<string, number>();
    for (const v of vehicles) {
      const hub = v.companyName.replace(/ Pty Ltd| Australia/g, '');
      const hrs =
        v.status === VehicleStatus.RUNNING
          ? 8.5
          : v.status === VehicleStatus.IDLE
            ? 3.2
            : v.status === VehicleStatus.STOPPED
              ? 1.4
              : 0;
      map.set(hub, Number(((map.get(hub) ?? 0) + hrs).toFixed(1)));
    }
    return {
      tenantId,
      data: Array.from(map.entries()).map(([hub, hours]) => ({ hub, hours })),
    };
  }
}
