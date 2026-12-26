import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CrmService } from './crm.service.js';

@Controller('api/crm')
export class CrmController {
  constructor(
    private readonly crmService: CrmService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('stats')
  getStats(@TenantId() tenantId: string) {
    return this.crmService.getStats(tenantId);
  }

  @Get('tickets')
  listTickets(
    @TenantId() tenantId: string,
    @Query('status') status?: string,
    @Query('source') source?: string,
  ) {
    return this.crmService.listTickets(tenantId, status, source);
  }

  @Post('tickets')
  createTicket(
    @TenantId() tenantId: string,
    @Body()
    body: {
      subject: string;
      description?: string;
      category?: string;
      source?: string;
      priority?: string;
      vehicleId?: string;
      assignee?: string;
    },
  ) {
    return this.crmService.createTicket(tenantId, body);
  }

  @Patch('tickets/:id')
  updateTicket(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status?: string; priority?: string; assignee?: string },
  ) {
    return this.crmService.updateTicket(tenantId, id, body);
  }

  @Delete('tickets/:id')
  deleteTicket(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.crmService.deleteTicket(tenantId, id);
  }

  @Get('tickets/:id/comments')
  listComments(@TenantId() tenantId: string, @Param('id') ticketId: string) {
    return this.prisma.ticketComment.findMany({
      where: { tenantId, ticketId },
      orderBy: { createdAt: 'asc' },
    });
  }

  @Post('tickets/:id/comments')
  addComment(
    @TenantId() tenantId: string,
    @Param('id') ticketId: string,
    @Body() body: { body?: string; isInternal?: boolean },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.prisma.ticketComment.create({
      data: {
        tenantId,
        ticketId,
        authorEmail: user?.email ?? 'support@fleetpulse.com.au',
        body: String(body.body ?? '').trim() || '(empty comment)',
        isInternal: Boolean(body.isInternal),
      },
    });
  }
}
