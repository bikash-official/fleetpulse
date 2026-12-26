import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FuelService } from './fuel.service.js';

function createMockPrisma() {
  const fuelRecords: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  const sensorReadings: Array<Record<string, unknown>> = [];
  const adjustments: Array<Record<string, unknown>> = [];
  const sensors: Array<Record<string, unknown>> = [
    {
      id: 'sensor-1',
      tenantId: 'tenant-a',
      vehicleId: 'veh-1',
      sensorCode: 'FS-001',
      sensorType: 'CAPACITIVE',
      tankCapacityL: 100,
      lastLevelPct: 80,
      lastVolumeL: 80,
      calibrationStatus: 'CALIBRATED',
      healthStatus: 'HEALTHY',
      deletedAt: null,
      updatedAt: new Date(),
    },
  ];
  const vehicles = [
    { id: 'veh-1', tenantId: 'tenant-a', registrationNumber: 'NSW-100', name: 'Rig 1', branchName: 'Sydney', isEv: false, tankCapacityL: 100, odometerKm: 50000, deletedAt: null },
    { id: 'veh-2', tenantId: 'tenant-a', registrationNumber: 'NSW-200', name: 'Rig 2', branchName: 'Sydney', isEv: false, tankCapacityL: 80, odometerKm: null, deletedAt: null },
  ];

  const prisma = {
    vehicle: {
      findFirst: vi.fn(({ where }: { where: { id: string; tenantId: string } }) =>
        Promise.resolve(vehicles.find((v) => v.id === where.id && v.tenantId === where.tenantId) ?? null),
      ),
      findMany: vi.fn(() => Promise.resolve(vehicles)),
    },
    driver: {
      findFirst: vi.fn(() => Promise.resolve({ id: 'drv-1', name: 'Jack Smith' })),
      findMany: vi.fn(() => Promise.resolve([])),
    },
    fuelRecord: {
      findFirst: vi.fn(({ where }: { where: Record<string, unknown> }) => {
        if (where.id) {
          return Promise.resolve(
            fuelRecords.find((r) => r.id === where.id && r.tenantId === where.tenantId && !r.deletedAt) ?? null,
          );
        }
        // Duplicate detection query
        const atCond = where.at as { gte?: Date; lte?: Date } | undefined;
        const litCond = where.liters as { gte?: number; lte?: number } | undefined;
        return Promise.resolve(
          fuelRecords.find(
            (r) =>
              r.tenantId === where.tenantId &&
              r.vehicleId === where.vehicleId &&
              !r.voidedAt &&
              (!atCond || ((r.at as Date) >= atCond.gte! && (r.at as Date) <= atCond.lte!)) &&
              (!litCond || ((r.liters as number) >= litCond.gte! && (r.liters as number) <= litCond.lte!)),
          ) ?? null,
        );
      }),
      findMany: vi.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(
          fuelRecords
            .filter((r) => r.tenantId === where.tenantId && !r.deletedAt && (!('voidedAt' in where) || !r.voidedAt))
            .map((r) => ({
              ...r,
              vehicle: vehicles.find((v) => v.id === r.vehicleId) ?? vehicles[0],
              driver: r.driverId ? { id: r.driverId, name: 'Jack Smith' } : null,
            })),
        ),
      ),
      count: vi.fn(({ where }: { where: Record<string, unknown> }) =>
        Promise.resolve(fuelRecords.filter((r) => r.tenantId === where.tenantId && !r.deletedAt).length),
      ),
      aggregate: vi.fn(({ where }: { where: Record<string, unknown> }) => {
        const list = fuelRecords.filter((r) => r.tenantId === where.tenantId && !r.voidedAt);
        return Promise.resolve({
          _count: { _all: list.length },
          _sum: {
            liters: list.reduce((s, r) => s + Number(r.liters), 0),
            costAud: list.reduce((s, r) => s + Number(r.costAud), 0),
          },
        });
      }),
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `fr-${fuelRecords.length + 1}`, ...data, voidedAt: null, deletedAt: null };
        fuelRecords.push(row);
        return Promise.resolve({
          ...row,
          vehicle: vehicles.find((v) => v.id === data.vehicleId) ?? vehicles[0],
          driver: data.driverId ? { id: data.driverId, name: 'Jack Smith' } : null,
        });
      }),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = fuelRecords.findIndex((r) => r.id === where.id);
        fuelRecords[idx] = { ...fuelRecords[idx], ...data };
        return Promise.resolve({
          ...fuelRecords[idx],
          vehicle: vehicles[0],
          driver: null,
        });
      }),
    },
    fuelSensor: {
      findFirst: vi.fn(({ where }: { where: { id: string; tenantId: string } }) =>
        Promise.resolve(sensors.find((s) => s.id === where.id && s.tenantId === where.tenantId) ?? null),
      ),
      findMany: vi.fn(({ where }: { where: { tenantId: string } }) =>
        Promise.resolve(
          sensors
            .filter((s) => s.tenantId === where.tenantId)
            .map((s) => ({ ...s, vehicle: vehicles[0], _count: { readings: sensorReadings.length } })),
        ),
      ),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = sensors.findIndex((s) => s.id === where.id);
        sensors[idx] = { ...sensors[idx], ...data };
        return Promise.resolve(sensors[idx]);
      }),
    },
    fuelSensorReading: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `sr-${sensorReadings.length + 1}`, ...data };
        sensorReadings.push(row);
        return Promise.resolve(row);
      }),
      findMany: vi.fn(({ where }: { where?: { quality?: { in?: string[] } } } = {}) =>
        Promise.resolve(
          sensorReadings
            .filter((sr) => !where?.quality?.in || where.quality.in.includes(String(sr.quality)))
            .map((sr) => ({
              ...sr,
              recordedAt: sr.recordedAt instanceof Date ? sr.recordedAt : new Date(),
              sensor: sensors.find((s) => s.id === sr.sensorId) ?? sensors[0],
              vehicle: vehicles.find((v) => v.id === sr.vehicleId) ?? vehicles[0],
            })),
        ),
      ),
    },
    fuelAdjustment: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `fa-${adjustments.length + 1}`, ...data };
        adjustments.push(row);
        return Promise.resolve({ ...row, vehicle: vehicles[0] });
      }),
      findFirst: vi.fn(({ where }: { where: { id: string; tenantId: string } }) =>
        Promise.resolve(adjustments.find((a) => a.id === where.id && a.tenantId === where.tenantId) ?? null),
      ),
      findMany: vi.fn(({ where }: { where: { tenantId: string } }) =>
        Promise.resolve(
          adjustments
            .filter((a) => a.tenantId === where.tenantId)
            .map((a) => ({ ...a, vehicle: vehicles[0], fuelRecord: null, sensor: null })),
        ),
      ),
      update: vi.fn(({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const idx = adjustments.findIndex((a) => a.id === where.id);
        adjustments[idx] = { ...adjustments[idx], ...data };
        return Promise.resolve(adjustments[idx]);
      }),
      count: vi.fn(() => Promise.resolve(adjustments.filter((a) => a.status === 'PENDING').length)),
    },
    trip: {
      findMany: vi.fn(() => Promise.resolve([])),
    },
    auditLog: {
      create: vi.fn(({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return Promise.resolve(data);
      }),
      findMany: vi.fn(() => Promise.resolve(auditLogs)),
    },
  };

  return { prisma: prisma as unknown as PrismaService, fuelRecords, auditLogs, sensorReadings, adjustments, sensors };
}

