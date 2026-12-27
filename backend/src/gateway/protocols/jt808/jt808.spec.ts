import net from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { GatewayService } from '../../gateway.module.js';
import type { PrismaService } from '../../../prisma/prisma.service.js';
import {
  buildJt808HeartbeatFrame,
  buildJt808LocationFrame,
  buildJt808RegisterFrame,
  encodeJt808Frame,
  escapeJt808,
  Jt808Adapter,
  unescapeJt808,
} from './jt808.adapter.js';

function onceData(socket: net.Socket): Promise<Buffer> {
  return new Promise((resolve) => {
    socket.once('data', (chunk) => resolve(chunk));
  });
}

describe('Jt808Adapter (JT/T 808-2013 & 2019)', () => {
  const adapter = new Jt808Adapter();

  it('round-trips 0x7d / 0x7e escaping cleanly and rejects invalid escapes', () => {
    const raw = Buffer.from([0x01, 0x7e, 0x7d, 0x7e, 0x02, 0x7d]);
    const escaped = escapeJt808(raw);
    expect(escaped.includes(0x7e)).toBe(false);
    expect(unescapeJt808(escaped)).toEqual(raw);
    expect(unescapeJt808(Buffer.from([0x7d, 0x99]))).toBeNull();
  });

  it('decodes 0x0100 registration (2013 & 2019) and returns 0x8100 ACK', () => {
    const f2013 = buildJt808RegisterFrame('13800138000', 7, false);
    const res13 = adapter.decode(f2013, null);
    expect(res13.error).toBeUndefined();
    expect(res13.identifiedImei).toBe('13800138000');
    expect(res13.packets[0]?.packetType).toBe('LOGIN');
    expect(res13.ack?.[0]).toBe(0x7e);
    expect(unescapeJt808(res13.ack!.subarray(1, -1))!.readUInt16BE(0)).toBe(0x8100);

    const f2019 = buildJt808RegisterFrame('864210060000123', 9, true);
    const res19 = adapter.decode(f2019, null);
    expect(res19.error).toBeUndefined();
    expect(res19.identifiedImei).toBe('864210060000123');
    expect(res19.packets[0]?.protocolVersion).toBe('JT808_2019_0x0100');
  });

  it('decodes 0x0002 heartbeat without fabricating GPS coordinates and returns 0x8001 ACK', () => {
    const hb = buildJt808HeartbeatFrame('13800138000', 11);
    const res = adapter.decode(hb, '13800138000');
    expect(res.error).toBeUndefined();
    expect(res.packets[0]?.packetType).toBe('HEARTBEAT');
    expect(res.packets[0]?.latitude).toBeUndefined();
    expect(res.packets[0]?.longitude).toBeUndefined();
    const ackBody = unescapeJt808(res.ack!.subarray(1, -1))!;
    expect(ackBody.readUInt16BE(0)).toBe(0x8001);
    expect(ackBody.readUInt16BE(12)).toBe(11);
    expect(ackBody.readUInt16BE(14)).toBe(0x0002);
    expect(ackBody.readUInt8(16)).toBe(0);
  });

  it('decodes 0x0200 location with southern/eastern Sydney coords, Beijing->UTC shift, TLV extensions, and alarm flags', () => {
    const tsUtc = new Date(Date.UTC(2026, 11, 27, 4, 15, 0));
    const tlv = Buffer.from([
      0x01, 0x04, 0x00, 0x00, 0x04, 0xd2, // mileage 123.4 km
      0x02, 0x02, 0x02, 0xbc, // fuel 70.0 L
      0x30, 0x01, 0x1b, // gsm 27
      0x31, 0x01, 0x0c, // 12 sats
    ]);
    const frame = buildJt808LocationFrame({
      phone: '13800138000',
      lat: -33.86882,
      lon: 151.20929,
      speedKmh: 62.5,
      heading: 185,
      altitudeM: 34,
      ignition: true,
      alarmFlags: 0x00000003, // SOS + OVERSPEED
      ts: tsUtc,
      seq: 21,
      extraTlv: tlv,
    });
    const res = adapter.decode(frame, '13800138000');
    expect(res.error).toBeUndefined();
    expect(res.packets).toHaveLength(1);
    const pkt = res.packets[0];
    expect(pkt.packetType).toBe('ALARM');
    expect(pkt.alarm).toBe('SOS,OVERSPEED');
    expect(pkt.latitude).toBeCloseTo(-33.86882, 5);
    expect(pkt.longitude).toBeCloseTo(151.20929, 5);
    expect(pkt.speedKmh).toBe(62.5);
    expect(pkt.heading).toBe(185);
    expect(pkt.altitudeM).toBe(34);
    expect(pkt.gsmSignal).toBe(27);
    expect(pkt.satellites).toBe(12);
    expect(pkt.attributes.odometerKm).toBe(123.4);
    expect(pkt.attributes.fuelLiters).toBe(70.0);
    expect(pkt.deviceTimestamp.getTime()).toBe(tsUtc.getTime());
    expect(res.ack).toBeDefined();
  });

  it('decodes 0x0212 extended alarm both with embedded location and event-only without fake coords', () => {
    const withLoc = buildJt808LocationFrame({
      phone: '13800138000',
      lat: -33.85,
      lon: 151.21,
      speedKmh: 0,
      msgId: 0x0212,
      seq: 30,
    });
    const resLoc = adapter.decode(withLoc, '13800138000');
    expect(resLoc.error).toBeUndefined();
    expect(resLoc.packets[0]?.packetType).toBe('ALARM');
    expect(resLoc.packets[0]?.latitude).toBeCloseTo(-33.85, 2);
    expect(resLoc.ack).toBeDefined();

    const eventOnly = encodeJt808Frame({
      msgId: 0x0212,
      phone: '13800138000',
      body: Buffer.from([0x05, 0x01, 0x02]),
      seq: 31,
    });
    const resEvt = adapter.decode(eventOnly, '13800138000');
    expect(resEvt.error).toBeUndefined();
    expect(resEvt.packets[0]?.packetType).toBe('ALARM');
    expect(resEvt.packets[0]?.gpsValid).toBe(false);
    expect(resEvt.packets[0]?.latitude).toBeUndefined();
    expect(resEvt.packets[0]?.alarm).toBe('EVENT_0x5');
    expect(resEvt.ack).toBeDefined();
  });

  it('rejects XOR checksum mismatch and handles concatenated frames cleanly', () => {
    const bad = Buffer.from(buildJt808HeartbeatFrame('13800138000', 40));
    bad[bad.length - 2] ^= 0xff;
    const badRes = adapter.decode(bad, '13800138000');
    expect(badRes.error).toContain('checksum mismatch');
    expect(badRes.packets).toHaveLength(0);
    expect(badRes.bytesConsumed).toBe(bad.length);

    const combo = Buffer.concat([
      buildJt808RegisterFrame('13800138000', 1),
      buildJt808HeartbeatFrame('13800138000', 2),
    ]);
    const r1 = adapter.decode(combo, null);
    expect(r1.packets[0]?.packetType).toBe('LOGIN');
    const r2 = adapter.decode(combo.subarray(r1.bytesConsumed), r1.identifiedImei);
    expect(r2.packets[0]?.packetType).toBe('HEARTBEAT');
  });

  it('reassembles split JT808 TCP chunks, persists 0x0200 + 0x0212 alarm via outbox, and survives malformed bytes', async () => {
    const createdPositions: unknown[] = [];
    const createdOutbox: unknown[] = [];
    const tx = {
      telemetryOutbox: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation((arg: unknown) => {
          createdOutbox.push(arg);
          return Promise.resolve({ id: 'evt-1' });
        }),
      },
      position: {
        create: vi.fn().mockImplementation((arg: unknown) => {
          createdPositions.push(arg);
          return Promise.resolve({ id: 'pos-1' });
        }),
      },
    };
    const mockPrisma = {
      gpsDevice: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'dev-jt1',
          tenantId: 'tenant_test',
          imei: '13800138000',
          vehicleId: 'veh-jt1',
          vehicle: { id: 'veh-jt1', registrationNumber: 'NSW-808', lastPositionAt: null },
        }),
        update: vi.fn().mockResolvedValue({}),
      },
      vehicle: { update: vi.fn().mockResolvedValue({}) },
      $transaction: vi.fn().mockImplementation((cb: (c: typeof tx) => Promise<boolean>) => cb(tx)),
    } as unknown as PrismaService;

    const svc = new GatewayService(mockPrisma);
    const server = svc.startTcpListener(new Jt808Adapter(), 0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as net.AddressInfo;

    const client = net.createConnection({ host: '127.0.0.1', port: addr.port });
    await new Promise<void>((resolve) => client.once('connect', () => resolve()));

    const regAckP = onceData(client);
    client.write(buildJt808RegisterFrame('13800138000', 1));
    const regAck = await regAckP;
    expect(regAck[0]).toBe(0x7e);

    const loc = buildJt808LocationFrame({
      phone: '13800138000',
      lat: -33.8688,
      lon: 151.2093,
      speedKmh: 52,
      ts: new Date(Date.now() - 10_000),
      seq: 2,
    });
    const locAckP = onceData(client);
    client.write(loc.subarray(0, 12));
    await new Promise((r) => setTimeout(r, 20));
    client.write(loc.subarray(12));
    const locAck = await locAckP;
    expect(locAck[0]).toBe(0x7e);

    const alarmFrame = buildJt808LocationFrame({
      phone: '13800138000',
      lat: -33.869,
      lon: 151.21,
      speedKmh: 40,
      alarmFlags: 0x01,
      msgId: 0x0212,
      ts: new Date(Date.now() - 5_000),
      seq: 3,
    });
    const almAckP = onceData(client);
    client.write(alarmFrame);
    await almAckP;

    client.write(Buffer.from([0xaa, 0xbb, 0xcc]));
    await new Promise((r) => setTimeout(r, 60));

    client.destroy();
    await new Promise((r) => setTimeout(r, 30));
    await svc.onModuleDestroy();

    expect(createdPositions).toHaveLength(2);
    expect(createdOutbox).toHaveLength(2);
    expect(svc.getMetrics().malformedFrames).toBeGreaterThanOrEqual(1);
  });
});
