import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULT_SENSORS = [
  { code: 'adblue_level', name: 'AdBlue Level', category: 'FLUID', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: '%' },
  { code: 'alarms', name: 'Alarms', category: 'SAFETY', connectionType: 'DIGITAL', readingType: 'DERIVED', workHourCalculable: false, calibrationRequired: false, defaultUnit: 'event' },
  { code: 'axle_1_load', name: 'Axle 1 Load', category: 'WEIGHT', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'kg' },
  { code: 'axle_2_load', name: 'Axle 2 Load', category: 'WEIGHT', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'kg' },
  { code: 'axle_3_load', name: 'Axle 3 Load', category: 'WEIGHT', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'kg' },
  { code: 'axle_4_load', name: 'Axle 4 Load', category: 'WEIGHT', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'kg' },
  { code: 'axle_5_load', name: 'Axle 5 Load', category: 'WEIGHT', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'kg' },
  { code: 'battery_level', name: 'Battery Level', category: 'POWER', connectionType: 'ANALOG', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: false, defaultUnit: '%' },
  { code: 'battery_voltage', name: 'Battery Voltage', category: 'POWER', connectionType: 'ANALOG', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: false, defaultUnit: 'V' },
  { code: 'battery_temp', name: 'Battery Temp', category: 'POWER', connectionType: 'DIGITAL', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: false, defaultUnit: '°C' },
  { code: 'ble_custom_1', name: 'BLE Custom 1', category: 'BLE', connectionType: 'BLE', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: null },
  { code: 'ble_custom_2', name: 'BLE Custom 2', category: 'BLE', connectionType: 'BLE', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: null },
  { code: 'ble_custom_3', name: 'BLE Custom 3', category: 'BLE', connectionType: 'BLE', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: null },
  { code: 'ble_custom_4', name: 'BLE Custom 4', category: 'BLE', connectionType: 'BLE', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: null },
  { code: 'ble_custom_5', name: 'BLE Custom 5', category: 'BLE', connectionType: 'BLE', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: null },
  { code: 'ignition', name: 'Ignition (ACC)', category: 'STATUS', connectionType: 'DIGITAL', readingType: 'DIRECT', workHourCalculable: true, calibrationRequired: false, defaultUnit: 'bool' },
  { code: 'fuel_level', name: 'Fuel Level', category: 'FLUID', connectionType: 'ANALOG', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: true, defaultUnit: 'L' },
  { code: 'engine_rpm', name: 'Engine RPM', category: 'ENGINE', connectionType: 'CAN', readingType: 'DIRECT', workHourCalculable: true, calibrationRequired: false, defaultUnit: 'rpm' },
  { code: 'temp_probe_1', name: 'Temperature Probe 1', category: 'COLD_CHAIN', connectionType: 'WIRELESS', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: false, defaultUnit: '°C' },
  { code: 'door_sensor', name: 'Door Sensor', category: 'SAFETY', connectionType: 'DIGITAL', readingType: 'DIRECT', workHourCalculable: false, calibrationRequired: false, defaultUnit: 'bool' },
];

const MODEL_ENHANCEMENTS = [
  {
    model: 'FMC130',
    defaultServerHost: 'gps.fleetpulse.com.au',
    defaultPort: 6027,
    supportedSensors: DEFAULT_SENSORS.map((s) => s.code),
    smsTemplates: [
      { label: 'Set APN', command: '  setparam 2001:[APN]', description: 'Configures cellular APN (e.g. telstra.iot).' },
      { label: 'Set APN User/Pass', command: '  setparam 2002:[USER];2003:[PASS]', description: 'Optional APN credentials (leave blank for Telstra IoT).' },
      { label: 'Set Server Host & Port', command: '  setparam 2004:[HOST];2005:[PORT];2006:0', description: 'Points tracker to host:port using TCP (0 = TCP, 1 = UDP).' },
      { label: 'Set 10s Reporting (Moving)', command: '  setparam 10050:10;10051:10;10052:10', description: 'Fast 10-second tracking profile for verification.' },
      { label: 'Check Status', command: '  getstatus', description: 'Returns GPRS/GNSS link and IMEI status.' },
    ],
  },
  {
    model: 'GT06',
    defaultServerHost: 'gps.fleetpulse.com.au',
    defaultPort: 6023,
    supportedSensors: ['ignition', 'alarms', 'battery_voltage', 'battery_level', 'fuel_level', 'door_sensor'],
    smsTemplates: [
      { label: 'Set Server Host & Port', command: 'SERVER,1,[HOST],[PORT],0#', description: 'Domain/host mode over TCP.' },
      { label: 'Set APN', command: 'APN,[APN]#', description: 'Configures cellular APN (e.g. telstra.iot).' },
      { label: 'Set Upload Interval', command: 'TIMER,10,60#', description: '10s moving / 60s stationary upload interval.' },
      { label: 'Check Status', command: 'STATUS#', description: 'Returns GSM, GPS, ACC, and server status.' },
    ],
  },
  {
    model: 'NL02',
    defaultServerHost: 'gps.fleetpulse.com.au',
    defaultPort: 6015,
    supportedSensors: ['ignition', 'alarms', 'battery_voltage', 'fuel_level', 'temp_probe_1', 'door_sensor'],
    // Honest: official NL02 v1.01 manual does NOT publish SMS command syntax. Do NOT fabricate.
    smsTemplates: [],
  },
];

