import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { StreamableFile } from '@nestjs/common';
import { map, type Observable } from 'rxjs';

const SYDNEY_TZ = 'Australia/Sydney';
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

const sydneyPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: SYDNEY_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  timeZoneName: 'shortOffset',
});

/**
 * Formats a Date into an ISO-8601 string with the accurate Australia/Sydney
 * offset (+10:00 AEST / +11:00 AEDT). Remains valid ISO-8601 so `new Date()`,
 * sorting, and chart libraries continue to work without breaking.
 */
export function toSydneyIsoString(value: Date): string {
  if (Number.isNaN(value.getTime())) return value.toString();
  const parts = sydneyPartsFormatter.formatToParts(value);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const offsetRaw = parts.find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+10';
  const match = offsetRaw.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  const offset = match
    ? `${match[1]}${match[2].padStart(2, '0')}:${(match[3] ?? '00').padStart(2, '0')}`
    : '+10:00';
  const ms = String(value.getUTCMilliseconds()).padStart(3, '0');
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}:${pick('second')}.${ms}${offset}`;
}

function transformTimestamps(input: unknown, depth = 0): unknown {
  if (depth > 12 || input === null || input === undefined) return input;
  if (input instanceof Date) return toSydneyIsoString(input);
  if (typeof input === 'string') {
    if (ISO_UTC_RE.test(input)) {
      const d = new Date(input);
      if (!Number.isNaN(d.getTime())) return toSydneyIsoString(d);
    }
    return input;
  }
  if (typeof input !== 'object') return input;
  if (Buffer.isBuffer(input) || input instanceof Uint8Array || input instanceof StreamableFile) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => transformTimestamps(item, depth + 1));
  }
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) {
    return input;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    out[k] = transformTimestamps(v, depth + 1);
  }
  return out;
}

@Injectable()
export class SydneyTimezoneInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const res = http.getResponse<{ setHeader?: (k: string, v: string) => void; headersSent?: boolean }>();
    if (res && typeof res.setHeader === 'function' && !res.headersSent) {
      res.setHeader('X-FleetPulse-Timezone', SYDNEY_TZ);
    }
    return next.handle().pipe(map((data) => transformTimestamps(data)));
  }
}
