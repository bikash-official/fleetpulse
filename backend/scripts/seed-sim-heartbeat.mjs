#!/usr/bin/env node
/**
 * Idempotent additive seed script for:
 * - 4 AU SIM carriers (Telstra IoT, Optus IoT, Vodafone IoT, 1NCE) with technologies/APN defaults
 * - Existing 12 SIM cards enriched with phone numbers, expiry dates, notes & SimDataUsage history
 * - DeviceHeartbeat records initialized for GpsDevice rows (preserving 957-vehicle benchmark!)
 */
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to run synthetic demo seed script in production (set ALLOW_DEMO_SEED=true only for staging sandboxes).');
  process.exit(1);
}

const prisma = new PrismaClient();
const TENANT_ID = 'tenant_fleetpulse_sydney';

const CARRIERS = [
  {
    code: 'TELSTRA_IOT',
    name: 'Telstra IoT',
    country: 'AU',
    apiBaseUrl: 'https://api.telstra.com/m2m',
    supportedTechnologies: ['LTE-M', 'NB-IoT', '4G LTE Cat-1', '4G B1/B3/B28'],
    apnDefaults: { apn: 'telstra.m2m', username: '', password: '', smsCenter: '+61418706700' },
    contactEmail: 'iot-support@telstra.com.au',
    website: 'https://www.telstra.com.au/business-enterprise/solutions/iot',
  },
  {
    code: 'OPTUS_IOT',
    name: 'Optus IoT',
    country: 'AU',
    apiBaseUrl: 'https://api.optus.com.au/iot',
    supportedTechnologies: ['LTE-M', '4G LTE Cat-1', '4G B1/B3/B28/B40'],
    apnDefaults: { apn: 'yesinternet', username: '', password: '', smsCenter: '+61411990001' },
    contactEmail: 'enterprise-iot@optus.com.au',
    website: 'https://www.optus.com.au/enterprise/internet-of-things',
  },
  {
    code: 'VODAFONE_IOT',
    name: 'Vodafone IoT',
    country: 'AU',
    apiBaseUrl: 'https://api.vodafone.com.au/iot',
    supportedTechnologies: ['NB-IoT', '4G LTE Cat-1', '4G B1/B3/B5'],
    apnDefaults: { apn: 'live.vodafone.com', username: '', password: '', smsCenter: '+61415011501' },
    contactEmail: 'iot@vodafone.com.au',
    website: 'https://www.vodafone.com.au/business/iot',
  },
  {
    code: '1NCE',
    name: '1NCE',
    country: 'DE',
    apiBaseUrl: 'https://api.1nce.com/management-api/v1',
    supportedTechnologies: ['Multi-IMSI', 'LTE-M', 'NB-IoT', '4G LTE Cat-1', '2G/3G fallback'],
    apnDefaults: { apn: 'iot.1nce.net', username: '', password: '', smsCenter: '' },
    contactEmail: 'support@1nce.com',
    website: 'https://www.1nce.com',
  },
];