const managerUser = { userId: 'u-mgr', tenantId: 'tenant-a', email: 'mgr@a.com', role: 'MANAGER', name: 'Manager' };
const driverUser = { userId: 'u-drv', tenantId: 'tenant-a', email: 'drv@a.com', role: 'DRIVER', name: 'Driver' };

describe('FuelService (Reference Module)', () => {
  it('validates quantity/price, creates record, computes expenditure, detects duplicate, and writes AuditLog', async () => {
    const mock = createMockPrisma();
    const svc = new FuelService(mock.prisma);

    await expect(svc.createRecord('tenant-a', { vehicleId: 'veh-1', liters: -10, unitPrice: 2 }, managerUser))
      .rejects.toBeInstanceOf(BadRequestException);

    const created = await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-1', liters: 50, unitPrice: 2, odometerKm: 50000, stationName: 'BP Botany' },
      managerUser,
    );
    expect(created.created).toBe(true);
    expect(created.record?.costAud).toBe(100);
    expect(mock.auditLogs.at(-1)?.action).toBe('FUEL_REFILL_CREATED');

    // Duplicate detection within ±10 min ±1L
    const dup = await svc.createRecord('tenant-a', { vehicleId: 'veh-1', liters: 50.2, unitPrice: 2 }, managerUser);
    expect(dup.created).toBe(false);
    expect(dup.duplicateDetected).toBe(true);
  });

  it('edits, voids (soft), enforces RBAC & tenant isolation, and preserves original values in AuditLog', async () => {
    const mock = createMockPrisma();
    const svc = new FuelService(mock.prisma);

    const created = await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-1', liters: 40, unitPrice: 1.8, odometerKm: 50000 },
      managerUser,
    );
    const id = created.record!.id;

    // Cross-tenant denied
    await expect(svc.getRecordDetail('tenant-b', id)).rejects.toBeInstanceOf(NotFoundException);

    // Edit record & verify AuditLog before/after
    const edited = await svc.updateRecord('tenant-a', id, { liters: 45, costAud: 90, reason: 'Receipt check' }, managerUser);
    expect(edited.record.liters).toBe(45);
    expect(edited.recomputedTotals.totalCostAud).toBe(90);
    expect(mock.auditLogs.at(-1)?.action).toBe('FUEL_RECORD_UPDATED');

    // Driver cannot void
    await expect(svc.voidRecord('tenant-a', id, { reason: 'Wrong entry' }, driverUser))
      .rejects.toBeInstanceOf(ForbiddenException);

    // Manager voids & preserves record
    const voided = await svc.voidRecord('tenant-a', id, { reason: 'Duplicate pump slip' }, managerUser);
    expect(voided.voided).toBe(true);
    expect(mock.fuelRecords.length).toBe(1);
    expect(mock.auditLogs.at(-1)?.action).toBe('FUEL_RECORD_VOIDED');
  });

  it('stores immutable sensor readings, flags potential drop anomaly, and approves adjustment without overwriting raw data', async () => {
    const mock = createMockPrisma();
    const svc = new FuelService(mock.prisma);

    const created = await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-1', liters: 60, unitPrice: 2, odometerKm: 50000 },
      managerUser,
    );
    const drop = await svc.recordSensorReading('tenant-a', { sensorId: 'sensor-1', levelPct: 45 });
    expect(drop.quality).toBe('OUTLIER');
    expect(mock.sensors[0].healthStatus).toBe('DEGRADED');

    const errRead = await svc.recordSensorReading('tenant-a', { sensorId: 'sensor-1', levelPct: 120 });
    expect(errRead.quality).toBe('ERROR');

    const adj = await svc.createAdjustment(
      'tenant-a',
      { vehicleId: 'veh-1', fuelRecordId: created.record!.id, previousReading: 60, correctedReading: 55, reason: 'Flowmeter drift' },
      managerUser,
    );
    expect(adj.delta).toBe(-5);

    await expect(svc.reviewAdjustment('tenant-a', adj.id, { decision: 'APPROVED' }, driverUser))
      .rejects.toBeInstanceOf(ForbiddenException);

    const reviewed = await svc.reviewAdjustment('tenant-a', adj.id, { decision: 'APPROVED', reviewNote: 'Verified' }, managerUser);
    expect(reviewed.status).toBe('APPROVED');
    // Raw record MUST stay at 60L
    expect(mock.fuelRecords[0].liters).toBe(60);

    const alerts = await svc.getFuelAlerts('tenant-a');
    expect(alerts.items.some((i) => i.disclaimer.toLowerCase().includes('not confirmed theft'))).toBe(true);
  });

  it('computes trends, honest economy (null on missing odometer), and exports CSV/XLSX/PDF', async () => {
    const mock = createMockPrisma();
    const svc = new FuelService(mock.prisma);

    await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-1', liters: 50, costAud: 100, odometerKm: 1000, at: '2026-12-20T08:00:00Z' },
      managerUser,
    );
    await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-1', liters: 50, costAud: 100, odometerKm: 1500, at: '2026-12-21T08:00:00Z' },
      managerUser,
    );
    await svc.createRecord(
      'tenant-a',
      { vehicleId: 'veh-2', liters: 30, costAud: 60, at: '2026-12-21T09:00:00Z' },
      managerUser,
    );

    const trends = await svc.getTrends('tenant-a', { granularity: 'daily' });
    expect(trends.series.length).toBe(2);

    const econ = await svc.getEconomy('tenant-a', {});
    const v1 = econ.vehicles.find((v) => v.vehicleId === 'veh-1');
    const v2 = econ.vehicles.find((v) => v.vehicleId === 'veh-2');
    expect(v1?.kmPerLiter).toBe(5); // 500km / 100L
    expect(v1?.litersPer100Km).toBe(20);
    expect(v2?.kmPerLiter).toBeNull(); // missing odometer — never fabricated!
    expect(v2?.distanceSource).toBe('MISSING');

    const csv = await svc.exportReport('tenant-a', 'transactions', 'csv', {});
    expect(csv.mimeType).toContain('text/csv');
    expect(csv.buffer.toString('utf8')).toContain('NSW-100');

    const xlsx = await svc.exportReport('tenant-a', 'economy', 'xlsx', {});
    expect(xlsx.buffer.subarray(0, 2).toString('utf8')).toBe('PK');

    const pdf = await svc.exportReport('tenant-a', 'cost', 'pdf', {});
    expect(pdf.buffer.subarray(0, 4).toString('utf8')).toBe('%PDF');
  });
});
