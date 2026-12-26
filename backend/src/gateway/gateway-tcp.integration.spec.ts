import net from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { GatewayService } from './gateway.module.js';
import { buildTeltonikaCodec8Frame, buildTeltonikaImeiPacket } from './protocol-adapter.types.js';
import { TeltonikaCodec8Adapter } from './teltonika-codec8.adapter.js';
import type { PrismaService } from '../prisma/prisma.service.js';

function onceData(socket: net.Socket): Promise<Buffer> {
  return new Promise((resolve) => {
    socket.once('data', (chunk) => resolve(chunk));
  });
}

describe('GatewayService TCP integration', () => {
  it('reassembles split Teltonika Codec 8 frames, sends ACKs, persists packet, and survives malformed bytes', async () => {
    const createdPositions: unknown[] = [];
    const updatedVehicles: unknown[] = [];
    const updatedDevices: unknown[] = [];

    const mockPrisma = {
      gpsDevice: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'dev-1',
          tenantId: 'tenant_test',
          imei: '864210060000001',
          vehicleId: 'veh-1',
          vehicle: { id: 'veh-1', lastPositionAt: null },
        }),
        update: vi.fn().mockImplementation((args: unknown) => {
          updatedDevices.push(args);
          return Promise.resolve({});
        }),
      },
      position: {
        create: vi.fn().mockImplementation((args: unknown) => {
          createdPositions.push(args);
          return Promise.resolve({});
        }),
      },
      vehicle: {
        update: vi.fn().mockImplementation((args: unknown) => {
          updatedVehicles.push(args);
          return Promise.resolve({});
        }),
      },
    } as unknown as PrismaService;

    const svc = new GatewayService(mockPrisma);
    const server = svc.startTcpListener(new TeltonikaCodec8Adapter(), 0);
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address() as net.AddressInfo;

    const client = net.createConnection({ host: '127.0.0.1', port: addr.port });
    await new Promise<void>((resolve) => client.once('connect', () => resolve()));

    // 1. IMEI Handshake
    const handshakeAckP = onceData(client);
    client.write(buildTeltonikaImeiPacket('864210060000001'));
    const handshakeAck = await handshakeAckP;
    expect(handshakeAck).toEqual(Buffer.from([0x01]));

    // 2. Send valid Codec 8 frame split across TWO partial TCP writes
    const frame = buildTeltonikaCodec8Frame({
      lat: -33.8688,
      lon: 151.2093,
      speedKmh: 58,
      ignition: true,
      externalPowerMv: 13900,
    });
    const avlAckP = onceData(client);
    client.write(frame.subarray(0, 14));
    await new Promise((r) => setTimeout(r, 25));
    client.write(frame.subarray(14));
    const avlAck = await avlAckP;
    expect(avlAck).toEqual(Buffer.from([0, 0, 0, 1]));

    // 3. Inject malformed bytes — listener must remain alive and increment malformedFrames
    client.write(Buffer.from([0xff, 0xee, 0xdd, 0xcc, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08]));
    await new Promise((r) => setTimeout(r, 60));

    client.destroy();
    await new Promise((r) => setTimeout(r, 30));
    await svc.onModuleDestroy();

    expect(updatedDevices.length).toBeGreaterThanOrEqual(2);
    expect(createdPositions).toHaveLength(1);
    expect(updatedVehicles).toHaveLength(1);

    const m = svc.getMetrics();
    expect(m.packetsReceived).toBeGreaterThanOrEqual(2);
    expect(m.packetsValid).toBeGreaterThanOrEqual(2);
    expect(m.malformedFrames).toBeGreaterThanOrEqual(1);
    expect(m.disconnections).toBeGreaterThanOrEqual(1);
  });
});
