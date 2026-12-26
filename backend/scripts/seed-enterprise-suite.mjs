// Additive idempotent seed for Enterprise Suite (Tasks 1-11) — NEVER modifies the 957 benchmark vehicles!
import { PrismaClient } from '@prisma/client';

const TENANT_ID = 'tenant_fleetpulse_sydney';

async function main() {
  const prisma = new PrismaClient();
  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({ where: { tenantId: TENANT_ID }, take: 40, select: { id: true, registrationNumber: true, odometerKm: true } }),
    prisma.driver.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 12, select: { id: true, name: true } }),
  ]);

  const now = Date.now();

  // 1. DVIR: 60 reports (40 PASS, 15 CONDITIONAL, 5 FAIL)
  const dvirCount = await prisma.dvirReport.count({ where: { tenantId: TENANT_ID } });
  if (dvirCount < 60) {
    const rows = [];
    for (let i = 0; i < 60; i++) {
      const status = i < 40 ? 'PASS' : i < 55 ? 'CONDITIONAL' : 'FAIL';
      const defects =
        status === 'PASS'
          ? []
          : status === 'CONDITIONAL'
            ? [{ component: 'Wipers', severity: 'MINOR', note: 'Slight streaking on driver blade', photoUrl: null }]
            : [{ component: 'Brakes', severity: 'CRITICAL', note: 'Air pressure drop below HVNL threshold', photoUrl: null }];
      rows.push({
        tenantId: TENANT_ID,
        driverId: drivers[i % drivers.length]?.id ?? null,
        vehicleId: vehicles[i % vehicles.length].id,
        type: i % 3 === 0 ? 'POST_TRIP' : i % 7 === 0 ? 'ENCOUNTER' : 'PRE_TRIP',
        status,
        defects,
        odometerKm: Math.round(vehicles[i % vehicles.length].odometerKm + i * 115),
        submittedAt: new Date(now - i * 3600000 * 3),
        reviewedAt: status === 'PASS' ? new Date(now - i * 3600000 * 2) : null,
        reviewedBy: status === 'PASS' ? 'ops@fleetpulse.com.au' : null,
      });
    }
    await prisma.dvirReport.createMany({ data: rows });
  }

  // 2. Video Telematics: 6 Dashcams + 24 VideoEvents (8 harsh brake, 6 collision, 5 drowsiness, 5 phone)
  const camCount = await prisma.dashcamDevice.count({ where: { tenantId: TENANT_ID } });
  let cams = await prisma.dashcamDevice.findMany({ where: { tenantId: TENANT_ID } });
  if (camCount < 6) {
    for (let i = 0; i < 6; i++) {
      await prisma.dashcamDevice.upsert({
        where: { tenantId_serial: { tenantId: TENANT_ID, serial: `FP-CAM-${1001 + i}` } },
        update: {},
        create: {
          tenantId: TENANT_ID,
          vehicleId: vehicles[i].id,
          serial: `FP-CAM-${1001 + i}`,
          type: i % 3 === 0 ? 'DUAL' : i % 3 === 1 ? 'ROAD_FACING' : 'DRIVER_FACING',
          streamUrl: `https://streams.fleetpulse.com.au/hls/cam-${1001 + i}.m3u8`,
          lastEventAt: new Date(now - i * 7200000),
        },
      });
    }
    cams = await prisma.dashcamDevice.findMany({ where: { tenantId: TENANT_ID } });
  }
  const veCount = await prisma.videoEvent.count({ where: { tenantId: TENANT_ID } });
  if (veCount < 24 && cams.length > 0) {
    const types = [
      ...Array(8).fill('HARSH_BRAKE'),
      ...Array(6).fill('COLLISION'),
      ...Array(5).fill('DROWSINESS'),
      ...Array(5).fill('PHONE'),
    ];
    await prisma.videoEvent.createMany({
      data: types.map((type, i) => ({
        tenantId: TENANT_ID,
        dashcamId: cams[i % cams.length].id,
        type,
        startAt: new Date(now - (i + 1) * 5400000),
        endAt: new Date(now - (i + 1) * 5400000 + 30000),
        videoUrl: null,
        thumbnailUrl: null,
        aiConfidence: Number((0.76 + (i % 5) * 0.045).toFixed(2)),
      })),
    });
  }

  // 3. Customer Portal + ePOD: 8 Customers + 40 Shipments (30 DELIVERED, 7 IN_TRANSIT, 3 FAILED)
  const customerNames = [
    'Woolworths Fresh Sydney',
    'Coles Cold Chain NSW',
    'Bunnings Trade West',
    'JB Hi-Fi Distribution',
    'Harvey Norman Logistics',
    'Metcash Foodservice',
    'AusPost Parcel Partner',
    'Linfox Sub-Contract',
  ];
  const customers = [];
  for (let i = 0; i < customerNames.length; i++) {
    const email = `receiving+${i + 1}@au-client${i + 1}.com.au`;
    const c = await prisma.customer.upsert({
      where: { tenantId_email: { tenantId: TENANT_ID, email } },
      update: {},
      create: {
        tenantId: TENANT_ID,
        name: customerNames[i],
        email,
        phone: `+61 2 9000 ${1100 + i}`,
        address: `${10 + i * 4} Logistics Pkwy, Sydney NSW`,
      },
    });
    customers.push(c);
  }
  const shipCount = await prisma.shipment.count({ where: { tenantId: TENANT_ID } });
  if (shipCount < 40) {
    const statuses = [...Array(30).fill('DELIVERED'), ...Array(7).fill('IN_TRANSIT'), ...Array(3).fill('FAILED')];
    for (let i = 0; i < 40; i++) {
      const code = `SHP-${String(1001 + i)}`;
      const status = statuses[i];
      await prisma.shipment.upsert({
        where: { tenantId_code: { tenantId: TENANT_ID, code } },
        update: {},
        create: {
          tenantId: TENANT_ID,
          code,
          customerId: customers[i % customers.length].id,
          vehicleId: vehicles[i % vehicles.length].id,
          driverId: drivers[i % drivers.length]?.id ?? null,
          pickupAddress: 'Port Botany Container Park, NSW',
          deliveryAddress: `${20 + i} Industrial Rd, Western Sydney NSW`,
          status,
          eta: new Date(now + (status === 'IN_TRANSIT' ? 2 + i : -i) * 3600000),
          podNote: status === 'DELIVERED' ? 'Signed by dock supervisor — intact' : status === 'FAILED' ? 'Dock closed — reschedule' : null,
          deliveredAt: status === 'DELIVERED' ? new Date(now - i * 7200000) : null,
        },
      });
    }
  }

  // 4. Route Optimization: 12 sample routes
  const routeCount = await prisma.plannedRoute.count({ where: { tenantId: TENANT_ID } });
  if (routeCount < 12) {
    const corridors = ['Sydney Metro', 'Western Sydney', 'Blue Mountains'];
    await prisma.plannedRoute.createMany({
      data: Array.from({ length: 12 }, (_, i) => {
        const stops = [
          { name: 'Port Botany Hub', lat: -33.9722, lon: 151.2248 },
          { name: 'Parramatta Depot', lat: -33.8151, lon: 151.0011 },
          { name: 'Blacktown Hub', lat: -33.7668, lon: 150.9051 },
          { name: 'Penrith Yard', lat: -33.7511, lon: 150.6942 },
        ];
        const orig = Number((78 + i * 3.5).toFixed(1));
        const opt = Number((orig * 0.81).toFixed(1));
        return {
          tenantId: TENANT_ID,
          name: `${corridors[i % 3]} Run #${i + 1}`,
          corridor: corridors[i % 3],
          vehicleId: vehicles[i % vehicles.length].id,
          driverId: drivers[i % drivers.length]?.id ?? null,
          stopsJson: stops,
          optimizedOrderJson: stops,
          originalDistanceKm: orig,
          optimizedDistanceKm: opt,
          fuelSavedPct: Number((((orig - opt) / orig) * 100).toFixed(1)),
          status: i < 4 ? 'DISPATCHED' : 'DRAFT',
        };
      }),
    });
  }

  // 5. AI Predictive Maintenance: 8 heuristic-v1 predictions (3 HIGH, 5 MEDIUM)
  const predCount = await prisma.maintenancePrediction.count({ where: { tenantId: TENANT_ID } });
  if (predCount < 8) {
    const comps = ['Brake Pads', 'Starter Battery', 'DPF Filter', 'Alternator', 'Cooling Fan', 'Tyre Tread Rear', 'Injector Rail', 'EV Pack Coolant'];
    await prisma.maintenancePrediction.createMany({
      data: comps.map((component, i) => ({
        tenantId: TENANT_ID,
        vehicleId: vehicles[i % vehicles.length].id,
        component,
        predictedFailureDate: new Date(now + (12 + i * 8) * 86400000),
        confidence: i < 3 ? 'HIGH' : 'MEDIUM',
        score: i < 3 ? 0.86 - i * 0.03 : 0.68 - (i - 3) * 0.04,
        factorsJson: { odometerKm: Math.round(vehicles[i].odometerKm + 42000), faultCodeCount: i < 3 ? 3 : 1, daysSinceService: 165 + i * 14 },
        modelVersion: 'heuristic-v1',
        status: 'OPEN',
      })),
    });
  }

  // 6. Custom Report Builder: 3 sample templates
  const tplCount = await prisma.reportTemplate.count({ where: { tenantId: TENANT_ID } });
  if (tplCount < 3) {
    await prisma.reportTemplate.createMany({
      data: [
        {
          tenantId: TENANT_ID,
          name: 'Executive Morning Pack',
          type: 'CUSTOM',
          widgetsJson: [
            { id: 'w1', type: 'KPI', source: 'availability', title: 'Fleet Availability %' },
            { id: 'w2', type: 'TABLE', source: 'total-activity', title: 'Active Vehicle Summary' },
            { id: 'w3', type: 'CHART', source: 'fuel-shift-economy', title: 'Shift Fuel Economy' },
          ],
        },
        {
          tenantId: TENANT_ID,
          name: 'Compliance & HVNL Audit',
          type: 'CUSTOM',
          widgetsJson: [
            { id: 'w1', type: 'TABLE', source: 'dvir', title: 'Recent DVIR Exceptions' },
            { id: 'w2', type: 'TABLE', source: 'hos-violations', title: 'NHVR Fatigue Violations' },
          ],
        },
        {
          tenantId: TENANT_ID,
          name: 'Cold-Chain & Load Ops',
          type: 'CUSTOM',
          widgetsJson: [
            { id: 'w1', type: 'TABLE', source: 'temp-summary', title: 'Probe Temperatures' },
            { id: 'w2', type: 'TABLE', source: 'load-weight', title: 'Axle Load Status' },
          ],
        },
      ],
    });
  }

  await prisma.$disconnect();
  console.log('Enterprise Suite seed complete (DVIR=60, Cams=6, VideoEvents=24, Customers=8, Shipments=40, Routes=12, Preds=8, Templates=3).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
