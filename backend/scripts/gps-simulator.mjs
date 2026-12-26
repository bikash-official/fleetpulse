#!/usr/bin/env node
/**
 * FleetPulse Development / CI GPS Device Simulator
 *
 * IMPORTANT: This simulator generates synthetic binary Teltonika Codec 8 TCP frames
 * and OsmAnd HTTP payloads for LOCAL DEVELOPMENT AND AUTOMATED TESTING ONLY.
 * Passing this simulator does NOT prove compatibility with physical GPS tracker
 * hardware, cellular carrier APNs, NAT timeouts, or production antenna quality.
 *
 * Usage:
 *   node scripts/gps-simulator.mjs --mode=osmand --imei=864210060000001 --points=3 --api=http://127.0.0.1:3011
 *   node scripts/gps-simulator.mjs --mode=teltonika --imei=864210060000001 --host=127.0.0.1 --port=6027 --points=3
 */

import net from 'node:net';

function parseArgs(argv) {
  const opts = {
    mode: 'osmand',
    imei: '864210060000001',
    host: '127.0.0.1',
    port: 6027,
    api: 'http://127.0.0.1:3011',
    token: process.env.GATEWAY_OSMAND_TOKEN ?? '',
    points: 3,
    intervalMs: 400,
    dryRun: false,
  };
  for (const arg of argv.slice(2)) {
    const [k, v] = arg.replace(/^--/, '').split('=');
    if (k === 'mode') opts.mode = v;
    else if (k === 'imei') opts.imei = v;
    else if (k === 'host') opts.host = v;
    else if (k === 'port') opts.port = Number(v);
    else if (k === 'api') opts.api = v;
    else if (k === 'token') opts.token = v;
    else if (k === 'points') opts.points = Math.max(1, Number(v));
    else if (k === 'intervalMs') opts.intervalMs = Math.max(0, Number(v));
    else if (k === 'dry-run') opts.dryRun = true;
  }
  return opts;
}

function crc16Ibm(buf) {
  let crc = 0x0000;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc & 1) !== 0 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
    }
  }
  return crc & 0xffff;
}

function buildImeiPacket(imei) {
  const ascii = Buffer.from(imei, 'ascii');
  const buf = Buffer.alloc(2 + ascii.length);
  buf.writeUInt16BE(ascii.length, 0);
  ascii.copy(buf, 2);
  return buf;
}

function buildTeltonikaFrame({ lat, lon, speedKmh, heading = 90, ignition = true, timestampMs = Date.now() }) {
  const ts = BigInt(timestampMs);
  const io1 = [[239, ignition ? 1 : 0], [240, speedKmh > 3 ? 1 : 0]];
  const io2 = [[66, 13800], [67, 4050]];
  const dataLen = 1 + 1 + 24 + (3 + io1.length * 2 + 1 + io2.length * 3 + 2) + 1;
  const body = Buffer.alloc(dataLen);
  let off = 0;
  body.writeUInt8(0x08, off++);
  body.writeUInt8(0x01, off++);
  body.writeBigUInt64BE(ts, off); off += 8;
  body.writeUInt8(0x00, off++);
  body.writeInt32BE(Math.round(lon * 1e7), off); off += 4;
  body.writeInt32BE(Math.round(lat * 1e7), off); off += 4;
  body.writeInt16BE(24, off); off += 2;
  body.writeUInt16BE(Math.round(heading), off); off += 2;
  body.writeUInt8(10, off++);
  body.writeUInt16BE(Math.round(speedKmh), off); off += 2;
  body.writeUInt8(239, off++);
  body.writeUInt8(io1.length + io2.length, off++);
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
  body.writeUInt8(0, off++);
  body.writeUInt8(0, off++);
  body.writeUInt8(1, off++);

  const frame = Buffer.alloc(8 + body.length + 4);
  frame.writeUInt32BE(0, 0);
  frame.writeUInt32BE(body.length, 4);
  body.copy(frame, 8);
  frame.writeUInt32BE(crc16Ibm(body), 8 + body.length);
  return frame;
}

