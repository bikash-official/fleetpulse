import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { createHmac, randomBytes } from 'node:crypto';
import type { Response } from 'express';
import QRCode from 'qrcode';
import { CurrentUser, TenantId, type AuthenticatedUser } from '../common/tenant.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function toBase32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function fromBase32(str: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of str.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Pure RFC 6238 TOTP (6 digits, 30s window, ±1 step skew). */
export function verifyTotp(secretBase32: string, token: string): boolean {
  const key = fromBase32(secretBase32);
  const counterNow = Math.floor(Date.now() / 30_000);
  const clean = token.trim();
  for (let delta = -1; delta <= 1; delta++) {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counterNow + delta));
    const hmac = createHmac('sha1', key).update(buf).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const code = ((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
    if (code === clean) return true;
  }
  return false;
}

@Controller('api/security')
export class SecurityController {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveUser(tenantId: string, auth: AuthenticatedUser | null) {
    if (auth?.userId) {
      const u = await this.prisma.user.findFirst({ where: { id: auth.userId, tenantId } });
      if (u) return u;
    }
    return this.prisma.user.findFirst({ where: { tenantId }, orderBy: { createdAt: 'asc' } });
  }

  // ---- Phase 7.1: 2FA / TOTP ----
  @Get('2fa/status')
  async totpStatus(@TenantId() tenantId: string, @CurrentUser() auth: AuthenticatedUser | null) {
    const user = await this.resolveUser(tenantId, auth);
    return {
      enabled: user?.totpEnabled ?? false,
      email: user?.email ?? null,
      sessionTimeoutMin: user?.sessionTimeoutMin ?? 60,
      backupCodesRemaining: Array.isArray(user?.backupCodes) ? user.backupCodes.length : 0,
    };
  }

