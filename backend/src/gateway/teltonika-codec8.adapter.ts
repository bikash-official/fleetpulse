import {
  crc16Ibm,
  type DecodedFrameResult,
  type NormalizedTelemetryPacket,
  type ProtocolAdapter,
} from './protocol-adapter.types.js';

const MAX_FRAME_BYTES = 65_536;

/**
 * Binary TCP protocol adapter for Teltonika Codec 8 (0x08) and Codec 8E (0x8E).
 * Handles IMEI length-prefixed handshake, partial stream buffering, IO element
 * extraction (ignition, external voltage, battery voltage, GSM, motion),
 * CRC-16/IBM verification, and 4-byte record count acknowledgement.
 */
export class TeltonikaCodec8Adapter implements ProtocolAdapter {
  readonly name = 'teltonika';
  readonly transport = 'TCP' as const;
  readonly defaultPort = 5027;
  readonly supportedModels = ['FMB920', 'FMB140', 'FMC130', 'FMB965', 'FMC650'] as const;

  decode(buffer: Buffer, sessionImei?: string | null): DecodedFrameResult {
    if (buffer.length < 2) {
      return { packets: [], bytesConsumed: 0 };
    }

    // 1. IMEI handshake packet when socket is not yet identified
    if (!sessionImei) {
      const imeiLen = buffer.readUInt16BE(0);
      if (imeiLen >= 14 && imeiLen <= 17) {
        if (buffer.length < 2 + imeiLen) {
          return { packets: [], bytesConsumed: 0 };
        }
        const imei = buffer.subarray(2, 2 + imeiLen).toString('ascii').trim();
        if (!/^\d{14,17}$/.test(imei)) {
          return {
            packets: [],
            ack: Buffer.from([0x00]),
            bytesConsumed: 2 + imeiLen,
            error: `Invalid Teltonika IMEI handshake: ${imei}`,
          };
        }
        return {
          packets: [
            {
              protocol: this.name,
              protocolVersion: 'IMEI_HANDSHAKE',
              deviceImei: imei,
              packetType: 'LOGIN',
              deviceTimestamp: new Date(),
              serverReceivedAt: new Date(),
              attributes: { handshake: true },
            },
          ],
          ack: Buffer.from([0x01]),
          bytesConsumed: 2 + imeiLen,
          identifiedImei: imei,
        };
      }
    }

    // 2. AVL Data Packet: [4B zero preamble][4B data len][data][4B CRC-16/IBM]
    if (buffer.length < 12) {
      return { packets: [], bytesConsumed: 0 };
    }

    const preamble = buffer.readUInt32BE(0);
    if (preamble !== 0x00000000) {
      return {
        packets: [],
        bytesConsumed: Math.min(buffer.length, 4),
        error: `Invalid Teltonika preamble: 0x${preamble.toString(16)}`,
      };
    }

    const dataLen = buffer.readUInt32BE(4);
    if (dataLen < 4 || dataLen > MAX_FRAME_BYTES) {
      return {
        packets: [],
        bytesConsumed: Math.min(buffer.length, 8),
        error: `Invalid Teltonika data length: ${dataLen}`,
      };
    }

    const totalLen = 8 + dataLen + 4;
    if (buffer.length < totalLen) {
      // Partial TCP frame — keep buffered until remaining bytes arrive
      return { packets: [], bytesConsumed: 0 };
    }

    const payload = buffer.subarray(8, 8 + dataLen);
    const receivedCrc = buffer.readUInt32BE(8 + dataLen);
    const computedCrc = crc16Ibm(payload);
    if (receivedCrc !== computedCrc) {
      return {
        packets: [],
        bytesConsumed: totalLen,
        error: `CRC-16/IBM mismatch: received=0x${receivedCrc.toString(16)} computed=0x${computedCrc.toString(16)}`,
      };
    }

    const codecId = payload.readUInt8(0);
    if (codecId !== 0x08 && codecId !== 0x8e) {
      return {
        packets: [],
        bytesConsumed: totalLen,
        error: `Unsupported Teltonika codec ID: 0x${codecId.toString(16)}`,
      };
    }

    const isExtended = codecId === 0x8e;
    const recordCount = payload.readUInt8(1);
    const packets: NormalizedTelemetryPacket[] = [];
    const imei = sessionImei ?? 'UNKNOWN';
    let offset = 2;

    try {
      for (let i = 0; i < recordCount; i++) {
        const tsMs = Number(payload.readBigUInt64BE(offset));
        offset += 8;
        const priority = payload.readUInt8(offset++);
        const lon = payload.readInt32BE(offset) / 1e7;
        offset += 4;
        const lat = payload.readInt32BE(offset) / 1e7;
        offset += 4;
        const altitudeM = payload.readInt16BE(offset);
        offset += 2;
        const heading = payload.readUInt16BE(offset);
        offset += 2;
        const satellites = payload.readUInt8(offset++);
        const speedKmh = payload.readUInt16BE(offset);
        offset += 2;

        // IO elements (Codec 8 uses 1-byte ID/count; Codec 8E uses 2-byte ID/count)
        const ioAttrs: Record<string, string | number | boolean | null> = { priority };
        const readIdOrCount = () => {
          if (isExtended) {
            const v = payload.readUInt16BE(offset);
            offset += 2;
            return v;
          }
          return payload.readUInt8(offset++);
        };

        const eventIoId = readIdOrCount();
        ioAttrs.eventIoId = eventIoId;
        readIdOrCount(); // total IO count

        const n1 = readIdOrCount();
        for (let k = 0; k < n1; k++) {
          const id = readIdOrCount();
          ioAttrs[`io${id}`] = payload.readUInt8(offset++);
        }
        const n2 = readIdOrCount();
        for (let k = 0; k < n2; k++) {
          const id = readIdOrCount();
          ioAttrs[`io${id}`] = payload.readUInt16BE(offset);
          offset += 2;
        }
        const n4 = readIdOrCount();
        for (let k = 0; k < n4; k++) {
          const id = readIdOrCount();
          ioAttrs[`io${id}`] = payload.readUInt32BE(offset);
          offset += 4;
        }
        const n8 = readIdOrCount();
        for (let k = 0; k < n8; k++) {
          const id = readIdOrCount();
          ioAttrs[`io${id}`] = payload.readBigUInt64BE(offset).toString();
          offset += 8;
        }
        if (isExtended) {
          const nx = readIdOrCount();
          for (let k = 0; k < nx; k++) {
            const id = readIdOrCount();
            const len = payload.readUInt16BE(offset);
            offset += 2;
            ioAttrs[`io${id}`] = payload.subarray(offset, offset + len).toString('hex');
            offset += len;
          }
        }

        const extMv = typeof ioAttrs.io66 === 'number' ? ioAttrs.io66 : undefined;
        const battMv = typeof ioAttrs.io67 === 'number' ? ioAttrs.io67 : undefined;
        const ignition = ioAttrs.io239 === 1 ? true : ioAttrs.io239 === 0 ? false : undefined;
        const motion = ioAttrs.io240 === 1 ? true : ioAttrs.io240 === 0 ? false : speedKmh > 3;

        packets.push({
          protocol: this.name,
          protocolVersion: isExtended ? 'CODEC_8E' : 'CODEC_8',
          deviceImei: imei,
          packetType: 'POSITION',
          deviceTimestamp: new Date(tsMs),
          serverReceivedAt: new Date(),
          latitude: lat,
          longitude: lon,
          altitudeM,
          speedKmh,
          heading,
          satellites,
          ignition,
          motion,
          externalPowerV: extMv !== undefined ? Number((extMv / 1000).toFixed(2)) : undefined,
          batteryVoltage: battMv !== undefined ? Number((battMv / 1000).toFixed(2)) : undefined,
          gsmSignal: typeof ioAttrs.io21 === 'number' ? ioAttrs.io21 : undefined,
          gpsValid: satellites > 0 && !(lat === 0 && lon === 0),
          attributes: ioAttrs,
          packetId: `${imei}:${tsMs}:${i}`,
        });
      }
    } catch (err) {
      return {
        packets: [],
        bytesConsumed: totalLen,
        error: `Malformed Teltonika AVL record: ${err instanceof Error ? err.message : String(err)}`,
      };
    }

    const ack = Buffer.alloc(4);
    ack.writeUInt32BE(recordCount, 0);
    return {
      packets,
      ack,
      bytesConsumed: totalLen,
      identifiedImei: sessionImei ?? undefined,
    };
  }
}