// Synthetic Sydney CBD → Parramatta Road sample path
const BASE_LAT = -33.8688;
const BASE_LON = 151.2093;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function runOsmAnd(opts) {
  console.log(`[SIMULATOR ONLY] Sending ${opts.points} synthetic OsmAnd HTTP packet(s) for IMEI ${opts.imei} -> ${opts.api}/api/gateway/ingest/osmand`);
  for (let i = 0; i < opts.points; i++) {
    const lat = Number((BASE_LAT + i * 0.0012).toFixed(6));
    const lon = Number((BASE_LON - i * 0.0018).toFixed(6));
    const speedKnots = Number(((42 + i * 5) / 1.852).toFixed(2));
    const params = new URLSearchParams({
      id: opts.imei,
      lat: String(lat),
      lon: String(lon),
      speed: String(speedKnots),
      bearing: '275',
      altitude: '28',
      sat: '10',
      batt: '4.05',
      extBatt: '13.8',
      ignition: '1',
      timestamp: String(Math.floor(Date.now() / 1000)),
    });
    if (opts.dryRun) {
      console.log(`  [dry-run] POST /api/gateway/ingest/osmand?${params.toString()}`);
      continue;
    }
    const headers = opts.token ? { 'x-gateway-token': opts.token } : {};
    const res = await fetch(`${opts.api}/api/gateway/ingest/osmand?${params.toString()}`, {
      method: 'POST',
      headers,
    });
    const text = await res.text();
    console.log(`  [#${i + 1}] HTTP ${res.status}: ${text}`);
    if (i < opts.points - 1 && opts.intervalMs > 0) await sleep(opts.intervalMs);
  }
}

async function runTeltonika(opts) {
  console.log(`[SIMULATOR ONLY] Sending ${opts.points} synthetic Teltonika Codec 8 TCP frame(s) for IMEI ${opts.imei} -> ${opts.host}:${opts.port}`);
  if (opts.dryRun) {
    const imeiPkt = buildImeiPacket(opts.imei);
    const avlPkt = buildTeltonikaFrame({ lat: BASE_LAT, lon: BASE_LON, speedKmh: 54 });
    console.log(`  [dry-run] IMEI handshake (${imeiPkt.length}B): ${imeiPkt.toString('hex')}`);
    console.log(`  [dry-run] Codec 8 AVL (${avlPkt.length}B): ${avlPkt.toString('hex')}`);
    return;
  }

  await new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: opts.host, port: opts.port });
    let phase = 'handshake';
    let sent = 0;

    socket.on('connect', () => {
      socket.write(buildImeiPacket(opts.imei));
    });

    socket.on('data', async (ack) => {
      if (phase === 'handshake') {
        if (ack.readUInt8(0) !== 0x01) {
          socket.destroy();
          return reject(new Error(`Handshake rejected: ${ack.toString('hex')}`));
        }
        console.log('  [handshake] ACK 0x01 accepted');
        phase = 'avl';
      } else {
        console.log(`  [#${sent}] ACK records=${ack.readUInt32BE(0)}`);
      }

      if (sent >= opts.points) {
        socket.end();
        return resolve();
      }
      const frame = buildTeltonikaFrame({
        lat: BASE_LAT + sent * 0.0012,
        lon: BASE_LON - sent * 0.0018,
        speedKmh: 45 + sent * 5,
        heading: 270,
        ignition: true,
        timestampMs: Date.now() + sent * 1000,
      });
      sent += 1;
      if (sent > 1 && opts.intervalMs > 0) await sleep(opts.intervalMs);
      socket.write(frame);
    });

    socket.on('error', reject);
  });
}

const opts = parseArgs(process.argv);
if (opts.mode === 'teltonika') {
  await runTeltonika(opts);
} else {
  await runOsmAnd(opts);
}
