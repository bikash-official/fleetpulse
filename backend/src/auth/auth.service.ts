import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly prisma: PrismaService) {}

  getFrontendBaseUrl(): string {
    return (
      process.env.FRONTEND_URL ||
      process.env.FRONTEND_ORIGIN ||
      'http://localhost:3000'
    )
      .split(',')[0]
      .trim()
      .replace(/\/+$/, '');
  }

  getAuthRedirectBase(): string {
    return (process.env.AUTH_REDIRECT_BASE || 'http://localhost:3011')
      .trim()
      .replace(/\/+$/, '');
  }

  private signOAuthState(): string {
    const payload = Buffer.from(
      JSON.stringify({ nonce: randomBytes(16).toString('hex'), ts: Date.now() }),
      'utf8',
    ).toString('base64url');
    const sig = createHmac('sha256', getJwtSecret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  private verifyOAuthState(state?: string, cookieState?: string): void {
    if (!state || typeof state !== 'string') {
      throw new UnauthorizedException('Missing OAuth state parameter.');
    }
    const parts = state.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedException('Malformed OAuth state parameter.');
    }
    const [payload, sig] = parts;
    const expected = createHmac('sha256', getJwtSecret()).update(payload).digest();
    const actual = Buffer.from(sig, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new UnauthorizedException('Invalid OAuth state signature.');
    }
    if (cookieState) {
      const a = Buffer.from(state, 'utf8');
      const b = Buffer.from(cookieState, 'utf8');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw new UnauthorizedException('OAuth state cookie mismatch.');
      }
    }
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      ts?: number;
    };
    const ageMs = Date.now() - Number(parsed.ts ?? 0);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > 10 * 60_000) {
      throw new UnauthorizedException('OAuth state expired. Please retry sign-in.');
    }
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split('@');
    if (!local || !domain) return '***';
    return `${local.slice(0, 1)}***@${domain}`;
  }

  private hashResetToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  buildGoogleAuthUrl(): { configured: boolean; url: string | null; state: string | null } {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return { configured: false, url: null, state: null };
    }
    const state = this.signOAuthState();
    const redirectUri = `${this.getAuthRedirectBase()}/api/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account',
    });
    return {
      configured: true,
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      state,
    };
  }

  async handleGoogleCallback(
    code: string | undefined,
    state: string | undefined,
    cookieState?: string,
    ip?: string,
    userAgent?: string,
  ) {
    this.verifyOAuthState(state, cookieState);
    if (!code || !code.trim()) {
      throw new BadRequestException('Missing Google authorization code.');
    }
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new ServiceUnavailableException('Google OAuth is not configured.');
    }

    const redirectUri = `${this.getAuthRedirectBase()}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: code.trim(),
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });

    if (!tokenRes.ok) {
      this.logger.warn(`Google token exchange failed with HTTP ${tokenRes.status}`);
      throw new UnauthorizedException('Google authorization failed. Please try again.');
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      throw new UnauthorizedException('Google did not return an access token.');
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userInfoRes.ok) {
      this.logger.warn(`Google userinfo fetch failed with HTTP ${userInfoRes.status}`);
      throw new UnauthorizedException('Unable to verify Google profile.');
    }
    const profile = (await userInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
    };
    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      throw new ForbiddenException('Google account email must be verified.');
    }

    const email = profile.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
      include: { tenant: true },
    });
    if (!user) {
      throw new ForbiddenException(
        'No account for this email. Ask your admin to create one.',
      );
    }
    if (!user.tenant.isActive || user.tenant.billingStatus === 'SUSPENDED') {
      throw new ForbiddenException({
        error: 'ACCOUNT_SUSPENDED',
        message: 'Account Suspended — Contact Support',
      });
    }
    if (user.googleId && user.googleId !== profile.sub) {
      throw new ForbiddenException(
        'This email is already linked to a different Google account.',
      );
    }

    // Idempotent link — NEVER modifies role or tenantId
    if (!user.googleId) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { googleId: profile.sub },
      });
    }

    const device = /mobile|android|iphone/i.test(userAgent ?? '') ? 'MOBILE' : 'WEB';
    await Promise.all([
      this.prisma.userAccessLog.create({
        data: {
          tenantId: user.tenantId,
          userId: user.id,
          userEmail: user.email,
          ip: ip ?? null,
          device,
          userAgent: userAgent?.slice(0, 200) ?? null,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          tenantId: user.tenantId,
          userId: user.id,
          userEmail: user.email,
          action: 'GOOGLE_OAUTH_LOGIN',
          entity: 'User',
          entityId: user.id,
          ip: ip ?? null,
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
        tenantName: user.tenant.name,
        abn: user.tenant.abn,
        region: user.tenant.region,
      },
    };
  }

  async forgotPassword(emailRaw?: string) {
    const email = (emailRaw ?? '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const isProd = process.env.NODE_ENV === 'production';

    if (!resendKey && isProd) {
      this.logger.error('Email service not configured: RESEND_API_KEY is missing.');
      throw new ServiceUnavailableException('Email service not configured');
    }

    const genericResponse = {
      ok: true,
      message: 'If an account exists for that email, a reset link has been sent.',
    };

    const user = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
      select: { id: true, tenantId: true, email: true, name: true },
    });

    if (!resendKey) {
      this.logger.warn('Email service not configured: RESEND_API_KEY is missing.');
      if (user) {
        const rawToken = randomBytes(32).toString('hex');
        const tokenHash = this.hashResetToken(rawToken);
        const expiresAt = new Date(Date.now() + 15 * 60_000);
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: expiresAt,
          },
        });
        this.logger.warn(
          `[DEV] Password reset token for ${this.maskEmail(user.email)}: ${rawToken} (expires ${expiresAt.toISOString()})`,
        );
      }
      return {
        ...genericResponse,
        emailService: 'NOT_CONFIGURED',
        note: 'Email service not configured',
      };
    }

    if (!user) {
      return genericResponse;
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
      },
    });

    const resetLink = `${this.getFrontendBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const fromEmail =
      process.env.RESEND_FROM_EMAIL?.trim() || 'FleetPulse <noreply@fleetpulse.com.au>';

    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [user.email],
          subject: 'Reset your FleetPulse password',
          text: `Reset your FleetPulse password using this single-use link (expires in 15 minutes): ${resetLink}`,
          html: `<p>Hi ${user.name.replace(/[<>&"]/g, '')},</p><p>Use the link below to reset your FleetPulse password. This link can be used once and expires in 15 minutes.</p><p><a href="${resetLink}">Reset Password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
        }),
      });
      if (!res.ok) {
        this.logger.error(`Resend email delivery failed with HTTP ${res.status}.`);
      }
    } catch (err) {
      this.logger.error(
        `Resend request error: ${err instanceof Error ? err.message : 'unknown error'}`,
      );
    }

    return genericResponse;
  }

  async resetPassword(tokenRaw?: string, newPassword?: string) {
    const token = (tokenRaw ?? '').trim();
    if (!token || token.length < 32) {
      throw new BadRequestException('Reset link is invalid or has expired.');
    }
    const pwdError = validatePasswordStrength(newPassword ?? '');
    if (pwdError) {
      throw new BadRequestException(pwdError);
    }

    const tokenHash = this.hashResetToken(token);
    const now = new Date();
    const user = await this.prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: now },
        deletedAt: null,
      },
      select: { id: true, tenantId: true, email: true },
    });
    if (!user) {
      throw new BadRequestException('Reset link is invalid or has expired.');
    }

    const passwordHash = await bcrypt.hash(newPassword!, 12);
    const updated = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
      },
      data: {
        passwordHash,
        mustChangePassword: false,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });
    if (updated.count !== 1) {
      throw new BadRequestException('Reset link is invalid or has already been used.');
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_RESET',
        entity: 'User',
        entityId: user.id,
      },
    });

    return { ok: true, reset: true, message: 'Password updated. You can now sign in.' };
  }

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
