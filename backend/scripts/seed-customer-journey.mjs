import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

const DEVICE_MODELS = [
  {
    brand: 'Teltonika',
    model: 'FMB920',
    protocol: 'teltonika',
    defaultPort: 5027,
    features: { gnss: true, ble: true, immobilizer: true, backupBattery: '170mAh', ipRating: 'IP54', inputs: '1 DIN, 1 AIN, 1 DOUT' },
    wiringDiagram: [
      { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 12V/24V (5A fuse)', note: 'Permanent battery feed' },
      { wire: 'GND (-)', color: 'Black', connectTo: 'Chassis ground bolt', note: 'Bare metal contact' },
      { wire: 'DIN1 (IGN)', color: 'Yellow', connectTo: 'Switched Ignition (ACC)', note: 'High when key ON' },
      { wire: 'DOUT1', color: 'Blue', connectTo: 'Immobilizer relay coil', note: 'Low-side switch 300mA' },
    ],
  },
  {
    brand: 'Teltonika',
    model: 'FMB140',
    protocol: 'teltonika',
    defaultPort: 5027,
    features: { gnss: true, canBus: 'LV-CAN200', immobilizer: true, backupBattery: '170mAh', ipRating: 'IP41', inputs: '3 DIN, 2 AIN, 2 DOUT, CAN' },
    wiringDiagram: [
      { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 12V/24V (5A fuse)', note: 'Permanent feed' },
      { wire: 'GND (-)', color: 'Black', connectTo: 'Chassis ground', note: 'Bare metal' },
      { wire: 'CAN_H', color: 'Brown', connectTo: 'Vehicle CAN High', note: 'Twisted pair' },
      { wire: 'CAN_L', color: 'Blue', connectTo: 'Vehicle CAN Low', note: 'Twisted pair' },
    ],
  },
  {
    brand: 'Teltonika',
    model: 'FMC130',
    protocol: 'teltonika',
    defaultPort: 5027,
    features: { gnss: true, lteCat1: true, ble: true, canAdapter: true, immobilizer: true, ipRating: 'IP41', inputs: '3 DIN, 2 AIN, 3 DOUT, 1-Wire' },
    wiringDiagram: [
      { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 12V/24V (5A fuse)', note: 'Permanent feed' },
      { wire: 'GND (-)', color: 'Black', connectTo: 'Chassis ground', note: 'Bare metal' },
      { wire: 'DIN1 (IGN)', color: 'Yellow', connectTo: 'Switched Ignition', note: 'Required for trips' },
      { wire: '1-Wire', color: 'Green', connectTo: 'iButton / Temp Probe', note: 'Cold-chain & RFID' },
    ],
  },
  {
    brand: 'Concox',
    model: 'JM-LL01',
    protocol: 'concox',
    defaultPort: 5023,
    features: { gnss: true, assetTracker: true, battery: '10000mAh', magneticMount: true, ipRating: 'IP65', lteCatM1: true },
    wiringDiagram: [
      { wire: 'Internal', color: '—', connectTo: 'Magnetic chassis mount', note: 'No hardwiring required' },
      { wire: 'USB-C', color: '—', connectTo: 'Charge port (5V 2A)', note: 'Pre-charge before deploy' },
    ],
  },
  {
    brand: 'Concox',
    model: 'GT06',
    protocol: 'concox',
    defaultPort: 5023,
    features: { gnss: true, sosButton: true, voiceMonitor: true, immobilizer: true, backupBattery: '450mAh' },
    wiringDiagram: [
      { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 9–36V (3A fuse)', note: 'Permanent feed' },
      { wire: 'GND (-)', color: 'Black', connectTo: 'Ground', note: 'Clean contact' },
      { wire: 'ACC', color: 'Orange', connectTo: 'Switched Ignition', note: 'Trip detection' },
      { wire: 'RELAY', color: 'Yellow', connectTo: 'Fuel/Starter relay', note: 'Safety immobilizer' },
    ],
  },
  {
    brand: 'Queclink',
    model: 'GV75',
    protocol: 'queclink',
    defaultPort: 5004,
    features: { gnss: true, ipRating: 'IP67', rugged: true, marineReady: true, immobilizer: true, backupBattery: '250mAh' },
    wiringDiagram: [
      { wire: 'PWR', color: 'Red', connectTo: 'Constant 8–32V (3A fuse)', note: 'Waterproof loom' },
      { wire: 'GND', color: 'Black', connectTo: 'Ground', note: 'Seal splice' },
      { wire: 'IGN', color: 'White', connectTo: 'Ignition', note: 'High when ON' },
    ],
  },
  {
    brand: 'CalAmp',
    model: 'LMU-3030',
    protocol: 'calamp',
    defaultPort: 5013,
    features: { gnss: true, obd2PlugPlay: true, harshDriving: true, dtcCodes: true, lteCat1: true },
    wiringDiagram: [
      { wire: 'OBD-II 16-pin', color: '—', connectTo: 'Vehicle diagnostic port', note: 'Zero-tool plug & play' },
    ],
  },
  {
    brand: 'Ruptela',
    model: 'FM-Eco4',
    protocol: 'ruptela',
    defaultPort: 5046,
    features: { gnss: true, fuelSensor: true, ecoDriving: true, geofence: true, ipRating: 'IP54', immobilizer: true },
    wiringDiagram: [
      { wire: 'VCC (+)', color: 'Red', connectTo: 'Constant 10–32V', note: 'Inline fuse' },
      { wire: 'GND (-)', color: 'Black', connectTo: 'Ground', note: 'Chassis bolt' },
      { wire: 'AIN1', color: 'Green', connectTo: 'Analog fuel level sender', note: '0–30V calibrated' },
    ],
  },
];

async function main() {
  console.log(`Seeding customer journey modules for tenant=${TENANT_ID}...`);

  // 1. Device models (global catalog, 8 models)
  const models = [];
  for (const m of DEVICE_MODELS) {
    const row = await prisma.gpsDeviceModel.upsert({
      where: { model: m.model },
      update: { brand: m.brand, protocol: m.protocol, defaultPort: m.defaultPort, features: m.features, wiringDiagram: m.wiringDiagram },
      create: m,
    });
    models.push(row);
  }

  // 2. Fetch existing devices, vehicles, drivers, technicians (do NOT modify vehicle count!)
  const devices = await prisma.gpsDevice.findMany({ where: { tenantId: TENANT_ID }, take: 20, orderBy: { createdAt: 'asc' } });
  const vehicles = await prisma.vehicle.findMany({ where: { tenantId: TENANT_ID, isEv: false }, take: 15, orderBy: { registrationNumber: 'asc' } });
  const technicians = await prisma.technician.findMany({ where: { tenantId: TENANT_ID }, take: 5 });
  const drivers = await prisma.driver.findMany({ where: { tenantId: TENANT_ID } });

  // 3. SIM cards (12 across 4 AU carriers, 2 >80% usage for alerts)
  const simSeeds = [
    { iccid: '8961010000000010011', carrier: 'Telstra IoT', apn: 'telstra.m2m', dataLimitMb: 500, dataUsedMb: 445, status: 'ACTIVE' },
    { iccid: '8961010000000010029', carrier: 'Telstra IoT', apn: 'telstra.m2m', dataLimitMb: 500, dataUsedMb: 210, status: 'ACTIVE' },
    { iccid: '8961010000000010037', carrier: 'Telstra IoT', apn: 'telstra.m2m', dataLimitMb: 1000, dataUsedMb: 340, status: 'ACTIVE' },
    { iccid: '8961020000000020011', carrier: 'Optus IoT', apn: 'yesinternet', dataLimitMb: 500, dataUsedMb: 420, status: 'ACTIVE' },
    { iccid: '8961020000000020029', carrier: 'Optus IoT', apn: 'yesinternet', dataLimitMb: 500, dataUsedMb: 165, status: 'ACTIVE' },
    { iccid: '8961020000000020037', carrier: 'Optus IoT', apn: 'yesinternet', dataLimitMb: 500, dataUsedMb: 0, status: 'SUSPENDED' },
    { iccid: '8961030000000030011', carrier: 'Vodafone IoT', apn: 'live.vodafone.com', dataLimitMb: 250, dataUsedMb: 112, status: 'ACTIVE' },
    { iccid: '8961030000000030029', carrier: 'Vodafone IoT', apn: 'live.vodafone.com', dataLimitMb: 250, dataUsedMb: 98, status: 'ACTIVE' },
    { iccid: '8961030000000030037', carrier: 'Vodafone IoT', apn: 'live.vodafone.com', dataLimitMb: 250, dataUsedMb: 250, status: 'EXPIRED' },
    { iccid: '8988228066600040011', carrier: '1NCE', apn: 'iot.1nce.net', dataLimitMb: 500, dataUsedMb: 84, status: 'ACTIVE' },
    { iccid: '8988228066600040029', carrier: '1NCE', apn: 'iot.1nce.net', dataLimitMb: 500, dataUsedMb: 62, status: 'ACTIVE' },
    { iccid: '8988228066600040037', carrier: '1NCE', apn: 'iot.1nce.net', dataLimitMb: 500, dataUsedMb: 41, status: 'ACTIVE' },
  ];
  for (let i = 0; i < simSeeds.length; i++) {
    const s = simSeeds[i];
    const dev = i < 8 ? devices[i] : null;
    await prisma.simCard.upsert({
      where: { tenantId_iccid: { tenantId: TENANT_ID, iccid: s.iccid } },
      update: { dataUsedMb: s.dataUsedMb, status: s.status },
      create: {
        tenantId: TENANT_ID,
        ...s,
        imsi: `5050${10000000000 + i}`,
        assignedToDeviceId: dev?.id ?? null,
        activatedAt: new Date(Date.now() - (90 - i * 5) * 86_400_000),
        expiresAt: new Date(Date.now() + (s.status === 'EXPIRED' ? -10 : 365) * 86_400_000),
      },
    });
  }

  // Link first 8 devices to models cleanly (additive field only)
  for (let i = 0; i < Math.min(8, devices.length); i++) {
    if (!devices[i].modelId) {
      await prisma.gpsDevice.update({
        where: { id: devices[i].id },
        data: { modelId: models[i % models.length].id, serialNumber: `SN-FP-${202600 + i}` },
      });
    }
  }

  // 4. Device installations across Kanban columns (idempotent check)
  const existingInst = await prisma.deviceInstallation.count({ where: { tenantId: TENANT_ID } });
  if (existingInst === 0 && devices.length >= 6) {
    const statuses = ['SCHEDULED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'COMPLETED', 'FAILED'];
    for (let i = 0; i < 6; i++) {
      await prisma.deviceInstallation.create({
        data: {
          tenantId: TENANT_ID,
          deviceId: devices[i].id,
          vehicleId: devices[i].vehicleId ?? vehicles[i]?.id ?? null,
          technicianId: technicians[i % Math.max(1, technicians.length)]?.id ?? null,
          scheduledAt: new Date(Date.now() + (i - 2) * 86_400_000),
          installedAt: statuses[i] === 'COMPLETED' ? new Date(Date.now() - i * 86_400_000) : null,
          verifiedOnlineAt: statuses[i] === 'COMPLETED' ? new Date(Date.now() - i * 43_200_000) : null,
          status: statuses[i],
          notes:
            statuses[i] === 'FAILED'
              ? 'CAN harness adapter pending — rescheduled for next depot window'
              : `Standard hardwire install (${models[i % models.length].model})`,
        },
      });
    }
  }

  // 5. Phase 3: Enrich Drivers (medical expiry, address, emergency contact, RAG score)
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i];
    const score = Number(d.safetyScore ?? 90);
    const ragStatus = score >= 85 ? 'GREEN' : score >= 70 ? 'AMBER' : 'RED';
    await prisma.driver.update({
      where: { id: d.id },
      data: {
        medicalExpiry: d.medicalExpiry ?? new Date(Date.now() + (45 + i * 25) * 86_400_000),
        rfidTagId: d.rfidTagId ?? d.rfidId ?? `RFID-AU-${1000 + i}`,
        emergencyContact: d.emergencyContact ?? `+61 4${10 + i} 555 ${100 + i}`,
        address: d.address ?? `${12 + i} Parramatta Rd, Sydney NSW 2000`,
        ragStatus,
        behaviorBreakdown: d.behaviorBreakdown ?? {
          harshBraking: i % 4,
          overspeedEvents: i % 3,
          idlingMinutes: 18 + i * 4,
          harshAcceleration: i % 3,
          weeklyDeltaPct: i % 2 === 0 ? 4.2 : -2.1,
        },
      },
    });
  }

  // 6. Phase 4: Service schedules, service records, vehicle compliance records
  const existingSchedules = await prisma.serviceSchedule.count({ where: { tenantId: TENANT_ID } });
  if (existingSchedules === 0 && vehicles.length >= 6) {
    for (let i = 0; i < 6; i++) {
      const v = vehicles[i];
      await prisma.serviceSchedule.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: v.id,
          serviceType: i % 2 === 0 ? 'A-Service (15,000 km Oil & Filters)' : 'Brake & Tyre Safety Inspection',
          intervalKm: i % 2 === 0 ? 15000 : 25000,
          intervalDays: 180,
          lastServiceAt: new Date(Date.now() - (120 + i * 10) * 86_400_000),
          lastServiceKm: Math.max(0, (v.odometerKm || 50000) - 11000),
          nextServiceAt: new Date(Date.now() + (i === 0 ? -3 : 18 + i * 14) * 86_400_000),
          nextServiceKm: (v.odometerKm || 50000) + (i === 0 ? -250 : 4000 + i * 1200),
          status: i === 0 ? 'OVERDUE' : i === 1 ? 'DUE_SOON' : 'UPCOMING',
        },
      });
      await prisma.serviceRecord.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: v.id,
          technicianId: technicians[i % Math.max(1, technicians.length)]?.id ?? null,
          serviceType: i % 2 === 0 ? 'Scheduled Logbook Service' : 'Brake Pad Replacement',
          costAud: 480 + i * 195,
          partsUsed: [{ sku: i % 2 === 0 ? 'FLT-OIL-01' : 'BRK-PAD-09', qty: 1 }],
          notes: 'Passed Sydney workshop inspection',
          odometerKm: Math.max(0, (v.odometerKm || 50000) - 11000),
          servicedAt: new Date(Date.now() - (120 + i * 10) * 86_400_000),
        },
      });
    }
  }

  const existingComp = await prisma.vehicleComplianceRecord.count({ where: { tenantId: TENANT_ID } });
  if (existingComp === 0 && vehicles.length >= 6) {
    const cats = ['REGISTRATION', 'INSURANCE', 'INSPECTION'];
    for (let i = 0; i < 6; i++) {
      for (const cat of cats) {
        const daysLeft = cat === 'REGISTRATION' && i === 0 ? 18 : 28 + i * 22;
        await prisma.vehicleComplianceRecord.create({
          data: {
            tenantId: TENANT_ID,
            vehicleId: vehicles[i].id,
            category: cat,
            provider: cat === 'REGISTRATION' ? 'Service NSW' : cat === 'INSURANCE' ? 'Allianz AU Fleet' : 'NHVR Approved Inspector',
            policyNumber: `${cat.slice(0, 3)}-${202600 + i}`,
            certificateType: cat === 'INSPECTION' ? 'HVNL Pink/Brown Slip' : null,
            expiryDate: new Date(Date.now() + daysLeft * 86_400_000),
            autoRenew: i % 2 === 0,
            status: daysLeft <= 30 ? 'EXPIRING_SOON' : 'VALID',
          },
        });
      }
    }
  }

  // 7. Phase 8: Fuel theft detection events
  const existingTheft = await prisma.fuelTheftEvent.count({ where: { tenantId: TENANT_ID } });
  if (existingTheft === 0 && vehicles.length >= 3) {
    for (let i = 0; i < 3; i++) {
      await prisma.fuelTheftEvent.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: vehicles[i].id,
          detectedAt: new Date(Date.now() - (i + 1) * 48 * 3_600_000),
          dropPercent: 18.4 + i * 4.2,
          litersDropped: 28 + i * 9,
          latitude: -33.8688 - i * 0.04,
          longitude: 151.02 + i * 0.05,
          evidence: { sensorType: 'CAPACITIVE', beforePct: 78 - i * 4, afterPct: 56 - i * 7, refuelDetected: false, vehicleMoving: false },
          status: i === 2 ? 'REVIEWED' : 'OPEN',
        },
      });
    }
  }

  // 8. Phase 10: Fuel card & toll transactions
  const existingCards = await prisma.fuelCardTransaction.count({ where: { tenantId: TENANT_ID } });
  if (existingCards === 0 && vehicles.length >= 4) {
    const providers = ['AMPOL', 'BP', 'CALTEX', 'VIVA'];
    for (let i = 0; i < 8; i++) {
      const isMatched = i < 5;
      await prisma.fuelCardTransaction.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: isMatched ? vehicles[i % vehicles.length].id : null,
          provider: providers[i % providers.length],
          cardNumber: `****-${1000 + (i % 4)}`,
          transactionAt: new Date(Date.now() - i * 36 * 3_600_000),
          liters: 58 + i * 7,
          amountAud: Number(((58 + i * 7) * 1.94).toFixed(2)),
          station: ['Ampol Eastern Creek', 'BP Port Botany', 'Caltex Bankstown', 'Viva Shell Penrith'][i % 4],
          matchedStatus: isMatched ? 'MATCHED' : 'UNMATCHED',
        },
      });
    }
  }

  const existingTolls = await prisma.tollTransaction.count({ where: { tenantId: TENANT_ID } });
  if (existingTolls === 0 && vehicles.length >= 4) {
    const tProviders = ['LINKT', 'ETOLL', 'NORTHCONNEX'];
    const gantries = ['M4 WestConnex Homebush', 'Sydney Harbour Bridge', 'NorthConnex Pennant Hills', 'M5 East Bexley'];
    for (let i = 0; i < 8; i++) {
      await prisma.tollTransaction.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: vehicles[i % vehicles.length].id,
          provider: tProviders[i % tProviders.length],
          tagNumber: `TAG-NSW-${400 + (i % 4)}`,
          gantry: gantries[i % gantries.length],
          crossedAt: new Date(Date.now() - i * 24 * 3_600_000),
          amountAud: Number((6.4 + (i % 3) * 4.25).toFixed(2)),
          allocated: i < 6,
        },
      });
    }
  }

  const counts = {
    vehicles: await prisma.vehicle.count({ where: { tenantId: TENANT_ID, deletedAt: null } }),
    deviceModels: await prisma.gpsDeviceModel.count(),
    simCards: await prisma.simCard.count({ where: { tenantId: TENANT_ID } }),
    installations: await prisma.deviceInstallation.count({ where: { tenantId: TENANT_ID } }),
    serviceSchedules: await prisma.serviceSchedule.count({ where: { tenantId: TENANT_ID } }),
    complianceRecords: await prisma.vehicleComplianceRecord.count({ where: { tenantId: TENANT_ID } }),
    fuelTheftEvents: await prisma.fuelTheftEvent.count({ where: { tenantId: TENANT_ID } }),
    fuelCardTransactions: await prisma.fuelCardTransaction.count({ where: { tenantId: TENANT_ID } }),
    tollTransactions: await prisma.tollTransaction.count({ where: { tenantId: TENANT_ID } }),
  };
  console.log('SEED_COMPLETE:', JSON.stringify(counts));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
