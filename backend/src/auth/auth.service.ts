import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  formatAbn,
  isValidAbn,
  validatePasswordStrength,
} from '../common/au-compliance.js';
import { StripeAuProvider } from '../common/payment-adapters.js';
import type { AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { getJwtSecret } from './jwt-auth.middleware.js';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  private signTokens(user: {
    id: string;
    tenantId: string;
    email: string;
    role: string;
    name: string;
  }) {
    const payload = {
      sub: user.id,
      tenantId: user.tenantId,
      email: user.email,
      role: user.role,
      name: user.name,
    };
    const secret = getJwtSecret();
    const accessToken = jwt.sign(payload, secret, { expiresIn: '12h' });
    const refreshToken = jwt.sign({ ...payload, tokenType: 'refresh' }, secret, {
      expiresIn: '7d',
    });
    return { accessToken, refreshToken };
  }

  async register(
    dto: {
      companyName: string;
      abn?: string;
      gstRegistered?: boolean;
      name: string;
      email: string;
      password: string;
    },
    ip?: string,
    userAgent?: string,
  ) {
    if (!dto.companyName?.trim() || !dto.name?.trim() || !dto.email?.trim()) {
      throw new BadRequestException('Company name, full name, and email are required.');
    }
    const pwdError = validatePasswordStrength(dto.password);
    if (pwdError) {
      throw new BadRequestException(pwdError);
    }
    let formattedAbn: string | null = null;
    if (dto.abn?.trim()) {
      if (!isValidAbn(dto.abn)) {
        throw new BadRequestException('Invalid Australian Business Number (ABN) checksum.');
      }
      formattedAbn = formatAbn(dto.abn);
    }

    const email = dto.email.trim().toLowerCase();
    const slug = dto.companyName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const tenantId = `tenant_${slug}_${Date.now().toString(36)}`;

    const existingEmail = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });
    if (existingEmail) {
      throw new ConflictException('An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const stripe = new StripeAuProvider();
    const stripeCustomerId = await stripe.createCustomer(tenantId, dto.companyName.trim(), email);
    const trialEndsAt = new Date(Date.now() + 14 * 86400000);

    const tenant = await this.prisma.tenant.create({
      data: {
        id: tenantId,
        name: dto.companyName.trim(),
        slug: `${slug}-${Date.now().toString(36)}`,
        abn: formattedAbn,
        region: 'ap-southeast-2',
        gstRate: 0.1,
        gstRegistered: dto.gstRegistered ?? true,
        billingStatus: 'TRIAL',
        trialEndsAt,
        stripeCustomerId,
        planCode: 'PLAN-GROWTH',
      },
    });

    const user = await this.prisma.user.create({
      data: {
        tenantId: tenant.id,
        email,
        name: dto.name.trim(),
        role: 'ADMIN',
        passwordHash,
      },
    });

    await Promise.all([
      this.prisma.userAccessLog.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          userEmail: user.email,
          ip: ip ?? null,
          device: /mobile|android|iphone/i.test(userAgent ?? '') ? 'MOBILE' : 'WEB',
          userAgent: userAgent?.slice(0, 200) ?? null,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          tenantId: tenant.id,
          userId: user.id,
          userEmail: user.email,
          action: 'TENANT_REGISTERED',
          entity: 'Tenant',
          entityId: tenant.id,
          ip: ip ?? null,
          meta: { region: 'ap-southeast-2', abn: formattedAbn },
        },
      }),
    ]);

    const tokens = this.signTokens(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        name: user.name,
        role: user.role,
        tenantName: tenant.name,
        abn: tenant.abn,
        region: tenant.region,
      },
    };
  }

  async login(
    dto: { email: string; password: string; tenantId?: string },
    ip?: string,
    userAgent?: string,
  ) {
    if (!dto.email?.trim() || !dto.password) {
      throw new BadRequestException('Email and password are required.');
    }
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: {
        email,
        deletedAt: null,
        ...(dto.tenantId ? { tenantId: dto.tenantId } : {}),
      },
      include: { tenant: true },
    });

    if (!user || !user.passwordHash.startsWith('$2')) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    if (!user.tenant.isActive || user.tenant.billingStatus === 'SUSPENDED') {
      throw new ForbiddenException({
        error: 'ACCOUNT_SUSPENDED',
        message: 'Account Suspended — Contact Support',
      });
    }

    const device = /mobile|android|iphone/i.test(userAgent ?? '') ? 'MOBILE' : 'WEB';
    await this.prisma.userAccessLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        userEmail: user.email,
        ip: ip ?? null,
        device,
        userAgent: userAgent?.slice(0, 200) ?? null,
      },
    });

    const tokens = this.signTokens(user);
    return {
      ...tokens,
      user: {
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        name: user.name,
        role: user.role,
        tenantName: user.tenant.name,
        abn: user.tenant.abn,
        region: user.tenant.region,
      },
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new BadRequestException('Refresh token is required.');
    }
    try {
      const decoded = jwt.verify(refreshToken, getJwtSecret()) as {
        sub: string;
        tenantId: string;
        tokenType?: string;
      };
      if (decoded.tokenType !== 'refresh') {
        throw new UnauthorizedException('Invalid refresh token.');
      }
      const user = await this.prisma.user.findFirst({
        where: { id: decoded.sub, tenantId: decoded.tenantId, deletedAt: null },
        include: { tenant: true },
      });
      if (!user) throw new UnauthorizedException('Account no longer active.');
      if (!user.tenant.isActive || user.tenant.billingStatus === 'SUSPENDED') {
        throw new ForbiddenException({
          error: 'ACCOUNT_SUSPENDED',
          message: 'Account Suspended — Contact Support',
        });
      }
      return this.signTokens(user);
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      throw new UnauthorizedException('Refresh token expired or invalid.');
    }
  }

  async changePassword(
    userId: string,
    tenantId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const pwdError = validatePasswordStrength(newPassword);
    if (pwdError) throw new BadRequestException(pwdError);

    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId, deletedAt: null },
    });
    if (!user) throw new NotFoundException('User not found.');

    if (user.passwordHash.startsWith('$2')) {
      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) {
        throw new UnauthorizedException('Current password is incorrect.');
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, mustChangePassword: false },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_CHANGED',
        entity: 'User',
        entityId: user.id,
      },
    });
    return { updated: true };
  }

  async me(authUser: AuthenticatedUser | undefined, fallbackTenantId: string) {
    if (authUser) {
      const user = await this.prisma.user.findFirst({
        where: { id: authUser.userId, tenantId: authUser.tenantId, deletedAt: null },
        include: { tenant: true },
      });
      if (!user) throw new UnauthorizedException('User session invalid.');
      return {
        authenticated: true,
        user: {
          id: user.id,
          tenantId: user.tenantId,
          email: user.email,
          name: user.name,
          role: user.role,
          tenantName: user.tenant.name,
          abn: user.tenant.abn,
          region: user.tenant.region,
          themeJson: user.tenant.themeJson,
          logoUrl: user.tenant.logoUrl,
        },
      };
    }

    const tenant = await this.prisma.tenant.findUnique({
      where: { id: fallbackTenantId },
      select: { id: true, name: true, abn: true, region: true, themeJson: true, logoUrl: true },
    });
    return {
      authenticated: false,
      tenant,
      user: null,
    };
  }
}
