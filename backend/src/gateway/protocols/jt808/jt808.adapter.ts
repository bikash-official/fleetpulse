import type {
  DecodedFrameResult,
  NormalizedTelemetryPacket,
  ProtocolAdapter,
} from '../../protocol-adapter.types.js';

const MAX_FRAME_BYTES = 65_536;
const BEIJING_OFFSET_MS = 8 * 3_600_000; // JT/T 808 BCD timestamps are UTC+8 per spec

/** Computes JT/T 808 single-byte XOR checksum across unescaped header + body. */
export function jt808Checksum(payload: Buffer): number {
  let xor = 0;
  for (const byte of payload) {
    xor ^= byte;
  }
  return xor & 0xff;
}

/** Escapes 0x7d -> 0x7d 0x01 and 0x7e -> 0x7d 0x02 for JT/T 808 wire framing. */
export function escapeJt808(raw: Buffer): Buffer {
  const out: number[] = [];
  for (const byte of raw) {
    if (byte === 0x7e) {
      out.push(0x7d, 0x02);
    } else if (byte === 0x7d) {
      out.push(0x7d, 0x01);
    } else {
      out.push(byte);
    }
  }
  return Buffer.from(out);
}

/** Unescapes 0x7d 0x02 -> 0x7e and 0x7d 0x01 -> 0x7d; returns null on invalid escape. */
export function unescapeJt808(escaped: Buffer): Buffer | null {
  const out: number[] = [];
  for (let i = 0; i < escaped.length; i++) {
    const b = escaped[i];
    if (b === 0x7d) {
      if (i + 1 >= escaped.length) return null;
      const next = escaped[++i];
      if (next === 0x01) out.push(0x7d);
      else if (next === 0x02) out.push(0x7e);
      else return null;
    } else {
      out.push(b);
    }
  }
  return Buffer.from(out);
}

function bcdToDigits(buf: Buffer): string {
  return buf.toString('hex').replace(/^0+/, '') || '0';
}

function digitsToBcd(digits: string, byteLen: number): Buffer {
  const clean = digits.replace(/\D/g, '').padStart(byteLen * 2, '0').slice(-byteLen * 2);
  return Buffer.from(clean, 'hex');
}

function parseBcdTimestampUtc(buf: Buffer, offset: number): Date | null {
  if (buf.length < offset + 6) return null;
  const parts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const b = buf[offset + i];
    const hi = (b >> 4) & 0x0f;
    const lo = b & 0x0f;
    if (hi > 9 || lo > 9) return null;
    parts.push(hi * 10 + lo);
  }
  const [yy, mo, dd, hh, mi, ss] = parts;
  if (mo < 1 || mo > 12 || dd < 1 || dd > 31 || hh > 23 || mi > 59 || ss > 59) return null;
  const beijingMs = Date.UTC(2000 + yy, mo - 1, dd, hh, mi, ss);
  return new Date(beijingMs - BEIJING_OFFSET_MS);
}

function formatBcdTimestampBeijing(date: Date): Buffer {
  const bj = new Date(date.getTime() + BEIJING_OFFSET_MS);
  const vals = [
    bj.getUTCFullYear() % 100,
    bj.getUTCMonth() + 1,
    bj.getUTCDate(),
    bj.getUTCHours(),
    bj.getUTCMinutes(),
    bj.getUTCSeconds(),
  ];
  return Buffer.from(vals.map((v) => ((Math.floor(v / 10) & 0x0f) << 4) | (v % 10)));
}

function decodeAlarmLabel(alarmFlags: number): string | undefined {
  const labels: string[] = [];
  if ((alarmFlags & 0x00000001) !== 0) labels.push('SOS');
  if ((alarmFlags & 0x00000002) !== 0) labels.push('OVERSPEED');
  if ((alarmFlags & 0x00000004) !== 0) labels.push('FATIGUE');
  if ((alarmFlags & 0x00000080) !== 0) labels.push('LOW_POWER');
  if ((alarmFlags & 0x00000100) !== 0) labels.push('POWER_CUT');
  if ((alarmFlags & 0x20000000) !== 0) labels.push('COLLISION');
  if ((alarmFlags & 0x40000000) !== 0) labels.push('ROLLOVER');
  if (labels.length > 0) return labels.join(',');
  return alarmFlags !== 0 ? `ALARM_0x${(alarmFlags >>> 0).toString(16)}` : undefined;
}

