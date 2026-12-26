import {
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import {
  assertNonEmptyString,
  assertOptionalString,
  assertPositiveNumber,
  parsePagination,
} from '../common/validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller('api/expenses')
export class ExpensesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(
    @TenantId() tenantId: string,
    @Query('categoryId') categoryId?: string,
    @Query('vehicleId') vehicleId?: string,
    @Query('approved') approved?: string,
    @Query('page') pageRaw?: string,
    @Query('pageSize') pageSizeRaw?: string,
  ) {
    const { page, pageSize, skip } = parsePagination(pageRaw, pageSizeRaw, 25, 200);
    const where = {
      tenantId,
      deletedAt: null,
      ...(categoryId ? { categoryId } : {}),
      ...(vehicleId ? { vehicleId } : {}),
      ...(approved === 'true' ? { approved: true } : approved === 'false' ? { approved: false } : {}),
    };
    const [total, expenses, agg] = await Promise.all([
      this.prisma.expense.count({ where }),
      this.prisma.expense.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, code: true } },
          vehicle: { select: { id: true, registrationNumber: true, branchName: true } },
        },
        orderBy: { incurredAt: 'desc' },
        skip,
        take: pageSize,
      }),
      this.prisma.expense.aggregate({ where, _sum: { amountAud: true, budgetAud: true }, _count: { _all: true } }),
    ]);
    return {
      tenantId,
      page,
      pageSize,
      total,
      summary: {
        count: agg._count._all,
        totalAud: Number((agg._sum.amountAud ?? 0).toFixed(2)),
        budgetAud: Number((agg._sum.budgetAud ?? 0).toFixed(2)),
      },
      expenses,
    };
  }

  @Get('analytics')
  async analytics(@TenantId() tenantId: string) {
    const expenses = await this.prisma.expense.findMany({
      where: { tenantId, deletedAt: null },
      include: {
        category: { select: { name: true } },
        vehicle: { select: { registrationNumber: true, branchName: true } },
      },
    });
    const byCategory = new Map<string, number>();
    const byBranch = new Map<string, number>();
    const byMonth = new Map<string, number>();

    for (const e of expenses) {
      const cat = e.category.name;
      const br = e.vehicle?.branchName ?? 'Unassigned';
      const mo = e.incurredAt.toISOString().slice(0, 7);
      byCategory.set(cat, Number(((byCategory.get(cat) ?? 0) + e.amountAud).toFixed(2)));
      byBranch.set(br, Number(((byBranch.get(br) ?? 0) + e.amountAud).toFixed(2)));
      byMonth.set(mo, Number(((byMonth.get(mo) ?? 0) + e.amountAud).toFixed(2)));
    }
    return {
      byCategory: [...byCategory.entries()].map(([name, amountAud]) => ({ name, amountAud })),
      byBranch: [...byBranch.entries()].map(([name, amountAud]) => ({ name, amountAud })),
      byMonth: [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([month, amountAud]) => ({ month, amountAud })),
    };
  }

  @Post()
  async create(
    @TenantId() tenantId: string,
    @Body() body: { categoryId?: string; vehicleId?: string; amountAud?: number; description?: string; notes?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const categoryId = assertNonEmptyString(body.categoryId, 'categoryId', 128);
    const cat = await this.prisma.expenseCategory.findFirst({ where: { id: categoryId, tenantId } });
    if (!cat) throw new NotFoundException('Expense category not found.');
    const amountAud = assertPositiveNumber(body.amountAud, 'amountAud', 1_000_000);

    const exp = await this.prisma.expense.create({
      data: {
        tenantId,
        code: `EXP-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`,
        categoryId: cat.id,
        vehicleId: body.vehicleId || null,
        amountAud,
        approved: false,
        description: assertOptionalString(body.description, 'description', 300) ?? null,
        notes: assertOptionalString(body.notes, 'notes', 500) ?? null,
      },
    });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-operator@fleetpulse.local', action: 'EXPENSE_CREATED', entity: 'Expense', entityId: exp.id, meta: { amountAud } },
    });
    return exp;
  }

  @Post(':id/approve')
  async approve(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const exp = await this.prisma.expense.findFirst({ where: { id, tenantId, deletedAt: null } });
    if (!exp) throw new NotFoundException('Expense not found.');
    const updated = await this.prisma.expense.update({
      where: { id: exp.id },
      data: { approved: true, approvedBy: user?.email ?? 'dev-manager@fleetpulse.local', approvedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: { tenantId, userEmail: user?.email ?? 'dev-manager@fleetpulse.local', action: 'EXPENSE_APPROVED', entity: 'Expense', entityId: exp.id },
    });
    return updated;
  }
}

@Module({ controllers: [ExpensesController] })
export class ExpensesModule {}
