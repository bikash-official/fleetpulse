// Additive idempotent seed script for Task C (E-Lock, Load Readings, Attendance 30d × 12 drivers)
import { PrismaClient } from '@prisma/client';

const TENANT_ID = 'tenant_fleetpulse_sydney';

async function main() {
  const prisma = new PrismaClient();

  // 1. Flag 6 devices as E-Lock equipped
  const devices = await prisma.gpsDevice.findMany({ where: { tenantId: TENANT_ID }, take: 6, select: { id: true } });
  for (const d of devices) {
    await prisma.gpsDevice.update({ where: { id: d.id }, data: { hasElock: true } });
  }

  // 2. Ensure ELOCK_FORCED_OPEN and SOS alert rules exist
  await prisma.alertRule.upsert({
    where: { tenantId_code: { tenantId: TENANT_ID, code: 'RULE-ELOCK-01' } },
    update: {},
    create: {
      tenantId: TENANT_ID,
      code: 'RULE-ELOCK-01',
      name: 'E-Lock Forced Open Tamper',
      ruleType: 'ELOCK_FORCED_OPEN',
      channels: ['EMAIL', 'SMS', 'PUSH'],
      isEnabled: true,
    },
  });

  // 3. Seed 30 LoadReading rows across 5 vehicles (idempotent count check)
  const loadCount = await prisma.loadReading.count({ where: { tenantId: TENANT_ID } });
  if (loadCount < 30) {
    const vehicles = await prisma.vehicle.findMany({ where: { tenantId: TENANT_ID, isEv: false }, take: 5, select: { id: true } });
    const now = Date.now();
    const rows = [];
    for (let i = 0; i < 30; i++) {
      const v = vehicles[i % vehicles.length];
      const maxKg = 12000;
      const weightKg = i % 7 === 0 ? 12800 + i * 40 : 6200 + (i * 180) % 5200;
      rows.push({
        tenantId: TENANT_ID,
        vehicleId: v.id,
        weightKg,
        maxKg,
        source: i % 2 === 0 ? 'CAN' : 'ANALOG',
        overload: weightKg > maxKg,
        at: new Date(now - (30 - i) * 3600000),
      });
    }
    await prisma.loadReading.createMany({ data: rows });
  }

  // 4. Seed DriverAttendance: 30 days × 12 drivers = 360 rows
  const drivers = await prisma.driver.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 12, select: { id: true } });
  const today = new Date();
  for (let dIdx = 0; dIdx < drivers.length; dIdx++) {
    const driver = drivers[dIdx];
    for (let day = 0; day < 30; day++) {
      const dt = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - day));
      const checkIn = new Date(dt.getTime() + (6 + (dIdx % 2)) * 3600000);
      const hrs = Number((8.0 + ((day + dIdx) % 4) * 0.75).toFixed(2));
      const checkOut = new Date(checkIn.getTime() + hrs * 3600000);
      await prisma.driverAttendance.upsert({
        where: { tenantId_driverId_date: { tenantId: TENANT_ID, driverId: driver.id, date: dt } },
        update: {},
        create: {
          tenantId: TENANT_ID,
          driverId: driver.id,
          date: dt,
          checkInAt: checkIn,
          checkOutAt: checkOut,
          method: day % 3 === 0 ? 'GEOFENCE' : 'RFID',
          hoursWorked: hrs,
        },
      });
    }
  }

  await prisma.$disconnect();
  console.log(`Task C seed complete: elockDevices=${devices.length}, attendance=${drivers.length * 30}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