/** Wraps an unescaped JT/T 808 header + body in 0x7e ... checksum ... 0x7e. */
export function encodeJt808Frame(params: {
  msgId: number;
  phone: string;
  body: Buffer;
  seq?: number;
  is2019?: boolean;
}): Buffer {
  const is2019 = Boolean(params.is2019);
  const seq = (params.seq ?? 1) & 0xffff;
  const bodyLen = params.body.length & 0x03ff;
  const props = bodyLen | (is2019 ? 0x4000 : 0x0000);
  const phoneBcd = digitsToBcd(params.phone, is2019 ? 10 : 6);
  const headerLen = is2019 ? 17 : 12;
  const header = Buffer.alloc(headerLen);
  header.writeUInt16BE(params.msgId & 0xffff, 0);
  header.writeUInt16BE(props, 2);
  if (is2019) {
    header.writeUInt8(1, 4); // protocol version 2019
    phoneBcd.copy(header, 5);
    header.writeUInt16BE(seq, 15);
  } else {
    phoneBcd.copy(header, 4);
    header.writeUInt16BE(seq, 10);
  }
  const raw = Buffer.concat([header, params.body]);
  const chk = Buffer.from([jt808Checksum(raw)]);
  const escaped = escapeJt808(Buffer.concat([raw, chk]));
  return Buffer.concat([Buffer.from([0x7e]), escaped, Buffer.from([0x7e])]);
}

/** Builds platform general response (0x8001). */
export function buildJt808GeneralResponse(params: {
  phoneBcd: Buffer;
  respSeq: number;
  ackSeq: number;
  ackMsgId: number;
  result?: number;
  is2019?: boolean;
}): Buffer {
  const body = Buffer.alloc(5);
  body.writeUInt16BE(params.ackSeq & 0xffff, 0);
  body.writeUInt16BE(params.ackMsgId & 0xffff, 2);
  body.writeUInt8((params.result ?? 0) & 0xff, 4);
  return encodeJt808Frame({
    msgId: 0x8001,
    phone: bcdToDigits(params.phoneBcd),
    body,
    seq: params.respSeq,
    is2019: params.is2019,
  });
}

/** Builds platform terminal registration response (0x8100). */
export function buildJt808RegisterResponse(params: {
  phoneBcd: Buffer;
  respSeq: number;
  ackSeq: number;
  result?: number;
  authCode?: string;
  is2019?: boolean;
}): Buffer {
  const authBuf = Buffer.from(params.authCode ?? 'FP01', 'ascii');
  const body = Buffer.alloc(3 + authBuf.length);
  body.writeUInt16BE(params.ackSeq & 0xffff, 0);
  body.writeUInt8((params.result ?? 0) & 0xff, 2);
  authBuf.copy(body, 3);
  return encodeJt808Frame({
    msgId: 0x8100,
    phone: bcdToDigits(params.phoneBcd),
    body,
    seq: params.respSeq,
    is2019: params.is2019,
  });
}

