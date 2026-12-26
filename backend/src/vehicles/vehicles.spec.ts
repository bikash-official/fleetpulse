import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { SimController } from '../sim/sim.module.js';
import { VehiclesController } from './vehicles.module.js';

describe('Vehicles & SIM Modules', () => {
  it('blocks SIM approximate location requests when consent is revoked and logs attempt', async () => {
    const logs: Array<Record<string, unknown>> = [];
    const prisma = {
      simResource: {
        findFirst: vi.fn(() =>
          Promise.resolve({
            id: 'sim-1',
            tenantId: 'tenant-a',
            vehicleId: 'v-1',
            iccid: '8941001',
            consentStatus: 'REVOKED',
            carrier: { code: '1NCE' },
          }),
        ),
      },
      locationRequestLog: {
        create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
          logs.push(data);
          return Promise.resolve(data);
        }),
      },
    } as unknown as PrismaService;

    const ctrl = new SimController(prisma);
    await expect(ctrl.requestSimLocation('tenant-a', 'sim-1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(logs[0]?.status).toBe('BLOCKED_NO_CONSENT');
  });

  it('denies cross-tenant vehicle detail reads', async () => {
    const prisma = {
      vehicle: {
        findFirst: vi.fn(() => Promise.resolve(null)),
      },
    } as unknown as PrismaService;
    const ctrl = new VehiclesController(prisma);
    await expect(ctrl.detail('tenant-b', 'veh-a')).rejects.toBeInstanceOf(NotFoundException);
  });
});