  @Post('2fa/setup')
  async setupTotp(@TenantId() tenantId: string, @CurrentUser() auth: AuthenticatedUser | null) {
    const user = await this.resolveUser(tenantId, auth);
    if (!user) throw new NotFoundException('User not found.');
    const secret = toBase32(randomBytes(20));
    const backupCodes = Array.from({ length: 8 }, () => randomBytes(4).toString('hex').toUpperCase());
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpSecret: secret, backupCodes },
    });
    const otpauthUrl = `otpauth://totp/FleetPulse:${encodeURIComponent(user.email)}?secret=${secret}&issuer=FleetPulse`;
    const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 180, margin: 1 });
    return { secret, otpauthUrl, qrDataUrl, backupCodes };
  }

  @Post('2fa/verify')
  async verifyTotpEnable(
    @TenantId() tenantId: string,
    @CurrentUser() auth: AuthenticatedUser | null,
    @Body() body: { code: string },
  ) {
    const user = await this.resolveUser(tenantId, auth);
    if (!user?.totpSecret) throw new BadRequestException('Run /api/security/2fa/setup first.');
    if (!verifyTotp(user.totpSecret, body.code ?? '')) {
      throw new BadRequestException('Invalid 6-digit authenticator code.');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    await this.prisma.auditLog.create({
      data: { tenantId, userId: user.id, userEmail: user.email, action: 'MFA_ENABLED', entity: 'User', entityId: user.id },
    });
    return { enabled: true };
  }

  @Post('2fa/disable')
  async disableTotp(@TenantId() tenantId: string, @CurrentUser() auth: AuthenticatedUser | null) {
    const user = await this.resolveUser(tenantId, auth);
    if (!user) throw new NotFoundException('User not found.');
    await this.prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: false, totpSecret: null, backupCodes: [] },
    });
    return { enabled: false };
  }

  // ---- Phase 7.2: Audit Logs + CSV Export + Retention ----
  @Get('audit-logs')
  async listAuditLogs(
    @TenantId() tenantId: string,
    @Query('action') action?: string,
    @Query('entity') entity?: string,
    @Query('user') userEmail?: string,
    @Query('limit') limit?: string,
  ) {
    const take = Math.min(200, Math.max(10, Number(limit ?? 80)));
    const [logs, tenant] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: {
          tenantId,
          ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
          ...(entity ? { entity: { contains: entity, mode: 'insensitive' } } : {}),
          ...(userEmail ? { userEmail: { contains: userEmail, mode: 'insensitive' } } : {}),
        },
        orderBy: { at: 'desc' },
        take,
      }),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { auditRetentionDays: true } }),
    ]);
    return { retentionDays: tenant?.auditRetentionDays ?? 2555, total: logs.length, logs };
  }

  @Get('audit-logs/export')
  async exportAuditLogs(@TenantId() tenantId: string, @Res() res: Response) {
    const logs = await this.prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { at: 'desc' },
      take: 500,
    });
    const csv = [
      'Timestamp,User,Action,Entity,EntityId,IP',
      ...logs.map((l) =>
        [l.at.toISOString(), l.userEmail ?? 'system', l.action, l.entity, l.entityId ?? '', l.ip ?? ''].join(','),
      ),
    ].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-audit-logs.csv"');
    res.send(csv);
  }

  @Patch('retention')
  updateRetention(@TenantId() tenantId: string, @Body() body: { retentionDays: number }) {
    const days = Math.min(3650, Math.max(30, Number(body.retentionDays ?? 2555)));
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: { auditRetentionDays: days },
      select: { auditRetentionDays: true },
    });
  }

  // ---- Phase 7.3: Sessions ----
  @Get('sessions')
  async listSessions(@TenantId() tenantId: string, @CurrentUser() auth: AuthenticatedUser | null) {
    const user = await this.resolveUser(tenantId, auth);
    if (!user) return { timeoutMin: 60, sessions: [] };
    const sessions = await this.prisma.userSession.findMany({
      where: { tenantId, userId: user.id, revokedAt: null },
      orderBy: { lastActiveAt: 'desc' },
    });
    return { timeoutMin: user.sessionTimeoutMin, sessions };
  }

  @Patch('sessions/timeout')
  async setTimeout(
    @TenantId() tenantId: string,
    @CurrentUser() auth: AuthenticatedUser | null,
    @Body() body: { timeoutMin: number },
  ) {
    const user = await this.resolveUser(tenantId, auth);
    if (!user) throw new NotFoundException('User not found.');
    const allowed = [0, 15, 30, 60];
    const next = allowed.includes(Number(body.timeoutMin)) ? Number(body.timeoutMin) : 60;
    return this.prisma.user.update({
      where: { id: user.id },
      data: { sessionTimeoutMin: next },
      select: { sessionTimeoutMin: true },
    });
  }

  @Delete('sessions/:id')
  async revokeSession(@TenantId() tenantId: string, @Param('id') id: string) {
    const existing = await this.prisma.userSession.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException('Session not found.');
    return this.prisma.userSession.update({ where: { id }, data: { revokedAt: new Date() } });
  }

  // ---- Phase 7.4: Privacy Act 1988 / GDPR Data Export ----
  @Get('export-my-data')
  async exportMyData(
    @TenantId() tenantId: string,
    @CurrentUser() auth: AuthenticatedUser | null,
    @Res() res: Response,
  ) {
    const user = await this.resolveUser(tenantId, auth);
    const [tenant, auditLogs, accessLogs] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true, abn: true, region: true } }),
      this.prisma.auditLog.findMany({ where: { tenantId, ...(user ? { userId: user.id } : {}) }, take: 200 }),
      this.prisma.userAccessLog.findMany({ where: { tenantId, ...(user ? { userId: user.id } : {}) }, take: 200 }),
    ]);
    const payload = {
      exportedAt: new Date().toISOString(),
      compliance: 'Australian Privacy Act 1988 (APP 12) & GDPR Art. 15',
      retentionAfterDeletionDays: 30,
      tenant,
      user: user ? { id: user.id, email: user.email, name: user.name, role: user.role, createdAt: user.createdAt } : null,
      auditLogs,
      accessLogs,
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="fleetpulse-my-data-export.json"');
    res.send(JSON.stringify(payload, null, 2));
  }

  // ---- Phase 7.5: Tenant IP Whitelisting ----
  @Get('ip-whitelist')
  async getIpWhitelist(@TenantId() tenantId: string) {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { ipWhitelistEnabled: true, ipWhitelist: true },
    });
    return {
      enabled: t?.ipWhitelistEnabled ?? false,
      ips: Array.isArray(t?.ipWhitelist) ? t.ipWhitelist : [],
    };
  }

  @Patch('ip-whitelist')
  async setIpWhitelist(
    @TenantId() tenantId: string,
    @CurrentUser() auth: AuthenticatedUser | null,
    @Body() body: { enabled: boolean; ips: string[] },
  ) {
    const cleanIps = (body.ips ?? []).map((x) => x.trim()).filter(Boolean);
    const updated = await this.prisma.tenant.update({
      where: { id: tenantId },
      data: { ipWhitelistEnabled: Boolean(body.enabled), ipWhitelist: cleanIps },
      select: { ipWhitelistEnabled: true, ipWhitelist: true },
    });
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userEmail: auth?.email ?? 'admin',
        action: 'IP_WHITELIST_UPDATED',
        entity: 'Tenant',
        entityId: tenantId,
        meta: { enabled: updated.ipWhitelistEnabled, count: cleanIps.length },
      },
    });
    return { enabled: updated.ipWhitelistEnabled, ips: updated.ipWhitelist };
  }
}

@Module({ controllers: [SecurityController] })
export class SecurityModule {}
