import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Post,
} from '@nestjs/common';
import * as webpush from 'web-push';
import { TenantId } from '../common/tenant.decorator.js';

interface StoredSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  tenantId: string;
  userEmail?: string;
}

const subscriptions = new Map<string, StoredSubscription>();

function ensureVapid(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subj = process.env.VAPID_SUBJECT ?? 'mailto:ops@fleetpulse.com.au';
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subj, pub, priv);
  return true;
}

export async function dispatchWebPushToTenant(
  tenantId: string,
  payload: { title: string; body: string; url?: string; tag?: string },
): Promise<{ sent: number; failed: number; mode: 'live' | 'mock' }> {
  const logger = new Logger('WebPush');
  const targets = Array.from(subscriptions.values()).filter((s) => s.tenantId === tenantId);
  const configured = ensureVapid();
  if (!configured || targets.length === 0) {
    logger.log(`[MOCK/IDLE WEB PUSH] tenant=${tenantId} targets=${targets.length} title="${payload.title}"`);
    return { sent: targets.length, failed: 0, mode: configured ? 'live' : 'mock' };
  }
  let sent = 0;
  let failed = 0;
  for (const sub of targets) {
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: sub.keys },
        JSON.stringify(payload),
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      logger.warn(`Web push failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { sent, failed, mode: 'live' };
}

@Controller('api/notifications')
export class WebPushController {
  @Get('vapid-public-key')
  getPublicKey() {
    return {
      configured: Boolean(process.env.VAPID_PUBLIC_KEY),
      publicKey: process.env.VAPID_PUBLIC_KEY ?? null,
    };
  }

  @Get('subscriptions')
  listSubscriptions(@TenantId() tenantId: string) {
    const items = Array.from(subscriptions.values())
      .filter((s) => s.tenantId === tenantId)
      .map((s) => ({ endpoint: s.endpoint, userEmail: s.userEmail ?? null }));
    return { count: items.length, items };
  }

  @Post('subscribe')
  subscribe(
    @TenantId() tenantId: string,
    @Body()
    body: {
      endpoint: string;
      keys: { p256dh: string; auth: string };
      userEmail?: string;
    },
  ) {
    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
      throw new BadRequestException('Valid Web Push subscription object is required.');
    }
    subscriptions.set(body.endpoint, {
      endpoint: body.endpoint,
      keys: body.keys,
      tenantId,
      userEmail: body.userEmail,
    });
    return { subscribed: true, totalTenantSubscriptions: Array.from(subscriptions.values()).filter((s) => s.tenantId === tenantId).length };
  }

  @Delete('subscribe')
  unsubscribe(@Body() body: { endpoint: string }) {
    const removed = subscriptions.delete(body.endpoint);
    return { removed };
  }

  @Post('test-push')
  async testPush(
    @TenantId() tenantId: string,
    @Body() body: { title?: string; body?: string; url?: string },
  ) {
    return dispatchWebPushToTenant(tenantId, {
      title: body.title ?? 'FleetPulse HIGH Alert',
      body: body.body ?? 'Test push notification — deep links directly to /alerts.',
      url: body.url ?? '/alerts',
      tag: 'fleetpulse-test',
    });
  }
}
