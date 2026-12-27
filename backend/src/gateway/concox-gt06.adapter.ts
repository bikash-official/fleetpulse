import {
  crc16Itu,
  type DecodedFrameResult,
  type ProtocolAdapter,
} from './protocol-adapter.types.js';

function buildGt06Ack(protocolNumber: number, serial: number): Buffer {
  const frame = Buffer.alloc(10);
  frame.writeUInt16BE(0x7878, 0);
  frame.writeUInt8(0x05, 2); // length
  frame.writeUInt8(protocolNumber, 3);
  frame.writeUInt16BE(serial, 4);
  const crc = crc16Itu(frame.subarray(2, 6));
  frame.writeUInt16BE(crc, 6);
  frame.writeUInt16BE(0x0d0a, 8);
  return frame;
}

/**
 * Binary TCP protocol adapter for Concox GT06 / JM-LL01 trackers.
 * Supports 0x7878 / 0x7979 framing, CRC-ITU verification, 0x01 Login (BCD IMEI),
 * 0x12 / 0x22 GPS Location, and 0x13 Heartbeat status packets.
 */
export class ConcoxGt06Adapter implements ProtocolAdapter {
  readonly name = 'gt06';
  readonly aliases = ['concox'] as const;
  readonly transport = 'TCP' as const;
  readonly defaultPort = 5023;
  readonly supportedModels = ['GT06', 'JM-LL01', 'CRX1', 'JV200'] as const;

  decode(buffer: Buffer, sessionImei?: string | null): DecodedFrameResult {
    if (buffer.length < 5) {
      return { packets: [], bytesConsumed: 0 };
    }

    const header = buffer.readUInt16BE(0);
    if (header !== 0x7878 && header !== 0x7979) {
      return {
        packets: [],
        bytesConsumed: 1,
        error: `Invalid Concox start bytes: 0x${header.toString(16)}`,
      };
    }

    const isLong = header === 0x7979;
    const lenFieldBytes = isLong ? 2 : 1;
    const length = isLong ? buffer.readUInt16BE(2) : buffer.readUInt8(2);
    const totalLen = 2 + lenFieldBytes + length + 2; // stop bytes 0x0D0A
    if (buffer.length < totalLen) {
      return { packets: [], bytesConsumed: 0 };
    }

    const stop = buffer.readUInt16BE(totalLen - 2);
    if (stop !== 0x0d0a) {
      return { packets: [], bytesConsumed: totalLen, error: `Invalid Concox stop bytes: 0x${stop.toString(16)}` };
    }

    const crcStart = 2;
    const crcEnd = totalLen - 4;
    const computedCrc = crc16Itu(buffer.subarray(crcStart, crcEnd));
    const receivedCrc = buffer.readUInt16BE(crcEnd);
    if (computedCrc !== receivedCrc) {
      return {
        packets: [],
        bytesConsumed: totalLen,
        error: `Concox CRC-ITU mismatch: received=0x${receivedCrc.toString(16)} computed=0x${computedCrc.toString(16)}`,
      };
    }

    const protoIdx = 2 + lenFieldBytes;
    const protocolNumber = buffer.readUInt8(protoIdx);
    const serial = buffer.readUInt16BE(crcEnd - 2);
    const body = buffer.subarray(protoIdx + 1, crcEnd - 2);

    // 0x01 Login packet (8-byte BCD IMEI)
    if (protocolNumber === 0x01 && body.length >= 8) {
      const hex = body.subarray(0, 8).toString('hex').replace(/^0/, '');
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: 'GT06_0x01',
            deviceImei: hex,
            packetType: 'LOGIN',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            attributes: { serial },
          },
        ],
        ack: buildGt06Ack(0x01, serial),
        bytesConsumed: totalLen,
        identifiedImei: hex,
      };
    }

    // 0x13 Heartbeat status packet
    if (protocolNumber === 0x13) {
      const termInfo = body.length > 0 ? body.readUInt8(0) : 0;
      const voltageLvl = body.length > 1 ? body.readUInt8(1) : null;
      const gsmLvl = body.length > 2 ? body.readUInt8(2) : null;
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: 'GT06_0x13',
            deviceImei: sessionImei ?? 'UNKNOWN',
            packetType: 'HEARTBEAT',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            ignition: (termInfo & 0x02) !== 0,
            gsmSignal: gsmLvl ?? undefined,
            attributes: { serial, voltageLevel: voltageLvl, termInfo },
          },
        ],
        ack: buildGt06Ack(0x13, serial),
        bytesConsumed: totalLen,
      };
    }

    // 0x12 / 0x22 Location packet
    if ((protocolNumber === 0x12 || protocolNumber === 0x22) && body.length >= 18) {
      const year = 2000 + body.readUInt8(0);
      const month = body.readUInt8(1) - 1;
      const day = body.readUInt8(2);
      const hour = body.readUInt8(3);
      const min = body.readUInt8(4);
      const sec = body.readUInt8(5);
      const ts = new Date(Date.UTC(year, month, day, hour, min, sec));

      const satInfo = body.readUInt8(6);
      const satellites = satInfo & 0x0f;
      const rawLat = body.readUInt32BE(7);
      const rawLon = body.readUInt32BE(11);
      const speedKmh = body.readUInt8(15);
      const courseStatus = body.readUInt16BE(16);

      const gpsValid = (courseStatus & 0x1000) !== 0;
      const isEast = (courseStatus & 0x0800) === 0;
      const isNorth = (courseStatus & 0x0400) !== 0;
      const heading = courseStatus & 0x03ff;

      const lat = (rawLat / 1_800_000) * (isNorth ? 1 : -1);
      const lon = (rawLon / 1_800_000) * (isEast ? 1 : -1);

      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `GT06_0x${protocolNumber.toString(16)}`,
            deviceImei: sessionImei ?? 'UNKNOWN',
            packetType: 'POSITION',
            deviceTimestamp: ts,
            serverReceivedAt: new Date(),
            latitude: Number(lat.toFixed(6)),
            longitude: Number(lon.toFixed(6)),
            speedKmh,
            heading,
            satellites,
            gpsValid,
            motion: speedKmh > 3,
            attributes: { serial },
            packetId: `${sessionImei ?? 'UNKNOWN'}:${ts.getTime()}:${serial}`,
          },
        ],
        bytesConsumed: totalLen,
      };
    }

    return { packets: [], bytesConsumed: totalLen, error: `Unhandled GT06 protocol 0x${protocolNumber.toString(16)}` };
  }
}

