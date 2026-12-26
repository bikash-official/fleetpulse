import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class CrmService {
  constructor(private readonly prisma: PrismaService) {}

  async getStats(tenantId: string) {
    const [statusGroups, sourceGroups] = await Promise.all([
      this.prisma.ticket.groupBy({
        by: ['status'],
        where: { tenantId, deletedAt: null },
        _count: { _all: true },
      }),
      this.prisma.ticket.groupBy({
        by: ['source'],
        where: { tenantId, deletedAt: null },
        _count: { _all: true },
      }),
    ]);

    const statusCounts: Record<string, number> = { OPEN: 0, IN_PROGRESS: 0, CLOSED: 0 };
    for (const g of statusGroups) statusCounts[g.status] = g._count._all;

    const bySource: Record<string, number> = { WEB: 0, EMAIL: 0, MOBILE: 0 };
    for (const g of sourceGroups) bySource[g.source] = g._count._all;

    const total = statusCounts.OPEN + statusCounts.IN_PROGRESS + statusCounts.CLOSED;
    return {
      tenantId,
      open: statusCounts.OPEN,
      inProgress: statusCounts.IN_PROGRESS,
      closed: statusCounts.CLOSED,
      total,
      bySource,
    };
  }

  listTickets(tenantId: string, status?: string, source?: string) {
    return this.prisma.ticket.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(status ? { status: status.toUpperCase() } : {}),
        ...(source ? { source: source.toUpperCase() } : {}),
      },
      include: {
        vehicle: { select: { registrationNumber: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
  }

  createTicket(
    tenantId: string,
    dto: {
      subject: string;
      description?: string;
      category?: string;
      source?: string;
      priority?: string;
      vehicleId?: string;
      assignee?: string;
    },
  ) {
    if (!dto.subject?.trim()) {
      throw new BadRequestException('Ticket subject is required.');
    }
    const code = `TKT-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;
    return this.prisma.ticket.create({
      data: {
        tenantId,
        code,
        subject: dto.subject.trim(),
        description: dto.description?.trim() || null,
        category: dto.category ?? 'HARDWARE',
        source: dto.source ?? 'WEB',
        priority: dto.priority ?? 'MEDIUM',
        status: 'OPEN',
        vehicleId: dto.vehicleId || null,
        assignee: dto.assignee || 'Marcus Reid',
      },
    });
  }

  async updateTicket(
    tenantId: string,
    id: string,
    dto: { status?: string; priority?: string; assignee?: string },
  ) {
    const existing = await this.prisma.ticket.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('Ticket not found.');
    const nextStatus = dto.status?.toUpperCase() ?? existing.status;
    return this.prisma.ticket.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        ...(dto.priority ? { priority: dto.priority.toUpperCase() } : {}),
        ...(dto.assignee !== undefined ? { assignee: dto.assignee } : {}),
        ...(nextStatus === 'CLOSED'
          ? { closedAt: new Date(), resolvedAt: new Date() }
          : {}),
      },
    });
  }

  async deleteTicket(tenantId: string, id: string) {
    await this.prisma.ticket.updateMany({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return { deleted: true, id };
  }
}
