import { Body, Controller, Get, Module, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { TenantId } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/coaching')
export class CoachingController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('programs')
  listPrograms(@TenantId() tenantId: string) {
    return this.prisma.coachingProgram.findMany({
      where: { tenantId },
      include: { _count: { select: { assignments: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Post('programs')
  createProgram(
    @TenantId() tenantId: string,
    @Body() body: { name: string; description: string; durationDays?: number; triggersJson?: Record<string, unknown> },
  ) {
    return this.prisma.coachingProgram.create({
      data: {
        tenantId,
        name: body.name,
        description: body.description,
        durationDays: Number(body.durationDays ?? 14),
        triggersJson: (body.triggersJson ?? { ragBelow: 75, harshBrakingWeekly: 3 }) as object,
        active: true,
      },
    });
  }

  @Get('assignments')
  listAssignments(@TenantId() tenantId: string) {
    return this.prisma.coachingAssignment.findMany({
      where: { tenantId },
      include: {
        driver: { select: { id: true, name: true, safetyScore: true, ragStatus: true } },
        program: { select: { id: true, name: true, durationDays: true } },
        feedbacks: { orderBy: { createdAt: 'desc' } },
      },
      orderBy: { dueDate: 'asc' },
    });
  }

  @Post('assignments')
  createAssignment(
    @TenantId() tenantId: string,
    @Body() body: { driverId: string; programId: string; dueDays?: number; managerFeedback?: string },
  ) {
    return this.prisma.coachingAssignment.create({
      data: {
        tenantId,
        driverId: body.driverId,
        programId: body.programId,
        dueDate: new Date(Date.now() + Number(body.dueDays ?? 14) * 86_400_000),
        status: 'ASSIGNED',
        managerFeedback: body.managerFeedback ?? null,
      },
    });
  }

  @Patch('assignments/:id')
  async updateAssignment(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { status?: string; driverNotes?: string; managerFeedback?: string },
  ) {
    const row = await this.prisma.coachingAssignment.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Assignment not found.');
    return this.prisma.coachingAssignment.update({
      where: { id },
      data: {
        ...(body.status ? { status: body.status.toUpperCase() } : {}),
        ...(body.driverNotes !== undefined ? { driverNotes: body.driverNotes } : {}),
        ...(body.managerFeedback !== undefined ? { managerFeedback: body.managerFeedback } : {}),
      },
    });
  }

  @Post('assignments/:id/feedback')
  async addFeedback(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() body: { type: 'POSITIVE' | 'CONSTRUCTIVE'; message: string },
  ) {
    const row = await this.prisma.coachingAssignment.findFirst({ where: { id, tenantId } });
    if (!row) throw new NotFoundException('Assignment not found.');
    return this.prisma.coachingFeedback.create({
      data: { assignmentId: id, type: body.type, message: body.message },
    });
  }
}

@Module({ controllers: [CoachingController] })
export class CoachingModule {}
