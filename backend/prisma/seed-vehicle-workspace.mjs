// Idempotent Vehicle Workspace seed (dev-only).
// Strictly preserves the 957-vehicle benchmark (status, coordinates, speed, heading,
// alertsCount, isImmobilized, isFaulty, lastPositionAt are NEVER modified).

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

/** 60-entry hardware sensor catalog (neutral FleetPulse protocol references). */
const SENSOR_CATALOG = [
  ['ADBLUE_LEVEL_L', 'AdBlue Level (L)', 'FUEL_EMISSIONS', 'CAN', 'DIRECT', false, false, 'L', 'AVL-389'],
  ['ADBLUE_LEVEL_PCT', 'AdBlue Level (%)', 'FUEL_EMISSIONS', 'CAN', 'DIRECT', false, false, '%', 'AVL-388'],
  ['AGRI_MACHINERY_FLAGS', 'Agricultural Machinery Flags', 'SPECIALTY', 'CAN', 'DIRECT', true, false, 'bit', 'AVL-368'],
  ['AGRI_STATE_FLAGS_P4', 'Agriculture State Flags P4', 'SPECIALTY', 'CAN', 'DIRECT', true, false, 'bit', 'AVL-369'],
  ['ALARM', 'Alarm Trigger', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-247'],
  ['SPREAD_GRAVEL_AMT', 'Amount of Spread Gravel', 'SPECIALTY', 'CAN', 'ACCUMULATED', false, false, 'kg', 'AVL-375'],
  ['SPREAD_SAND_AMT', 'Amount of Spread Sand', 'SPECIALTY', 'CAN', 'ACCUMULATED', false, false, 'kg', 'AVL-374'],
  ['ANALOG_INPUT_1', 'Analog Input 1', 'ANALOG_IO', 'ANALOG', 'DIRECT', false, true, 'mV', 'AVL-9'],
  ['ANALOG_INPUT_2', 'Analog Input 2', 'ANALOG_IO', 'ANALOG', 'DIRECT', false, true, 'mV', 'AVL-10'],
  ['ANALOG_INPUT_3', 'Analog Input 3', 'ANALOG_IO', 'ANALOG', 'DIRECT', false, true, 'mV', 'AVL-11'],
  ['HARVEST_AREA', 'Area of Harvest', 'SPECIALTY', 'CAN', 'ACCUMULATED', false, false, 'ha', 'AVL-371'],
  ['AUTH_IBUTTON', 'Authorized IButton', 'DRIVER_ID', 'IBUTTON', 'DIRECT', false, false, 'id', 'AVL-78'],
  ['AUTO_GEOFENCE', 'Auto Geofence', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-175'],
  ['BATTERY_VOLTAGE', 'Battery Voltage (Internal)', 'POWER', 'ANALOG', 'DIRECT', false, false, 'V', 'AVL-67'],
  ['CAN_ENGINE_HOURS', 'CAN Engine Hours', 'ENGINE_CAN', 'CAN', 'ACCUMULATED', true, false, 'hr', 'AVL-102'],
  ['CAN_FUEL_RATE', 'CAN Fuel Rate', 'FUEL_EMISSIONS', 'CAN', 'DIRECT', false, false, 'L/h', 'AVL-103'],
  ['CAN_SPEED', 'CAN Speed', 'ENGINE_CAN', 'CAN', 'DIRECT', false, false, 'km/h', 'AVL-81'],
  ['CAN_TOTAL_MILEAGE', 'CAN Total Mileage', 'ENGINE_CAN', 'CAN', 'ACCUMULATED', false, false, 'km', 'AVL-87'],
  ['CAN_THROTTLE_POS', 'CAN Throttle Position', 'ENGINE_CAN', 'CAN', 'DIRECT', false, false, '%', 'AVL-82'],
  ['DIGITAL_INPUT_1', 'Digital Input 1', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', true, false, 'bool', 'AVL-1'],
  ['DIGITAL_INPUT_2', 'Digital Input 2', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', true, false, 'bool', 'AVL-2'],
  ['DIGITAL_INPUT_3', 'Digital Input 3', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-3'],
  ['DIGITAL_INPUT_4', 'Digital Input 4', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-4'],
  ['DIGITAL_INPUT_5', 'Digital Input 5', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-5'],
  ['DIGITAL_INPUT_6', 'Digital Input 6', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-6'],
  ['DIGITAL_INPUT_7', 'Digital Input 7', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-7'],
  ['DIGITAL_INPUT_8', 'Digital Input 8', 'DIGITAL_IO', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-8'],
  ['DOOR_STATE', 'Door Open / Close', 'SECURITY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-236'],
  ['DRIVER_ID_IBUTTON', 'Driver ID (IButton)', 'DRIVER_ID', 'IBUTTON', 'DIRECT', false, false, 'id', 'AVL-78'],
  ['DRIVER_ID_RFID', 'Driver ID (RFID)', 'DRIVER_ID', 'RFID', 'DIRECT', false, false, 'id', 'AVL-207'],
  ['ENGINE_RPM', 'Engine RPM', 'ENGINE_CAN', 'CAN', 'DIRECT', true, false, 'rpm', 'AVL-85'],
  ['ENGINE_TEMP', 'Engine Temperature', 'ENGINE_CAN', 'CAN', 'DIRECT', false, false, '°C', 'AVL-115'],
  ['EV_BMS_SOC', 'EV Battery SOC', 'EV_BMS', 'CAN', 'DIRECT', false, false, '%', 'AVL-BMS-SOC'],
  ['EV_BMS_SOH', 'EV Battery SOH', 'EV_BMS', 'CAN', 'DIRECT', false, false, '%', 'AVL-BMS-SOH'],
  ['EV_BMS_CELL_TEMP', 'EV Cell Max Temperature', 'EV_BMS', 'CAN', 'DIRECT', false, false, '°C', 'AVL-BMS-TMAX'],
  ['EXTERNAL_POWER', 'External Power Voltage', 'POWER', 'ANALOG', 'DIRECT', false, false, 'V', 'AVL-66'],
  ['FUEL_LEVEL_ANALOG', 'Fuel Level (Analog)', 'FUEL_EMISSIONS', 'ANALOG', 'DIRECT', false, true, 'L', 'AVL-9'],
  ['FUEL_LEVEL_CAN', 'Fuel Level (CAN)', 'FUEL_EMISSIONS', 'CAN', 'DIRECT', false, false, '%', 'AVL-89'],
  ['FUEL_LEVEL_DIGITAL', 'Fuel Level (Digital / LLS)', 'FUEL_EMISSIONS', 'WIRELESS', 'DIRECT', false, true, 'L', 'AVL-201'],
  ['GPS_VALIDITY', 'GPS Fix Validity', 'NAVIGATION', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-69'],
  ['HARSH_ACCEL', 'Harsh Acceleration', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'g', 'AVL-253'],
  ['HARSH_BRAKE', 'Harsh Braking', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'g', 'AVL-253'],
  ['HARSH_CORNER', 'Harsh Cornering', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'g', 'AVL-253'],
  ['IMMOBILIZER_STATE', 'Immobilizer State', 'SECURITY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-179'],
  ['IGNITION', 'Ignition', 'ENGINE_CAN', 'DIGITAL', 'DIRECT', true, false, 'bool', 'AVL-239'],
  ['LOAD_SENSOR', 'Axle Load Sensor', 'WEIGHT', 'ANALOG', 'DIRECT', false, true, 'kg', 'AVL-12'],
  ['MILEAGE', 'Odometer / Mileage', 'NAVIGATION', 'CAN', 'ACCUMULATED', false, false, 'km', 'AVL-16'],
  ['OVERSPEED', 'Overspeed Event', 'SAFETY', 'DIGITAL', 'DERIVED', false, false, 'km/h', 'AVL-255'],
  ['PANIC_BUTTON', 'Panic Button', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-100'],
  ['PTO_ACTIVE', 'PTO Active', 'ENGINE_CAN', 'DIGITAL', 'DIRECT', true, false, 'bool', 'AVL-104'],
  ['SEATBELT', 'Seatbelt Fastened', 'SAFETY', 'CAN', 'DIRECT', false, false, 'bool', 'AVL-114'],
  ['SLEEP_MODE', 'Sleep Mode Status', 'POWER', 'DIGITAL', 'DIRECT', false, false, 'mode', 'AVL-200'],
  ['SOS_ALERT', 'SOS Emergency', 'SAFETY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-250'],
  ['TEMP_PROBE_1', 'Temperature Probe 1', 'TEMPERATURE', 'BLE', 'DIRECT', false, true, '°C', 'AVL-72'],
  ['TEMP_PROBE_2', 'Temperature Probe 2', 'TEMPERATURE', 'BLE', 'DIRECT', false, true, '°C', 'AVL-73'],
  ['TEMP_PROBE_3', 'Temperature Probe 3', 'TEMPERATURE', 'BLE', 'DIRECT', false, true, '°C', 'AVL-74'],
  ['TEMP_PROBE_4', 'Temperature Probe 4', 'TEMPERATURE', 'BLE', 'DIRECT', false, true, '°C', 'AVL-75'],
  ['TILT_SENSOR', 'Tilt Sensor', 'SECURITY', 'BLE', 'DIRECT', false, true, 'deg', 'AVL-249'],
  ['TOW_ALERT', 'Tow / Unauthorized Move', 'SECURITY', 'DIGITAL', 'DIRECT', false, false, 'bool', 'AVL-246'],
  ['USAGE_HOURS', 'Machine Usage Hours', 'ENGINE_CAN', 'CAN', 'ACCUMULATED', true, false, 'hr', 'AVL-102'],
];

async function main() {
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  if (!tenant) {
    throw new Error(`Tenant ${TENANT_ID} not found. Run main seed first.`);
  }

  // 1. Seed 60 SensorCatalog rows
  for (const [code, name, category, connectionType, readingType, workHourCalculable, calibrationRequired, defaultUnit, protocolRef] of SENSOR_CATALOG) {
    await prisma.sensorCatalog.upsert({
      where: { code },
      update: { name, category, connectionType, readingType, workHourCalculable, calibrationRequired, defaultUnit, protocolRef },
      create: { code, name, category, connectionType, readingType, workHourCalculable, calibrationRequired, defaultUnit, protocolRef },
    });
  }
  const catalogRows = await prisma.sensorCatalog.findMany();
  const byCode = new Map(catalogRows.map((c) => [c.code, c]));

  // 2. Seed 4 VehicleGroups
  const groupDefs = [
    { name: 'Long Haul', description: 'Interstate line-haul heavy prime movers', color: '#0B1E3B' },
    { name: 'Metro Delivery', description: 'Urban last-mile rigid and courier vans', color: '#1D4ED8' },
    { name: 'Cold Chain', description: 'Temperature-controlled reefers and pharma vans', color: '#0EA5E9' },
    { name: 'EV Fleet', description: 'Zero-emission electric vans and SUVs', color: '#16A34A' },
  ];
  const groups = [];
  for (const g of groupDefs) {
    const row = await prisma.vehicleGroup.upsert({
      where: { tenantId_name: { tenantId: TENANT_ID, name: g.name } },
      update: { description: g.description, color: g.color },
      create: { tenantId: TENANT_ID, ...g },
    });
    groups.push(row);
  }

  // 3. Seed 2 ShiftGroups x 3 Shifts
  const shiftGroupNames = [
    { name: 'Standard 24x7 Logistics', description: 'Continuous 3-shift depot rotation' },
    { name: 'Cold Chain Overnight Ops', description: 'Refrigerated metro & regional shifts' },
  ];
  const shiftDefs = [
    { name: 'Morning', startAt: '06:00', endAt: '14:00', daysMask: 127 },
    { name: 'Evening', startAt: '14:00', endAt: '22:00', daysMask: 127 },
    { name: 'Night', startAt: '22:00', endAt: '06:00', daysMask: 127 },
  ];
  for (const sg of shiftGroupNames) {
    const groupRow = await prisma.shiftGroup.upsert({
      where: { tenantId_name: { tenantId: TENANT_ID, name: sg.name } },
      update: { description: sg.description },
      create: { tenantId: TENANT_ID, ...sg },
    });
    for (const s of shiftDefs) {
      await prisma.shift.upsert({
        where: { shiftGroupId_name: { shiftGroupId: groupRow.id, name: s.name } },
        update: { startAt: s.startAt, endAt: s.endAt, daysMask: s.daysMask },
        create: { shiftGroupId: groupRow.id, ...s },
      });
    }
  }

  // 4. Enrich 100 sample vehicles with Profile defaults ONLY (benchmark untouched!)
  const vehicles = await prisma.vehicle.findMany({
    where: { tenantId: TENANT_ID, deletedAt: null },
    orderBy: { registrationNumber: 'asc' },
    take: 100,
    select: { id: true, registrationNumber: true, isEv: true, make: true, model: true, fuelType: true },
  });

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    await prisma.vehicle.update({
      where: { id: v.id },
      data: {
        vehicleCategory: 'MOVABLE',
        fuelIdlingConsumptionLph: v.isEv ? 0 : 1.89,
        rfidTimeoutSec: 120,
        companyAverageL100Km: v.isEv ? 0 : 28.5,
        gpsWarrantyYears: 3,
        costBasedOn: i % 5 === 0 ? 'DURATION' : 'DISTANCE',
        weightSensorType: i % 10 === 0 ? 'SINGLE' : 'NONE',
        fuelSensorType: v.isEv ? 'NONE' : i % 3 === 0 ? 'SINGLE' : 'NONE',
        gSensorEnabled: i % 2 === 0,
        engineWorkHourConsideration: 'COMBINED',
        measurementTolerancePct: 2.5,
        consumptionTolerancePct: 5,
        lbsDetectionRadiusM: 500,
        minimumWorkingHours: 6,
        minimumDistanceKm: 40,
        deviceTimezone: 'Australia/Sydney',
        unitOfDistance: 'km',
        color: ['White', 'Silver', 'Navy', 'Charcoal'][i % 4],
        installationDate: new Date(Date.now() - (90 + i) * 86_400_000),
      },
    });

    const grp = v.isEv ? groups[3] : i % 4 === 0 ? groups[0] : i % 4 === 2 ? groups[2] : groups[1];
    await prisma.vehicleGroupMember.upsert({
      where: { groupId_vehicleId: { groupId: grp.id, vehicleId: v.id } },
      update: {},
      create: { groupId: grp.id, vehicleId: v.id },
    });
  }

  // 5. Bind sensors
  const bind = async (vehicleId, code, channelNo = 1, calibrationJson = null, workHourCalculation = false) => {
    const cat = byCode.get(code);
    if (!cat) return;
    await prisma.vehicleSensorBinding.upsert({
      where: { vehicleId_sensorCatalogId_channelNo: { vehicleId, sensorCatalogId: cat.id, channelNo } },
      update: { active: true, workHourCalculation },
      create: {
        tenantId: TENANT_ID,
        vehicleId,
        sensorCatalogId: cat.id,
        active: true,
        connectionType: cat.connectionType,
        readingType: cat.readingType,
        workHourCalculation,
        calibrationJson: calibrationJson ?? undefined,
        channelNo,
        unit: cat.defaultUnit,
      },
    });
  };

  for (const v of vehicles.slice(0, 30)) {
    await bind(v.id, 'IGNITION', 1, null, true);
    await bind(v.id, 'FUEL_LEVEL_ANALOG', 1, { minVoltage: 0.5, maxVoltage: 4.5, minLiters: 0, maxLiters: 300, offset: 0 });
    await bind(v.id, 'OVERSPEED', 1);
  }
  for (const v of vehicles.slice(30, 35)) {
    for (const c of ['CAN_ENGINE_HOURS', 'CAN_FUEL_RATE', 'CAN_SPEED', 'CAN_TOTAL_MILEAGE', 'ENGINE_RPM']) {
      await bind(v.id, c, 1, null, c === 'CAN_ENGINE_HOURS');
    }
  }
  const evs = vehicles.filter((v) => v.isEv).slice(0, 3);
  for (const v of evs) {
    for (const c of ['EV_BMS_SOC', 'EV_BMS_SOH', 'EV_BMS_CELL_TEMP']) {
      await bind(v.id, c, 1);
    }
  }
  for (const v of vehicles.slice(35, 40)) {
    for (const c of ['TEMP_PROBE_1', 'TEMP_PROBE_2', 'TEMP_PROBE_3', 'TEMP_PROBE_4']) {
      await bind(v.id, c, 1, { offset: 0, minC: -30, maxC: 50 });
    }
  }

  // 6. Seed 10 vehicle documents (2 expiring in 15d, 1 expired 10d ago, 7 valid)
  const docTypes = ['REGISTRATION', 'INSURANCE', 'FITNESS', 'PERMIT', 'ROADWORTHINESS'];
  const day = 86_400_000;
  for (let i = 0; i < 10 && i < vehicles.length; i++) {
    const v = vehicles[i];
    const expiryOffsetDays = i === 0 ? -10 : i === 1 || i === 2 ? 15 : 120 + i * 30;
    const status = expiryOffsetDays < 0 ? 'EXPIRED' : expiryOffsetDays <= 30 ? 'EXPIRING_SOON' : 'VALID';
    const docType = docTypes[i % docTypes.length];
    const code = `VW-DOC-${String(i + 1).padStart(3, '0')}`;
    await prisma.document.upsert({
      where: { tenantId_code: { tenantId: TENANT_ID, code } },
      update: {
        vehicleId: v.id,
        ownerType: 'VEHICLE',
        ownerId: v.id,
        expiryDate: new Date(Date.now() + expiryOffsetDays * day),
        status,
      },
      create: {
        tenantId: TENANT_ID,
        code,
        ownerType: 'VEHICLE',
        ownerId: v.id,
        vehicleId: v.id,
        name: `${v.registrationNumber} ${docType.charAt(0) + docType.slice(1).toLowerCase()}`,
        docType,
        number: `AU-${docType.slice(0, 3)}-${202600 + i}`,
        expiryDate: new Date(Date.now() + expiryOffsetDays * day),
        status,
      },
    });
  }

  const counts = {
    sensorCatalog: await prisma.sensorCatalog.count(),
    vehicleGroups: await prisma.vehicleGroup.count({ where: { tenantId: TENANT_ID } }),
    shiftGroups: await prisma.shiftGroup.count({ where: { tenantId: TENANT_ID } }),
    shifts: await prisma.shift.count(),
    sensorBindings: await prisma.vehicleSensorBinding.count({ where: { tenantId: TENANT_ID } }),
    vehicleDocs: await prisma.document.count({ where: { tenantId: TENANT_ID, code: { startsWith: 'VW-DOC-' } } }),
    vehiclesTotal: await prisma.vehicle.count({ where: { tenantId: TENANT_ID } }),
  };
  console.log('SEED_VEHICLE_WORKSPACE_COMPLETE:', JSON.stringify(counts));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