async function main() {
  let sensorsUpserted = 0;
  for (const s of DEFAULT_SENSORS) {
    await prisma.sensorCatalog.upsert({
      where: { code: s.code },
      update: {
        name: s.name,
        category: s.category,
        connectionType: s.connectionType,
        readingType: s.readingType,
        workHourCalculable: s.workHourCalculable,
        calibrationRequired: s.calibrationRequired,
        defaultUnit: s.defaultUnit,
      },
      create: s,
    });
    sensorsUpserted += 1;
  }

  let modelsUpdated = 0;
  for (const m of MODEL_ENHANCEMENTS) {
    const existing = await prisma.gpsDeviceModel.findUnique({ where: { model: m.model } });
    if (!existing) continue;
    await prisma.gpsDeviceModel.update({
      where: { id: existing.id },
      data: {
        defaultServerHost: existing.defaultServerHost ?? m.defaultServerHost,
        defaultPort: m.defaultPort,
        supportedSensors: m.supportedSensors,
        ...(m.smsTemplates.length > 0 ? { smsTemplates: m.smsTemplates } : {}),
      },
    });
    modelsUpdated += 1;
  }

  // Ensure every other model has a sensible default sensor list if empty
  const otherModels = await prisma.gpsDeviceModel.findMany({
    where: { supportedSensors: { equals: [] } },
    select: { id: true, defaultServerHost: true },
  });
  for (const om of otherModels) {
    await prisma.gpsDeviceModel.update({
      where: { id: om.id },
      data: {
        defaultServerHost: om.defaultServerHost ?? 'gps.fleetpulse.com.au',
        supportedSensors: ['ignition', 'alarms', 'battery_voltage', 'battery_level', 'fuel_level', 'temp_probe_1'],
      },
    });
  }

  // Ensure default branch exists per tenant (additive, idempotent)
  const tenants = await prisma.tenant.findMany({ select: { id: true, name: true, region: true } });
  let branchesCreated = 0;
  for (const t of tenants) {
    const existing = await prisma.branch.findUnique({
      where: { tenantId_code: { tenantId: t.id, code: 'SYD-MAIN' } },
    });
    if (!existing) {
      await prisma.branch.create({
        data: {
          tenantId: t.id,
          code: 'SYD-MAIN',
          name: 'Sydney Metro Hub',
          city: 'Sydney',
          region: t.region || 'ap-southeast-2',
          timezone: 'Australia/Sydney',
          isActive: true,
        },
      });
      branchesCreated += 1;
    }
  }

  // Backfill vehicle.branchId where null if tenant has SYD-MAIN
  const mainBranches = await prisma.branch.findMany({ where: { code: 'SYD-MAIN' }, select: { id: true, tenantId: true } });
  let vehiclesLinked = 0;
  for (const b of mainBranches) {
    const res = await prisma.vehicle.updateMany({
      where: { tenantId: b.tenantId, branchId: null },
      data: { branchId: b.id },
    });
    vehiclesLinked += res.count;
  }

  console.log(
    JSON.stringify({
      ok: true,
      sensorsUpserted,
      modelsUpdated,
      otherModelsBackfilled: otherModels.length,
      branchesCreated,
      vehiclesLinked,
    }),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
