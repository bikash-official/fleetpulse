// Additive idempotent seed script for Task B hardware-dependent reports
// Never modifies the 957 benchmark vehicle records!
import { PrismaClient } from '@prisma/client';

const TENANT_ID = 'tenant_fleetpulse_sydney';

async function main() {
  const prisma = new PrismaClient();

  // 1. Add AC & analog sensor attributes to 15 existing positions (preserving reportIntervalSec!)
  const positions = await prisma.position.findMany({
    where: { tenantId: TENANT_ID },
    orderBy: { fixTime: 'desc' },
    take: 15,
  });
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    const attrs = p.attributes && typeof p.attributes === 'object' ? p.attributes : {};
    await prisma.position.update({
      where: { id: p.id },
      data: {
        ignition: i % 2 === 0 ? false : p.ignition,
        attributes: {
          ...attrs,
          acOn: i % 3 !== 2,
          digitalPort1: i % 3 !== 2,
          acOffIdleMin: i % 2 === 0 ? 12 + i * 2 : 0,
        },
      },
    });
  }

  // 2. Add CAN fuel_rate_lph, can_fuel_used_l, analog_fuel_mv to 12 OBD readings
  const obds = await prisma.obdReading.findMany({
    where: { tenantId: TENANT_ID },
    orderBy: { at: 'desc' },
    take: 12,
  });
  for (let i = 0; i < obds.length; i++) {
    const o = obds[i];
    const raw = o.rawParams && typeof o.rawParams === 'object' ? o.rawParams : {};
    await prisma.obdReading.update({
      where: { id: o.id },
      data: {
        rawParams: {
          ...raw,
          fuel_rate_lph: Number((7.5 + i * 1.4).toFixed(1)),
          can_fuel_used_l: Number((18.2 + i * 4.7).toFixed(1)),
          analog_fuel_mv: 1450 + i * 180,
        },
      },
    });
  }

  // 3. Ensure at least 6 hub-to-hub transitions + 6 same-hub PU Return pairs in GeofenceEvent
  const existing = await prisma.geofenceEvent.count({ where: { tenantId: TENANT_ID } });
  if (existing < 40) {
    const [vehicles, geofences] = await Promise.all([
      prisma.vehicle.findMany({ where: { tenantId: TENANT_ID }, take: 6, select: { id: true } }),
      prisma.geofence.findMany({ where: { tenantId: TENANT_ID }, take: 4, select: { id: true, centerLat: true, centerLon: true } }),
    ]);
    const now = Date.now();
    for (let i = 0; i < Math.min(6, vehicles.length); i++) {
      const v = vehicles[i];
      const g1 = geofences[i % geofences.length];
      const g2 = geofences[(i + 1) % geofences.length];
      await prisma.geofenceEvent.createMany({
        data: [
          { tenantId: TENANT_ID, vehicleId: v.id, geofenceId: g1.id, eventType: 'EXIT', latitude: g1.centerLat ?? -33.8688, longitude: g1.centerLon ?? 151.2093, occurredAt: new Date(now - (i + 1) * 6 * 3600000) },
          { tenantId: TENANT_ID, vehicleId: v.id, geofenceId: g2.id, eventType: 'ENTER', latitude: g2.centerLat ?? -33.88, longitude: g2.centerLon ?? 151.20, occurredAt: new Date(now - (i + 1) * 6 * 3600000 + 45 * 60000) },
          { tenantId: TENANT_ID, vehicleId: v.id, geofenceId: g1.id, eventType: 'ENTER', latitude: g1.centerLat ?? -33.8688, longitude: g1.centerLon ?? 151.2093, occurredAt: new Date(now - (i + 1) * 6 * 3600000 + 3.5 * 3600000) },
        ],
      });
    }
  }

  await prisma.$disconnect();
  console.log('Task B sensor/CAN/geofence seed complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