async function main() {
  for (const c of CARRIERS) {
    await prisma.simCarrier.upsert({
      where: { tenantId_code: { tenantId: TENANT_ID, code: c.code } },
      update: {
        name: c.name,
        country: c.country,
        apiBaseUrl: c.apiBaseUrl,
        apiMode: 'MOCK',
        supportedTechnologies: c.supportedTechnologies,
        apnDefaults: c.apnDefaults,
        contactEmail: c.contactEmail,
        website: c.website,
      },
      create: {
        tenantId: TENANT_ID,
        ...c,
        apiMode: 'MOCK',
      },
    });
  }

  // Enrich existing 12 SIM cards idempotently
  const sims = await prisma.simCard.findMany({
    where: { tenantId: TENANT_ID, deletedAt: null },
    include: { assignedToDevice: { select: { vehicleId: true } } },
    orderBy: { createdAt: 'asc' },
  });

  const periodStart = new Date();
  periodStart.setUTCDate(1);
  periodStart.setUTCHours(0, 0, 0, 0);
  const periodEnd = new Date(periodStart);
  periodEnd.setUTCMonth(periodEnd.getUTCMonth() + 1);

  for (let i = 0; i < sims.length; i++) {
    const sim = sims[i];
    const soonExpiry = i === 1 || i === 5;
    const expiresAt =
      sim.expiresAt ??
      new Date(Date.now() + (soonExpiry ? (12 + i * 2) * 86_400_000 : 365 * 86_400_000));

    await prisma.simCard.update({
      where: { id: sim.id },
      data: {
        phoneNumber: sim.phoneNumber ?? `+61499100${String(100 + i)}`,
        assignedToVehicleId: sim.assignedToVehicleId ?? sim.assignedToDevice?.vehicleId ?? null,
        expiresAt,
        notes: sim.notes ?? `FleetPulse AU pool SIM #${i + 1} (MOCK carrier telemetry)`,
      },
    });

    const existingUsage = await prisma.simDataUsage.count({ where: { simCardId: sim.id } });
    if (existingUsage === 0) {
      const limitBytes = BigInt(Math.round(sim.dataLimitMb * 1024 * 1024));
      const usedBytes = BigInt(Math.round(sim.dataUsedMb * 1024 * 1024));
      const rows = [];
      for (let d = 6; d >= 0; d--) {
        const fraction = (7 - d) / 7;
        const usedAt = BigInt(Math.round(Number(usedBytes) * fraction));
        const remAt = limitBytes > usedAt ? limitBytes - usedAt : 0n;
        rows.push({
          tenantId: TENANT_ID,
          simCardId: sim.id,
          timestamp: new Date(Date.now() - d * 86_400_000),
          bytesUsed: usedAt,
          bytesRemaining: remAt,
          billingPeriodStart: periodStart,
          billingPeriodEnd: periodEnd,
        });
      }
      await prisma.simDataUsage.createMany({ data: rows });
    }
  }

  // Initialize DeviceHeartbeat records idempotently for all devices
  const devices = await prisma.gpsDevice.findMany({
    where: { tenantId: TENANT_ID },
    select: {
      id: true,
      isOnline: true,
      lastCommunicationAt: true,
      vehicle: { select: { lastPositionAt: true } },
    },
  });

  const existingHb = new Set(
    (await prisma.deviceHeartbeat.findMany({ where: { tenantId: TENANT_ID }, select: { deviceId: true } })).map(
      (h) => h.deviceId,
    ),
  );

  const nowMs = Date.now();
  const toCreate = [];
  for (const d of devices) {
    if (existingHb.has(d.id)) continue;
    const expectedIntervalSec = 180;
    const commMs = d.lastCommunicationAt?.getTime() ?? null;
    const posMs = d.vehicle?.lastPositionAt?.getTime() ?? null;
    let status = 'NEVER_CONNECTED';
    let missed = 0;
    if (commMs !== null) {
      const ageSec = Math.max(0, Math.round((nowMs - commMs) / 1000));
      missed = Math.floor(ageSec / expectedIntervalSec);
      if (ageSec <= expectedIntervalSec) status = 'ONLINE';
      else if (missed <= 2) status = 'STALE';
      else status = 'OFFLINE';
    }
    toCreate.push({
      tenantId: TENANT_ID,
      deviceId: d.id,
      expectedIntervalSec,
      lastHeartbeatAt: d.lastCommunicationAt,
      lastValidPositionAt: d.vehicle?.lastPositionAt ?? null,
      missedHeartbeats: missed,
      batteryPct: d.isOnline ? 92 : 68,
      tcpConnected: d.isOnline,
      status,
    });
  }

  if (toCreate.length > 0) {
    await prisma.deviceHeartbeat.createMany({ data: toCreate, skipDuplicates: true });
  }

  const finalCounts = {
    vehicles: await prisma.vehicle.count({ where: { tenantId: TENANT_ID, deletedAt: null } }),
    simCarriers: await prisma.simCarrier.count({ where: { tenantId: TENANT_ID } }),
    simCards: await prisma.simCard.count({ where: { tenantId: TENANT_ID, deletedAt: null } }),
    simDataUsage: await prisma.simDataUsage.count({ where: { tenantId: TENANT_ID } }),
    deviceHeartbeats: await prisma.deviceHeartbeat.count({ where: { tenantId: TENANT_ID } }),
  };
  console.log('Seeded SIM & Heartbeat layer:', finalCounts);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
