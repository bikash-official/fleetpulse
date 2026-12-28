import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Patch } from '@nestjs/common';
import { ViewMode } from '@prisma/client';
import { Roles } from '../auth/jwt-auth.guard.js';
import { CanonicalRole, normalizeRole } from '../auth/roles.js';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const SIMPLE_DEFAULT_ROLES = new Set(['VIEWER', 'DISPATCHER', 'CUSTOMER', 'DRIVER', 'READ_ONLY']);

export function resolveEffectiveViewMode(input: {
  role?: string | null;
  userOverride?: ViewMode | null;
  tenantDefault?: ViewMode | null;
}): { mode: ViewMode; source: 'USER' | 'TENANT' | 'ROLE' } {
  if (input.userOverride === 'FULL' || input.userOverride === 'CUSTOMER_SIMPLE') {
    return { mode: input.userOverride, source: 'USER' };
  }
  const upperRole = (input.role ?? '').toUpperCase();
  if (input.tenantDefault === 'CUSTOMER_SIMPLE' && !['SUPER_ADMIN', 'OWNER', 'ADMIN'].includes(upperRole)) {
    return { mode: 'CUSTOMER_SIMPLE', source: 'TENANT' };
  }
  if (SIMPLE_DEFAULT_ROLES.has(upperRole)) {
    return { mode: 'CUSTOMER_SIMPLE', source: 'ROLE' };
  }
  return { mode: input.tenantDefault ?? 'FULL', source: 'TENANT' };
}

@Injectable()
export class ViewModeService {
  constructor(private readonly prisma: PrismaService) {}

  async getEffectiveMode(tenantId: string, user?: AuthenticatedUser) {
    const [tenant, dbUser] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { viewMode: true } }),
      user?.userId && !user.userId.startsWith('p1')
        ? this.prisma.user.findFirst({ where: { id: user.userId, tenantId }, select: { viewMode: true, role: true } })
        : Promise.resolve(null),
    ]);
    const role = dbUser?.role ?? user?.role ?? 'OPERATOR';
    const resolved = resolveEffectiveViewMode({
      role,
      userOverride: dbUser?.viewMode ?? null,
      tenantDefault: tenant?.viewMode ?? 'FULL',
    });
    return {
      ...resolved,
      userOverride: dbUser?.viewMode ?? null,
      tenantDefault: tenant?.viewMode ?? 'FULL',
      role,
    };
  }

  async setUserMode(tenantId: string, userId: string, mode: string) {
    const norm = mode?.toUpperCase();
    if (norm !== 'FULL' && norm !== 'CUSTOMER_SIMPLE') {
      throw new BadRequestException('mode must be FULL or CUSTOMER_SIMPLE.');
    }
    const existing = await this.prisma.user.findFirst({ where: { id: userId, tenantId } });
    if (!existing) {
      return { mode: norm as ViewMode, source: 'USER', persisted: false };
    }
    await this.prisma.user.update({
      where: { id: existing.id },
      data: { viewMode: norm as ViewMode },
    });
    return { mode: norm as ViewMode, source: 'USER', persisted: true };
  }

  async setTenantMode(tenantId: string, mode: string) {
    const norm = mode?.toUpperCase();
    if (norm !== 'FULL' && norm !== 'CUSTOMER_SIMPLE') {
      throw new BadRequestException('mode must be FULL or CUSTOMER_SIMPLE.');
    }
    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { viewMode: norm as ViewMode },
      select: { id: true, viewMode: true },
    });
    return { tenantId: updated.id, mode: updated.viewMode };
  }
}

@Controller('api/view-mode')
export class ViewModeController {
  constructor(private readonly service: ViewModeService) {}

  @Get()
  getMode(@TenantId() tenantId: string, @CurrentUser() user?: AuthenticatedUser) {
    return this.service.getEffectiveMode(tenantId, user);
  }

  @Patch()
  setUserMode(
    @TenantId() tenantId: string,
    @Body() body: { mode?: string },
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    const role = normalizeRole(user?.role);
    if (
      body?.mode?.toUpperCase() === 'FULL' &&
      (role === CanonicalRole.MANAGER || role === CanonicalRole.DRIVER)
    ) {
      throw new ForbiddenException('Only customer admins, resellers, or platform owners may switch to FULL workspace mode.');
    }
    return this.service.setUserMode(tenantId, user?.userId ?? '', body?.mode ?? '');
  }

  @Roles('SUPER_ADMIN', 'RESELLER', 'OWNER')
  @Patch('tenant')
  setTenantMode(@TenantId() tenantId: string, @Body() body: { mode?: string }) {
    return this.service.setTenantMode(tenantId, body?.mode ?? '');
  }
}
