import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to run demo fuel seed in production.');
  process.exit(1);
}

const prisma = new PrismaClient();
const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

async function main() {
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  if (!tenant) throw new Error(`Tenant not found: ${TENANT_ID}`);

  const [vehicles, drivers, fuelRecords] = await Promise.all([
    prisma.vehicle.findMany({
      where: { tenantId: TENANT_ID, isEv: false, deletedAt: null },
      select: { id: true, registrationNumber: true, tankCapacityL: true, fuelType: true },
      orderBy: { registrationNumber: 'asc' },
      take: 25,
    }),
    prisma.driver.findMany({
      where: { tenantId: TENANT_ID, deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    prisma.fuelRecord.findMany({
      where: { tenantId: TENANT_ID, deletedAt: null },
      orderBy: { at: 'desc' },
    }),
  ]);

  if (vehicles.length === 0) throw new Error('No non-EV vehicles found.');

  // 1. Enrich existing FuelRecord rows idempotently (preserves exact 120 count)
  const paymentMethods = ['FUEL_CARD', 'CORPORATE_CARD', 'FLEET_ACCOUNT', 'CASH'];
  let enriched = 0;
  for (let i = 0; i < fuelRecords.length; i++) {
    const r = fuelRecords[i];
    if (r.unitPrice != null && r.driverId != null && r.paymentMethod != null) continue;
    const computedUnitPrice = r.liters > 0 ? Number((r.costAud / r.liters).toFixed(3)) : 1.92;
    const driver = drivers.length > 0 ? drivers[i % drivers.length] : null;
    await prisma.fuelRecord.update({
      where: { id: r.id },
      data: {
        driverId: r.driverId ?? driver?.id ?? null,
        fuelType: r.fuelType || (i % 5 === 0 ? 'PETROL_95' : 'DIESEL'),
        unit: r.unit || 'L',
        unitPrice: r.unitPrice ?? computedUnitPrice,
        paymentMethod: r.paymentMethod ?? paymentMethods[i % paymentMethods.length],
        isFullTank: i % 4 !== 0,
        notes: r.notes ?? (i % 6 === 0 ? 'Demo seed record — receipt reconciled' : null),
        createdBy: r.createdBy ?? 'seed@fleetpulse.com.au',
      },
    });
    enriched += 1;
  }

  // 2. Seed 10 FuelSensor rows (idempotent upsert by [tenantId, sensorCode])
  const sensorTypes = ['CAPACITIVE', 'ULTRASONIC', 'CAN', 'ANALOG'];
  const calibrationStates = ['CALIBRATED', 'CALIBRATED', 'CALIBRATED', 'DUE', 'CALIBRATED'];
  const healthStates = ['HEALTHY', 'HEALTHY', 'HEALTHY', 'HEALTHY', 'DEGRADED', 'HEALTHY', 'HEALTHY', 'ERROR', 'HEALTHY', 'HEALTHY'];
  const sensors = [];
  for (let i = 0; i < Math.min(10, vehicles.length); i++) {
    const v = vehicles[i];
    const sensorCode = `FS-${String(i + 1).padStart(3, '0')}`;
    const tankCap = v.tankCapacityL ?? (i % 2 === 0 ? 120 : 80);
    const levelPct = Number((42 + ((i * 11) % 48)).toFixed(1));
    const volumeL = Number(((tankCap * levelPct) / 100).toFixed(1));
    const healthStatus = healthStates[i % healthStates.length];
    const sensor = await prisma.fuelSensor.upsert({
      where: { tenantId_sensorCode: { tenantId: TENANT_ID, sensorCode } },
      update: {
        healthStatus,
        lastLevelPct: levelPct,
        lastVolumeL: volumeL,
        errorMessage: healthStatus === 'ERROR' ? 'Analog voltage dropout > 120s (calibration check advised)' : healthStatus === 'DEGRADED' ? 'Elevated signal jitter observed' : null,
      },
      create: {
        tenantId: TENANT_ID,
        vehicleId: v.id,
        sensorCode,
        sensorType: sensorTypes[i % sensorTypes.length],
        tankCapacityL: tankCap,
        unit: 'L',
        calibrationStatus: healthStatus === 'ERROR' ? 'ERROR' : calibrationStates[i % calibrationStates.length],
        calibratedAt: new Date(Date.now() - (15 + i * 7) * 86_400_000),
        healthStatus,
        lastReadingAt: new Date(Date.now() - i * 18 * 60_000),
        lastLevelPct: levelPct,
        lastVolumeL: volumeL,
        errorMessage: healthStatus === 'ERROR' ? 'Analog voltage dropout > 120s (calibration check advised)' : healthStatus === 'DEGRADED' ? 'Elevated signal jitter observed' : null,
      },
    });
    sensors.push(sensor);
  }

  // 3. Seed immutable FuelSensorReading rows only if empty (idempotent)
  const existingReadings = await prisma.fuelSensorReading.count({ where: { tenantId: TENANT_ID } });
  let readingsCreated = 0;
  if (existingReadings === 0) {
    const batch = [];
    const now = Date.now();
    for (let sIdx = 0; sIdx < sensors.length; sIdx++) {
      const s = sensors[sIdx];
      let level = 82 - (sIdx % 3) * 8;
      for (let rIdx = 0; rIdx < 12; rIdx++) {
        const recordedAt = new Date(now - (12 - rIdx) * 6 * 3_600_000);
        let quality = 'VALID';
        if (sIdx === 2 && rIdx === 8) {
          level = Math.max(12, level - 28); // abrupt potential fuel drop anomaly
          quality = 'OUTLIER';
        } else if (sIdx === 7 && rIdx === 10) {
          level = 0;
          quality = 'ERROR';
        } else {
          level = Math.max(14, Math.min(98, level - 3.2 + (rIdx % 5 === 0 ? 22 : 0)));
        }
        batch.push({
          tenantId: TENANT_ID,
          sensorId: s.id,
          vehicleId: s.vehicleId,
          levelPct: Number(level.toFixed(1)),
          volumeL: Number(((s.tankCapacityL * level) / 100).toFixed(1)),
          rawValue: Number((level * 40.95).toFixed(0)),
          quality,
          source: s.sensorType === 'CAN' ? 'CAN' : 'ANALOG',
          recordedAt,
        });
      }
    }
    const res = await prisma.fuelSensorReading.createMany({ data: batch });
    readingsCreated = res.count;
  }

  // 4. Seed 6 FuelAdjustment rows idempotently (preserving raw FuelRecord/FuelSensorReading)
  const adjSpecs = [
    { code: 'FADJ-001', vIdx: 0, prev: 68.5, next: 64.2, reason: 'Station pump meter variance reconciled against tax receipt', status: 'APPROVED' },
    { code: 'FADJ-002', vIdx: 1, prev: 92.0, next: 88.4, reason: 'Manual keyboard entry corrected with fuel card statement', status: 'APPROVED' },
    { code: 'FADJ-003', vIdx: 2, prev: 54.0, next: 76.5, reason: 'Unrecorded partial top-up detected after slope-parked sensor settling', status: 'PENDING' },
    { code: 'FADJ-004', vIdx: 3, prev: 45.2, next: 41.0, reason: 'Calibration drift compensation pending depot manager review', status: 'PENDING' },
    { code: 'FADJ-005', vIdx: 4, prev: 110.0, next: 99.5, reason: 'Thermal expansion correction verified via flowmeter log', status: 'APPROVED' },
    { code: 'FADJ-006', vIdx: 5, prev: 60.0, next: 72.0, reason: 'Supporting receipt missing — rejected pending driver resubmission', status: 'REJECTED' },
  ];
  let adjCreated = 0;
  for (const a of adjSpecs) {
    const v = vehicles[a.vIdx % vehicles.length];
    const sensor = sensors[a.vIdx % sensors.length];
    const linkedRecord = fuelRecords.find((fr) => fr.vehicleId === v.id) ?? null;
    await prisma.fuelAdjustment.upsert({
      where: { tenantId_code: { tenantId: TENANT_ID, code: a.code } },
      update: {},
      create: {
        tenantId: TENANT_ID,
        code: a.code,
        vehicleId: v.id,
        fuelRecordId: linkedRecord?.id ?? null,
        sensorId: sensor?.id ?? null,
        targetDate: new Date(Date.now() - (a.vIdx + 1) * 86_400_000),
        previousReading: a.prev,
        correctedReading: a.next,
        unit: 'L',
        delta: Number((a.next - a.prev).toFixed(2)),
        reason: a.reason,
        status: a.status,
        requestedBy: 'ops@fleetpulse.com.au',
        reviewedBy: a.status === 'PENDING' ? null : 'manager@fleetpulse.com.au',
        reviewedAt: a.status === 'PENDING' ? null : new Date(Date.now() - a.vIdx * 3_600_000),
        reviewNote: a.status === 'REJECTED' ? 'Please attach tax invoice before resubmitting.' : a.status === 'APPROVED' ? 'Verified against card statement.' : null,
      },
    });
    adjCreated += 1;
  }

  console.log(JSON.stringify({
    tenantId: TENANT_ID,
    enrichedFuelRecords: enriched,
    totalFuelRecords: fuelRecords.length,
    sensorsUpserted: sensors.length,
    sensorReadingsCreated: readingsCreated,
    adjustmentsUpserted: adjCreated,
  }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