function parseLocationBody(
  body: Buffer,
  imei: string,
  protocol: string,
  protocolVersion: string,
  msgSeq: number,
  forceAlarm: boolean,
): NormalizedTelemetryPacket | { error: string } {
  if (body.length < 28) {
    return { error: `JT808 location body too short: ${body.length}` };
  }
  const alarmFlags = body.readUInt32BE(0);
  const statusFlags = body.readUInt32BE(4);
  const ignition = (statusFlags & 0x00000001) !== 0;
  const gpsValid = (statusFlags & 0x00000002) !== 0;
  const isSouth = (statusFlags & 0x00000004) !== 0;
  const isWest = (statusFlags & 0x00000008) !== 0;

  const rawLat = body.readUInt32BE(8);
  const rawLon = body.readUInt32BE(12);
  const lat = Number(((rawLat / 1_000_000) * (isSouth ? -1 : 1)).toFixed(6));
  const lon = Number(((rawLon / 1_000_000) * (isWest ? -1 : 1)).toFixed(6));
  const altitudeM = body.readInt16BE(16);
  const speedKmh = Number((body.readUInt16BE(18) / 10).toFixed(1));
  const heading = body.readUInt16BE(20);
  const ts = parseBcdTimestampUtc(body, 22);
  if (!ts) {
    return { error: 'Invalid JT808 BCD timestamp in location packet' };
  }

  const attributes: Record<string, string | number | boolean | null> = {
    msgSeq,
    alarmFlags: alarmFlags >>> 0,
    statusFlags: statusFlags >>> 0,
  };
  let gsmSignal: number | undefined;
  let satellites: number | undefined;

  // Parse TLV additional information items starting at offset 28
  let off = 28;
  while (off + 2 <= body.length) {
    const infoId = body.readUInt8(off);
    const infoLen = body.readUInt8(off + 1);
    off += 2;
    if (off + infoLen > body.length) break;
    const val = body.subarray(off, off + infoLen);
    off += infoLen;

    if (infoId === 0x01 && infoLen === 4) {
      attributes.odometerKm = Number((val.readUInt32BE(0) / 10).toFixed(1));
    } else if (infoId === 0x02 && infoLen === 2) {
      attributes.fuelLiters = Number((val.readUInt16BE(0) / 10).toFixed(1));
    } else if (infoId === 0x03 && infoLen === 2) {
      attributes.tachographSpeedKmh = Number((val.readUInt16BE(0) / 10).toFixed(1));
    } else if (infoId === 0x30 && infoLen === 1) {
      gsmSignal = val.readUInt8(0);
    } else if (infoId === 0x31 && infoLen === 1) {
      satellites = val.readUInt8(0);
    }
  }

  const alarm = decodeAlarmLabel(alarmFlags) ?? (forceAlarm ? 'EXTENDED_ALARM' : undefined);
  return {
    protocol,
    protocolVersion,
    deviceImei: imei,
    packetType: alarm ? 'ALARM' : 'POSITION',
    deviceTimestamp: ts,
    serverReceivedAt: new Date(),
    latitude: lat,
    longitude: lon,
    altitudeM,
    speedKmh,
    heading,
    satellites,
    gsmSignal,
    ignition,
    motion: speedKmh > 3,
    gpsValid,
    alarm,
    attributes,
    packetId: `${imei}:${ts.getTime()}:${msgSeq}`,
  };
}

/**
 * Native binary TCP adapter for standard JT/T 808 (2013 & 2019) terminals.
 * Supports 0x7e...0x7e framing, 0x7d escaping, XOR checksum verification,
 * 0x0100 registration (0x8100 ACK), 0x0102 auth, 0x0002 heartbeat,
 * 0x0001 terminal general ACK, 0x0200 location, and 0x0212 alarm reports (0x8001 ACK).
 *
 * Note: Naturelink NL01/NL02 remain marked UNVERIFIED_ON_BENCH / PENDING_PROTOCOL_CONFIRMATION
 * until official Naturelink Protocol documentation or raw TCP hex captures confirm framing.
 */
export class Jt808Adapter implements ProtocolAdapter {
  readonly name = 'jt808';
  readonly aliases = ['huabao', 'jt/t808'] as const;
  readonly transport = 'TCP' as const;
  readonly defaultPort = 5015;
  readonly supportedModels = ['JT/T 808-2013', 'JT/T 808-2019', 'NL01 (UNVERIFIED)', 'NL02 (UNVERIFIED)'] as const;

