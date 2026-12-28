import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

function isPrivateIpv4Octets(a: number, b: number): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // RFC 6598 CGNAT
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    return isPrivateIpv4Octets(parts[0], parts[1]);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
    const v4Mapped = ip.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4Mapped) {
      const parts = v4Mapped[1].split('.').map(Number);
      return isPrivateIpv4Octets(parts[0], parts[1]);
    }
    const v4MappedHex = ip.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (v4MappedHex) {
      const hi = parseInt(v4MappedHex[1], 16);
      return isPrivateIpv4Octets((hi >> 8) & 0xff, hi & 0xff);
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // Link-local
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return false;
}

function isAlternateNumericIpLiteral(host: string): boolean {
  // Block single-integer decimal (2130706433), hex (0x7f000001), or octal IP literals (0177.0.0.1)
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
  if (/^0\d+\./.test(host) || /\.0x[0-9a-f]+/i.test(host)) return true;
  return false;
}

/**
 * Validates that an outbound webhook target URL uses HTTPS and does not reference
 * loopback, link-local, metadata, private, or alternate-encoded internal hosts.
 */
export function assertSafeWebhookUrl(rawUrl: string): URL {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || !trimmed.toLowerCase().startsWith('https://')) {
    throw new BadRequestException('Webhook targetUrl must use https://.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid webhook targetUrl.');
  }

  if (parsed.protocol !== 'https:') {
    throw new BadRequestException('Webhook targetUrl must use https://.');
  }
  if (parsed.username || parsed.password) {
    throw new BadRequestException('Webhook targetUrl must not embed credentials.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    isAlternateNumericIpLiteral(host) ||
    isPrivateOrReservedIp(host)
  ) {
    throw new BadRequestException('Webhook targetUrl must not target private or loopback networks.');
  }

  return parsed;
}

/**
 * DNS-aware SSRF guard used immediately before outbound server-side fetch calls
 * to defend against DNS records resolving to private or loopback addresses.
 */
export async function assertSafeWebhookUrlWithDns(rawUrl: string): Promise<URL> {
  const parsed = assertSafeWebhookUrl(rawUrl);
  const host = parsed.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) === 0) {
    let records: Array<{ address: string }>;
    try {
      records = await lookup(host, { all: true, verbatim: true });
    } catch {
      throw new BadRequestException('Webhook host could not be resolved.');
    }
    if (records.length === 0 || records.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new BadRequestException('Webhook targetUrl must not target private or loopback networks.');
    }
  }
  return parsed;
}

/** Masks fuel card numbers so full card numbers are never stored or returned to clients. */
export function maskCardNumber(raw: string | null | undefined): string {
  const clean = String(raw ?? '').replace(/\s+/g, '');
  if (clean.length < 4) return '****';
  if (/^\*{4}-[A-Za-z0-9]{4}$/.test(clean)) return clean;
  return `****-${clean.slice(-4)}`;
}