export function buildConcoxGt06LoginFrame(imei15: string, serial = 1): Buffer {
  const padded = imei15.padStart(16, '0');
  const bcd = Buffer.from(padded, 'hex');
  const payload = Buffer.alloc(1 + 1 + 8 + 2);
  payload.writeUInt8(0x0d, 0); // length
  payload.writeUInt8(0x01, 1); // login
  bcd.copy(payload, 2);
  payload.writeUInt16BE(serial, 10);
  const crc = crc16Itu(payload);
  const frame = Buffer.alloc(2 + payload.length + 4);
  frame.writeUInt16BE(0x7878, 0);
  payload.copy(frame, 2);
  frame.writeUInt16BE(crc, 2 + payload.length);
  frame.writeUInt16BE(0x0d0a, 4 + payload.length);
  return frame;
}

export function buildConcoxGt06LocationFrame(params: {
  lat: number;
  lon: number;
  speedKmh: number;
  heading?: number;
  satellites?: number;
  ts?: Date;
  serial?: number;
}): Buffer {
  const ts = params.ts ?? new Date();
  const serial = params.serial ?? 2;
  const body = Buffer.alloc(18);
  body.writeUInt8(ts.getUTCFullYear() - 2000, 0);
  body.writeUInt8(ts.getUTCMonth() + 1, 1);
  body.writeUInt8(ts.getUTCDate(), 2);
  body.writeUInt8(ts.getUTCHours(), 3);
  body.writeUInt8(ts.getUTCMinutes(), 4);
  body.writeUInt8(ts.getUTCSeconds(), 5);
  body.writeUInt8(0xc0 | Math.min(15, params.satellites ?? 8), 6);
  body.writeUInt32BE(Math.round(Math.abs(params.lat) * 1_800_000), 7);
  body.writeUInt32BE(Math.round(Math.abs(params.lon) * 1_800_000), 11);
  body.writeUInt8(Math.round(params.speedKmh), 15);
  let flags = 0x1000 | ((params.heading ?? 0) & 0x03ff); // GPS fixed
  if (params.lat >= 0) flags |= 0x0400; // North
  if (params.lon < 0) flags |= 0x0800; // West
  body.writeUInt16BE(flags, 16);

  const payload = Buffer.alloc(1 + 1 + body.length + 2);
  payload.writeUInt8(payload.length - 1 + 2, 0);
  payload.writeUInt8(0x22, 1);
  body.copy(payload, 2);
  payload.writeUInt16BE(serial, 2 + body.length);
  const crc = crc16Itu(payload);
  const frame = Buffer.alloc(2 + payload.length + 4);
  frame.writeUInt16BE(0x7878, 0);
  payload.copy(frame, 2);
  frame.writeUInt16BE(crc, 2 + payload.length);
  frame.writeUInt16BE(0x0d0a, 4 + payload.length);
  return frame;
}
