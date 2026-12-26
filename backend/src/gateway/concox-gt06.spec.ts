import { describe, expect, it } from 'vitest';
import {
  buildConcoxGt06LocationFrame,
  buildConcoxGt06LoginFrame,
  ConcoxGt06Adapter,
} from './concox-gt06.adapter.js';
import { crc16Itu } from './protocol-adapter.types.js';

describe('ConcoxGt06Adapter', () => {
  const adapter = new ConcoxGt06Adapter();

  it('decodes 0x01 login frame and returns valid CRC-ITU ACK', () => {
    const login = buildConcoxGt06LoginFrame('864210060000099', 7);
    const res = adapter.decode(login, null);
    expect(res.error).toBeUndefined();
    expect(res.identifiedImei).toBe('864210060000099');
    expect(res.packets[0]?.packetType).toBe('LOGIN');
    expect(res.ack).toBeDefined();
    expect(res.ack?.readUInt16BE(0)).toBe(0x7878);
    expect(res.ack?.readUInt8(3)).toBe(0x01);
    expect(res.ack?.readUInt16BE(4)).toBe(7);
  });

  it('decodes 0x22 location frame with southern/eastern hemisphere signs', () => {
    const ts = new Date(Date.UTC(2026, 11, 20, 8, 30, 0));
    const frame = buildConcoxGt06LocationFrame({
      lat: -33.8688,
      lon: 151.2093,
      speedKmh: 55,
      heading: 120,
      satellites: 9,
      ts,
      serial: 12,
    });
    const res = adapter.decode(frame, '864210060000099');
    expect(res.error).toBeUndefined();
    expect(res.packets).toHaveLength(1);
    const pkt = res.packets[0];
    expect(pkt.latitude).toBeCloseTo(-33.8688, 4);
    expect(pkt.longitude).toBeCloseTo(151.2093, 4);
    expect(pkt.speedKmh).toBe(55);
    expect(pkt.heading).toBe(120);
    expect(pkt.satellites).toBe(9);
    expect(pkt.gpsValid).toBe(true);
    expect(pkt.deviceTimestamp.getTime()).toBe(ts.getTime());
  });

  it('decodes 0x13 heartbeat packet and returns ACK', () => {
    const payload = Buffer.from([0x0a, 0x13, 0x46, 0x05, 0x03, 0x00, 0x02, 0x00, 0x09]);
    const crc = crc16Itu(payload);
    const frame = Buffer.alloc(2 + payload.length + 4);
    frame.writeUInt16BE(0x7878, 0);
    payload.copy(frame, 2);
    frame.writeUInt16BE(crc, 2 + payload.length);
    frame.writeUInt16BE(0x0d0a, 4 + payload.length);

    const res = adapter.decode(frame, '864210060000099');
    expect(res.error).toBeUndefined();
    expect(res.packets[0]?.packetType).toBe('HEARTBEAT');
    expect(res.packets[0]?.ignition).toBe(true);
    expect(res.ack?.readUInt8(3)).toBe(0x13);
  });

  it('rejects CRC-ITU mismatch', () => {
    const frame = buildConcoxGt06LocationFrame({ lat: -33.86, lon: 151.2, speedKmh: 20 });
    frame[frame.length - 3] ^= 0x55;
    const res = adapter.decode(frame, '864210060000099');
    expect(res.error).toContain('CRC-ITU mismatch');
    expect(res.packets).toHaveLength(0);
  });
});
