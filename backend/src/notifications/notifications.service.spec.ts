import { describe, expect, it } from 'vitest';
import {
  AakashSmsAdapter,
  Msg91SmsAdapter,
  SparrowSmsAdapter,
  TwilioSmsAdapter,
  resolveSmsProvider,
} from './notifications.service.js';

describe('Regional SMS Provider Adapters', () => {
  it('resolves Twilio for AU, Aakash/Sparrow for Nepal, and MSG91 for India', async () => {
    const au = resolveSmsProvider('ap-southeast-2');
    expect(au).toBeInstanceOf(TwilioSmsAdapter);
    const auRes = await au.send('+61412000111', 'Test AU alert', { senderId: 'FleetPulse' });
    expect(auRes.provider).toBe('twilio-au');
    expect(auRes.senderId).toBe('FleetPulse');

    const npDefault = resolveSmsProvider('ap-south-np');
    expect(npDefault).toBeInstanceOf(AakashSmsAdapter);
    const npSparrow = resolveSmsProvider('ap-south-np', 'sparrow');
    expect(npSparrow).toBeInstanceOf(SparrowSmsAdapter);

    const india = resolveSmsProvider('ap-south-1');
    expect(india).toBeInstanceOf(Msg91SmsAdapter);
    const inRes = await india.send('+919820000111', 'Test IN alert', {
      dltTemplateId: '11071600000001',
    });
    expect(inRes.provider).toBe('msg91-india');
    expect(inRes.dltTemplateId).toBe('11071600000001');
  });
});
