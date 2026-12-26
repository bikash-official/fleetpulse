import { describe, expect, it } from 'vitest';
import {
  buildTeltonikaCodec8Frame,
  buildTeltonikaImeiPacket,
  crc16Ibm,
} from './protocol-adapter.types.js';
import { TeltonikaCodec8Adapter } from './teltonika-codec8.adapter.js';

describe('TeltonikaCodec8Adapter', () => {
  const adapter = new TeltonikaCodec8Adapter();

  it('decodes IMEI handshake and returns 0x01 ACK', () => {
    const pkt = buildTeltonikaImeiPacket('864210060000001');
    const res = adapter.decode(pkt, null);
    expect(res.error).toBeUndefined();
    expect(res.identifiedImei).toBe('864210060000001');
    expect(res.ack).toEqual(Buffer.from([0x01]));
    expect(res.bytesConsumed).toBe(pkt.length);
    expect(res.packets[0]?.packetType).toBe('LOGIN');
  });

  it('rejects malformed non-numeric IMEI handshake with 0x00 ACK', () => {
    const pkt = buildTeltonikaImeiPacket('8642100600000AB');
    const res = adapter.decode(pkt, null);
    expect(res.error).toContain('Invalid Teltonika IMEI');
    expect(res.ack).toEqual(Buffer.from([0x00]));
    expect(res.identifiedImei).toBeUndefined();
  });

  it('decodes Codec 8 AVL position + IO elements and returns 4-byte record ACK', () => {
    const ts = Date.UTC(2026, 11, 20, 10, 15, 30);
    const frame = buildTeltonikaCodec8Frame({
      lat: -33.8688,
      lon: 151.2093,
      speedKmh: 62,
      heading: 185,
      altitudeM: 35,
      satellites: 11,
      timestampMs: ts,
      ignition: true,
      externalPowerMv: 13850,
      batteryMv: 4020,
    });
    const res = adapter.decode(frame, '864210060000001');
    expect(res.error).toBeUndefined();
    expect(res.bytesConsumed).toBe(frame.length);
    expect(res.ack).toEqual(Buffer.from([0, 0, 0, 1]));
    expect(res.packets).toHaveLength(1);
    const pkt = res.packets[0];
    expect(pkt.protocolVersion).toBe('CODEC_8');
    expect(pkt.latitude).toBeCloseTo(-33.8688, 5);
    expect(pkt.longitude).toBeCloseTo(151.2093, 5);
    expect(pkt.speedKmh).toBe(62);
    expect(pkt.heading).toBe(185);
    expect(pkt.satellites).toBe(11);
    expect(pkt.ignition).toBe(true);
    expect(pkt.motion).toBe(true);
    expect(pkt.externalPowerV).toBeCloseTo(13.85, 2);
    expect(pkt.batteryVoltage).toBeCloseTo(4.02, 2);
    expect(pkt.gpsValid).toBe(true);
    expect(pkt.deviceTimestamp.getTime()).toBe(ts);
  });

  it('rejects frame with corrupted CRC-16/IBM', () => {
    const frame = buildTeltonikaCodec8Frame({
      lat: -33.86,
      lon: 151.21,
      speedKmh: 10,
    });
    frame[frame.length - 1] ^= 0xff;
    const res = adapter.decode(frame, '864210060000001');
    expect(res.packets).toHaveLength(0);
    expect(res.error).toContain('CRC-16/IBM mismatch');
    expect(res.bytesConsumed).toBe(frame.length);
  });

  it('waits cleanly (bytesConsumed=0) on partial TCP chunks', () => {
    const frame = buildTeltonikaCodec8Frame({
      lat: -33.86,
      lon: 151.21,
      speedKmh: 40,
    });
    const partial = frame.subarray(0, 15);
    const res = adapter.decode(partial, '864210060000001');
    expect(res.bytesConsumed).toBe(0);
    expect(res.packets).toHaveLength(0);
    expect(res.error).toBeUndefined();
  });

  it('survives garbage bytes with invalid preamble without throwing', () => {
    const garbage = Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]);
    const res = adapter.decode(garbage, '864210060000001');
    expect(res.packets).toHaveLength(0);
    expect(res.error).toContain('Invalid Teltonika preamble');
    expect(res.bytesConsumed).toBeGreaterThan(0);
  });

  it('computes standard CRC-16/IBM checksum deterministically', () => {
    expect(crc16Ibm(Buffer.from('123456789', 'ascii'))).toBe(0xbb3d);
  });
});
