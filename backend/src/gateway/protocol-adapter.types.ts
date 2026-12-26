export interface NormalizedTelemetryPacket {
  protocol: string;
  protocolVersion?: string;
  deviceImei: string;
  packetType: 'LOGIN' | 'POSITION' | 'HEARTBEAT' | 'ALARM';
  deviceTimestamp: Date;
  serverReceivedAt: Date;
  latitude?: number;
  longitude?: number;
  altitudeM?: number;
  speedKmh?: number;
  heading?: number;
  satellites?: number;
  accuracyM?: number;
  ignition?: boolean;
  motion?: boolean;
  batteryVoltage?: number;
  externalPowerV?: number;
  gsmSignal?: number;
  gpsValid?: boolean;
  alarm?: string;
  attributes: Record<string, string | number | boolean | null>;
  packetId?: string;
}

export interface DecodedFrameResult {
  packets: NormalizedTelemetryPacket[];
  ack?: Buffer;
  bytesConsumed: number;
  identifiedImei?: string;
  error?: string;
}

export interface ProtocolAdapter {
  readonly name: string;
  readonly transport: 'TCP' | 'UDP' | 'HTTP';
  readonly defaultPort: number;
  readonly supportedModels: readonly string[];
  /** Attempts to decode one or more frames from the front of a stream buffer. */
  decode(buffer: Buffer, sessionImei?: string | null): DecodedFrameResult;
}

/**
 * CRC-16/IBM (ARC) used by Teltonika Codec 8 and Codec 8E AVL data packets.
 * Polynomial 0xA001 (reflected 0x8005), initial value 0x0000.
 */
export function crc16Ibm(buf: Buffer): number {
  let crc = 0x0000;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      if ((crc & 1) !== 0) {
        crc = (crc >>> 1) ^ 0xa001;
      } else {
        crc >>>= 1;
      }
    }
  }
  return crc & 0xffff;
}

/**
 * CRC-ITU (X.25 / CCITT reflected) used by Concox GT06 / JM-LL01 framing.
 * Polynomial 0x8408, initial value 0xFFFF, final XOR 0xFFFF.
 */
export function crc16Itu(buf: Buffer): number {
  let crc = 0xffff;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      if ((crc & 1) !== 0) {
        crc = (crc >>> 1) ^ 0x8408;
      } else {
        crc >>>= 1;
      }
    }
  }
  return (~crc) & 0xffff;
}

/**
 * Helper to encode a Teltonika AVL packet with valid preamble, length, and CRC-16/IBM
 * for automated tests and the local development GPS simulator.
 */
export function buildTeltonikaCodec8Frame(params: {
  lat: number;
  lon: number;
  speedKmh: number;
  heading?: number;
  altitudeM?: number;
  satellites?: number;
  timestampMs?: number;
  ignition?: boolean;
  externalPowerMv?: number;
  batteryMv?: number;
}): Buffer {
  const ts = BigInt(params.timestampMs ?? Date.now());
  const lonInt = Math.round(params.lon * 1e7);
  const latInt = Math.round(params.lat * 1e7);
  const io1: Array<[number, number]> = [[239, params.ignition ? 1 : 0], [240, params.speedKmh > 3 ? 1 : 0]];
  const io2: Array<[number, number]> = [];
  if (params.externalPowerMv !== undefined) io2.push([66, params.externalPowerMv]);
  if (params.batteryMv !== undefined) io2.push([67, params.batteryMv]);

  const dataLen = 1 + 1 + (8 + 1 + 4 + 4 + 2 + 2 + 1 + 2) + (1 + 1 + 1 + io1.length * 2 + 1 + io2.length * 3 + 1 + 1) + 1;
  const body = Buffer.alloc(dataLen);
  let off = 0;
  body.writeUInt8(0x08, off++); // Codec 8
  body.writeUInt8(0x01, off++); // Number of records
  body.writeBigUInt64BE(ts, off); off += 8;
  body.writeUInt8(0x00, off++); // Priority
  body.writeInt32BE(lonInt, off); off += 4;
  body.writeInt32BE(latInt, off); off += 4;
  body.writeInt16BE(Math.round(params.altitudeM ?? 20), off); off += 2;
  body.writeUInt16BE(Math.round(params.heading ?? 0), off); off += 2;
  body.writeUInt8(params.satellites ?? 9, off++);
  body.writeUInt16BE(Math.round(params.speedKmh), off); off += 2;
  body.writeUInt8(239, off++); // Event IO ID
  body.writeUInt8(io1.length + io2.length, off++); // Total IO count
  body.writeUInt8(io1.length, off++);
  for (const [id, val] of io1) {
    body.writeUInt8(id, off++);
    body.writeUInt8(val, off++);
  }
  body.writeUInt8(io2.length, off++);
  for (const [id, val] of io2) {
    body.writeUInt8(id, off++);
    body.writeUInt16BE(val, off); off += 2;
  }
  body.writeUInt8(0x00, off++); // 4-byte IO count
  body.writeUInt8(0x00, off++); // 8-byte IO count
  body.writeUInt8(0x01, off++); // Trailing record count

  const frame = Buffer.alloc(4 + 4 + body.length + 4);
  frame.writeUInt32BE(0x00000000, 0);
  frame.writeUInt32BE(body.length, 4);
  body.copy(frame, 8);
  const crc = crc16Ibm(body);
  frame.writeUInt32BE(crc, 8 + body.length);
  return frame;
}

export function buildTeltonikaImeiPacket(imei: string): Buffer {
  const ascii = Buffer.from(imei, 'ascii');
  const buf = Buffer.alloc(2 + ascii.length);
  buf.writeUInt16BE(ascii.length, 0);
  ascii.copy(buf, 2);
  return buf;
}