  decode(buffer: Buffer, sessionImei?: string | null): DecodedFrameResult {
    if (buffer.length < 2) {
      return { packets: [], bytesConsumed: 0 };
    }

    // Discard stray bytes prior to leading 0x7e delimiter
    const startIdx = buffer.indexOf(0x7e);
    if (startIdx === -1) {
      return {
        packets: [],
        bytesConsumed: buffer.length,
        error: 'No JT808 0x7e frame delimiter found',
      };
    }
    if (startIdx > 0) {
      return {
        packets: [],
        bytesConsumed: startIdx,
        error: `Discarded ${startIdx} stray byte(s) before JT808 delimiter`,
      };
    }

    const endIdx = buffer.indexOf(0x7e, 1);
    if (endIdx === -1) {
      if (buffer.length > MAX_FRAME_BYTES) {
        return { packets: [], bytesConsumed: buffer.length, error: 'JT808 frame exceeded max buffer size' };
      }
      return { packets: [], bytesConsumed: 0 }; // partial TCP frame
    }

    // Consecutive 0x7e 0x7e delimiters — skip the first delimiter to realign
    if (endIdx === 1) {
      return { packets: [], bytesConsumed: 1 };
    }

    const totalConsumed = endIdx + 1;
    const escaped = buffer.subarray(1, endIdx);
    const unescaped = unescapeJt808(escaped);
    if (!unescaped || unescaped.length < 13) {
      return {
        packets: [],
        bytesConsumed: totalConsumed,
        error: 'Invalid JT808 escaping or frame too short',
      };
    }

    const content = unescaped.subarray(0, unescaped.length - 1);
    const receivedChk = unescaped.readUInt8(unescaped.length - 1);
    const computedChk = jt808Checksum(content);
    if (receivedChk !== computedChk) {
      return {
        packets: [],
        bytesConsumed: totalConsumed,
        error: `JT808 XOR checksum mismatch: received=0x${receivedChk.toString(16)} computed=0x${computedChk.toString(16)}`,
      };
    }

    const msgId = content.readUInt16BE(0);
    const bodyProps = content.readUInt16BE(2);
    const bodyLen = bodyProps & 0x03ff;
    const hasSubPkg = (bodyProps & 0x2000) !== 0;
    const is2019 = (bodyProps & 0x4000) !== 0;

    const headerBase = is2019 ? 17 : 12;
    const headerLen = headerBase + (hasSubPkg ? 4 : 0);
    if (content.length < headerLen) {
      return { packets: [], bytesConsumed: totalConsumed, error: 'JT808 header truncated' };
    }

    const phoneBcd = is2019 ? content.subarray(5, 15) : content.subarray(4, 10);
    const msgSeq = is2019 ? content.readUInt16BE(15) : content.readUInt16BE(10);
    const phoneDigits = bcdToDigits(phoneBcd);
    const imei = phoneDigits !== '0' ? phoneDigits : (sessionImei ?? 'UNKNOWN');
    const body = content.subarray(headerLen, Math.min(content.length, headerLen + bodyLen));
    const verLabel = is2019 ? 'JT808_2019' : 'JT808_2013';

    // 0x0100: Terminal Registration (Login)
    if (msgId === 0x0100) {
      const attrs: Record<string, string | number | boolean | null> = { msgSeq, version: verLabel };
      if (body.length >= 37) {
        attrs.manufacturerId = body.subarray(4, is2019 ? 15 : 9).toString('ascii').replace(/\0/g, '').trim() || null;
      }
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `${verLabel}_0x0100`,
            deviceImei: imei,
            packetType: 'LOGIN',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            attributes: attrs,
          },
        ],
        ack: buildJt808RegisterResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, result: 0, authCode: 'FP01', is2019 }),
        bytesConsumed: totalConsumed,
        identifiedImei: imei,
      };
    }

    // 0x0102: Terminal Authentication
    if (msgId === 0x0102) {
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `${verLabel}_0x0102`,
            deviceImei: imei,
            packetType: 'LOGIN',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            attributes: { msgSeq, authenticated: true },
          },
        ],
        ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 0, is2019 }),
        bytesConsumed: totalConsumed,
        identifiedImei: imei,
      };
    }

    // 0x0002: Terminal Heartbeat
    if (msgId === 0x0002) {
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `${verLabel}_0x0002`,
            deviceImei: imei,
            packetType: 'HEARTBEAT',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            attributes: { msgSeq },
          },
        ],
        ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 0, is2019 }),
        bytesConsumed: totalConsumed,
      };
    }

    // 0x0001: Terminal General Response
    if (msgId === 0x0001 && body.length >= 5) {
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `${verLabel}_0x0001`,
            deviceImei: imei,
            packetType: 'HEARTBEAT',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            attributes: {
              ackSeq: body.readUInt16BE(0),
              ackMsgId: `0x${body.readUInt16BE(2).toString(16)}`,
              result: body.readUInt8(4),
            },
          },
        ],
        bytesConsumed: totalConsumed,
      };
    }

    // 0x0200: Location Information Report
    if (msgId === 0x0200) {
      const parsed = parseLocationBody(body, imei, this.name, `${verLabel}_0x0200`, msgSeq, false);
      if ('error' in parsed) {
        return { packets: [], bytesConsumed: totalConsumed, error: parsed.error };
      }
      return {
        packets: [parsed],
        ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 0, is2019 }),
        bytesConsumed: totalConsumed,
      };
    }

    // 0x0212: Extended Alarm Report (with embedded 0x0200 block when >=28 bytes, else event-only)
    if (msgId === 0x0212) {
      if (body.length >= 28) {
        const parsed = parseLocationBody(body, imei, this.name, `${verLabel}_0x0212`, msgSeq, true);
        if (!('error' in parsed)) {
          return {
            packets: [parsed],
            ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 0, is2019 }),
            bytesConsumed: totalConsumed,
          };
        }
      }
      const eventCode = body.length > 0 ? body.readUInt8(0) : 0;
      return {
        packets: [
          {
            protocol: this.name,
            protocolVersion: `${verLabel}_0x0212`,
            deviceImei: imei,
            packetType: 'ALARM',
            deviceTimestamp: new Date(),
            serverReceivedAt: new Date(),
            gpsValid: false,
            alarm: `EVENT_0x${eventCode.toString(16)}`,
            attributes: { msgSeq, eventCode, payloadHex: body.toString('hex') },
          },
        ],
        ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 0, is2019 }),
        bytesConsumed: totalConsumed,
      };
    }

    return {
      packets: [],
      ack: buildJt808GeneralResponse({ phoneBcd, respSeq: msgSeq, ackSeq: msgSeq, ackMsgId: msgId, result: 3, is2019 }),
      bytesConsumed: totalConsumed,
      error: `Unhandled JT808 msgId 0x${msgId.toString(16).padStart(4, '0')}`,
    };
  }
}

