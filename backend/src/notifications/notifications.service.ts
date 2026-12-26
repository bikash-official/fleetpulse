import { Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { dispatchWebPushToTenant } from './web-push.controller.js';

export interface NotificationResult {
  channel: 'EMAIL' | 'SMS' | 'PUSH';
  provider: string;
  mode: 'live' | 'mock';
  status: 'SENT' | 'FAILED';
  messageId: string;
  recipient: string;
  senderId?: string;
  dltTemplateId?: string;
}

export interface EmailProvider {
  readonly name: string;
  send(to: string, subject: string, body: string): Promise<NotificationResult>;
}

export interface SmsOptions {
  senderId?: string;
  dltTemplateId?: string;
}

export interface SmsProvider {
  readonly name: string;
  readonly region: string;
  send(to: string, message: string, options?: SmsOptions): Promise<NotificationResult>;
}

export interface PushProvider {
  readonly name: string;
  send(target: string, title: string, body: string): Promise<NotificationResult>;
}

/**
 * Config-driven AWS SES adapter with local mock fallback (no live creds needed in dev).
 */
export class SesEmailAdapter implements EmailProvider {
  readonly name = 'aws-ses-ap-southeast-2';
  private readonly logger = new Logger('SesEmailAdapter');

  async send(to: string, subject: string, body: string): Promise<NotificationResult> {
    const live = Boolean(process.env.AWS_SES_REGION && process.env.AWS_SES_FROM);
    const id = `ses_${randomBytes(6).toString('hex')}`;
    if (!live) {
      this.logger.log(`[MOCK SES] To=${to} Subject="${subject}" (${body.length} chars)`);
      return { channel: 'EMAIL', provider: this.name, mode: 'mock', status: 'SENT', messageId: id, recipient: to };
    }
    this.logger.warn(`[SES STUB — NO SDK CALL] Env configured but outbound SES SDK is not wired yet (To=${to}).`);
    return { channel: 'EMAIL', provider: `${this.name}-stub`, mode: 'mock', status: 'SENT', messageId: id, recipient: to };
  }
}

/**
 * Config-driven Twilio AU SMS adapter (sender ID: "FleetPulse") with local mock fallback.
 */
export class TwilioSmsAdapter implements SmsProvider {
  readonly name = 'twilio-au';
  readonly region = 'ap-southeast-2';
  private readonly logger = new Logger('TwilioSmsAdapter');

  async send(to: string, message: string, options?: SmsOptions): Promise<NotificationResult> {
    const senderId = options?.senderId ?? 'FleetPulse';
    const live = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
    const id = `tw_${randomBytes(6).toString('hex')}`;
    if (!live) {
      this.logger.log(`[MOCK TWILIO AU] From="${senderId}" To=${to} Msg="${message.slice(0, 80)}"`);
      return { channel: 'SMS', provider: this.name, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
    }
    this.logger.warn(`[TWILIO STUB — NO SDK CALL] Outbound Twilio API not wired yet (To=${to}).`);
    return { channel: 'SMS', provider: `${this.name}-stub`, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
  }
}

/**
 * Nepal SMS adapter — Aakash SMS gateway (https://sms.aakashsms.com) with mock fallback.
 */
export class AakashSmsAdapter implements SmsProvider {
  readonly name = 'aakash-nepal';
  readonly region = 'ap-south-np';
  private readonly logger = new Logger('AakashSmsAdapter');

  async send(to: string, message: string, options?: SmsOptions): Promise<NotificationResult> {
    const senderId = options?.senderId ?? 'FleetPulseNP';
    const live = Boolean(process.env.AAKASH_SMS_TOKEN);
    const id = `ak_np_${randomBytes(5).toString('hex')}`;
    if (!live) {
      this.logger.log(`[MOCK AAKASH NP] From="${senderId}" To=${to} Msg="${message.slice(0, 80)}"`);
      return { channel: 'SMS', provider: this.name, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
    }
    this.logger.warn(`[AAKASH STUB — NO HTTP CALL] Outbound Aakash API not wired yet (To=${to}).`);
    return { channel: 'SMS', provider: `${this.name}-stub`, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
  }
}

/**
 * Nepal SMS adapter — Sparrow SMS gateway (https://sparrowsms.com) with mock fallback.
 */
export class SparrowSmsAdapter implements SmsProvider {
  readonly name = 'sparrow-nepal';
  readonly region = 'ap-south-np';
  private readonly logger = new Logger('SparrowSmsAdapter');

  async send(to: string, message: string, options?: SmsOptions): Promise<NotificationResult> {
    const senderId = options?.senderId ?? process.env.SPARROW_SMS_FROM ?? 'FleetPulseNP';
    const live = Boolean(process.env.SPARROW_SMS_TOKEN);
    const id = `sp_np_${randomBytes(5).toString('hex')}`;
    if (!live) {
      this.logger.log(`[MOCK SPARROW NP] From="${senderId}" To=${to} Msg="${message.slice(0, 80)}"`);
      return { channel: 'SMS', provider: this.name, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
    }
    this.logger.warn(`[SPARROW STUB — NO HTTP CALL] Outbound Sparrow API not wired yet (To=${to}).`);
    return { channel: 'SMS', provider: `${this.name}-stub`, mode: 'mock', status: 'SENT', messageId: id, recipient: to, senderId };
  }
}

/**
 * India SMS adapter — MSG91 with TRAI DLT Template ID support and mock fallback.
 */
export class Msg91SmsAdapter implements SmsProvider {
  readonly name = 'msg91-india';
  readonly region = 'ap-south-1';
  private readonly logger = new Logger('Msg91SmsAdapter');

  async send(to: string, message: string, options?: SmsOptions): Promise<NotificationResult> {
    const senderId = options?.senderId ?? process.env.MSG91_SENDER_ID ?? 'FLTPUL';
    const dltTemplateId =
      options?.dltTemplateId ??
      process.env.MSG91_DLT_TEMPLATE_ID ??
      'DLT_FP_ALERT_DEFAULT';
    const live = Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_DLT_TEMPLATE_ID);
    const id = `m91_in_${randomBytes(5).toString('hex')}`;
    if (!live) {
      this.logger.log(
        `[MOCK MSG91 IN] From="${senderId}" DLT="${dltTemplateId}" To=${to} Msg="${message.slice(0, 80)}"`,
      );
      return {
        channel: 'SMS',
        provider: this.name,
        mode: 'mock',
        status: 'SENT',
        messageId: id,
        recipient: to,
        senderId,
        dltTemplateId,
      };
    }
    this.logger.warn(`[MSG91 STUB — NO HTTP CALL] Outbound MSG91 API not wired yet (To=${to}).`);
    return {
      channel: 'SMS',
      provider: `${this.name}-stub`,
      mode: 'mock',
      status: 'SENT',
      messageId: id,
      recipient: to,
      senderId,
      dltTemplateId,
    };
  }
}

export function resolveSmsProvider(region: string, preferred?: string): SmsProvider {
  const pref = preferred?.toLowerCase();
  if (pref === 'aakash') return new AakashSmsAdapter();
  if (pref === 'sparrow') return new SparrowSmsAdapter();
  if (pref === 'msg91') return new Msg91SmsAdapter();
  if (pref === 'twilio') return new TwilioSmsAdapter();
  if (region === 'ap-south-np') return new AakashSmsAdapter();
  if (region === 'ap-south-1') return new Msg91SmsAdapter();
  return new TwilioSmsAdapter();
}

/**
 * AWS SNS / Firebase Cloud Messaging push notification stub interface.
 */
export class PushStubAdapter implements PushProvider {
  readonly name = 'sns-fcm-stub';
  private readonly logger = new Logger('PushStubAdapter');

  async send(target: string, title: string, body: string): Promise<NotificationResult> {
    this.logger.log(`[PUSH STUB] Target=${target} Title="${title}" Body="${body.slice(0, 60)}"`);
    return {
      channel: 'PUSH',
      provider: this.name,
      mode: 'mock',
      status: 'SENT',
      messageId: `push_${randomBytes(6).toString('hex')}`,
      recipient: target,
    };
  }
}

@Injectable()
export class NotificationsService {
  private readonly emailProvider: EmailProvider = new SesEmailAdapter();
  private readonly pushProvider: PushProvider = new PushStubAdapter();

  constructor(private readonly prisma: PrismaService) {}

  async sendMultiChannel(
    tenantId: string,
    payload: {
      channels: Array<'EMAIL' | 'SMS' | 'PUSH'>;
      subject: string;
      message: string;
      emailTo?: string;
      phoneTo?: string;
      template?: string;
      senderId?: string;
      region?: string;
      preferredSmsProvider?: string;
      dltTemplateId?: string;
    },
  ): Promise<NotificationResult[]> {
    const tenant = payload.region
      ? null
      : await this.prisma.tenant.findUnique({
          where: { id: tenantId },
          select: { region: true, smsSenderId: true },
        });
    const region = payload.region ?? tenant?.region ?? 'ap-southeast-2';
    const smsProvider = resolveSmsProvider(region, payload.preferredSmsProvider);

    const results: NotificationResult[] = [];
    for (const ch of payload.channels) {
      if (ch === 'EMAIL') {
        const res = await this.emailProvider.send(
          payload.emailTo ?? 'ops@fleetpulse.com.au',
          payload.subject,
          payload.message,
        );
        await this.prisma.emailLog.create({
          data: {
            tenantId,
            recipient: res.recipient,
            subject: payload.subject,
            template: payload.template ?? 'ALERT',
            status: res.status,
          },
        });
        results.push(res);
      } else if (ch === 'SMS') {
        const res = await smsProvider.send(
          payload.phoneTo ?? (region === 'ap-south-np' ? '+9779801000000' : region === 'ap-south-1' ? '+919820000000' : '+61412000999'),
          `${payload.subject}: ${payload.message}`,
          {
            senderId: payload.senderId ?? tenant?.smsSenderId ?? undefined,
            dltTemplateId: payload.dltTemplateId,
          },
        );
        results.push(res);
      } else {
        const pushRes = await dispatchWebPushToTenant(tenantId, {
          title: payload.subject,
          body: payload.message,
          url: payload.template === 'SOS_PANIC' ? '/alerts' : '/tracking',
        });
        const stub = await this.pushProvider.send(tenantId, payload.subject, payload.message);
        results.push({ ...stub, mode: pushRes.mode, provider: pushRes.mode === 'live' ? 'web-push-vapid' : stub.provider });
      }
    }
    return results;
  }

  getEmailLogs(tenantId: string) {
    return this.prisma.emailLog.findMany({
      where: { tenantId },
      orderBy: { at: 'desc' },
      take: 60,
    });
  }
}