/** Helper to construct valid JT/T 808 0x0100 registration frames for tests/simulators. */
export function buildJt808RegisterFrame(phone: string, seq = 1, is2019 = false): Buffer {
  const body = Buffer.alloc(is2019 ? 43 : 37);
  body.writeUInt16BE(0x0001, 0);
  body.writeUInt16BE(0x0002, 2);
  Buffer.from('FPLSE').copy(body, 4);
  return encodeJt808Frame({ msgId: 0x0100, phone, body, seq, is2019 });
}

/** Helper to construct valid JT/T 808 0x0002 heartbeat frames for tests/simulators. */
export function buildJt808HeartbeatFrame(phone: string, seq = 2, is2019 = false): Buffer {
  return encodeJt808Frame({ msgId: 0x0002, phone, body: Buffer.alloc(0), seq, is2019 });
}

/** Helper to construct valid JT/T 808 0x0200 location frames for tests/simulators. */
export function buildJt808LocationFrame(params: {
  phone: string;
  lat: number;
  lon: number;
  speedKmh: number;
  heading?: number;
  altitudeM?: number;
  ignition?: boolean;
  alarmFlags?: number;
  ts?: Date;
  seq?: number;
  is2019?: boolean;
  extraTlv?: Buffer;
  msgId?: number;
}): Buffer {
  const base = Buffer.alloc(28);
  base.writeUInt32BE((params.alarmFlags ?? 0) >>> 0, 0);
  let status = 0x00000002; // GPS valid
  if (params.ignition !== false) status |= 0x00000001;
  if (params.lat < 0) status |= 0x00000004;
  if (params.lon < 0) status |= 0x00000008;
  base.writeUInt32BE(status >>> 0, 4);
  base.writeUInt32BE(Math.round(Math.abs(params.lat) * 1_000_000), 8);
  base.writeUInt32BE(Math.round(Math.abs(params.lon) * 1_000_000), 12);
  base.writeInt16BE(Math.round(params.altitudeM ?? 20), 16);
  base.writeUInt16BE(Math.round(params.speedKmh * 10), 18);
  base.writeUInt16BE(Math.round(params.heading ?? 0), 20);
  formatBcdTimestampBeijing(params.ts ?? new Date()).copy(base, 22);
  const body = params.extraTlv ? Buffer.concat([base, params.extraTlv]) : base;
  return encodeJt808Frame({
    msgId: params.msgId ?? 0x0200,
    phone: params.phone,
    body,
    seq: params.seq ?? 3,
    is2019: params.is2019,
  });
}
