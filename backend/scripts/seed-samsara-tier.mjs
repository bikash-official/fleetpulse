import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';

async function main() {
  console.log(`Seeding Samsara-tier enterprise modules for tenant=${TENANT_ID}...`);
  const vehicles = await prisma.vehicle.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 20, orderBy: { registrationNumber: 'asc' } });
  const drivers = await prisma.driver.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 12 });
  const techs = await prisma.technician.findMany({ where: { tenantId: TENANT_ID }, take: 5 });
  const parts = await prisma.part.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 25 });
  const vendors = await prisma.vendor.findMany({ where: { tenantId: TENANT_ID, deletedAt: null }, take: 8 });
  const dashcams = await prisma.dashcamDevice.findMany({ where: { tenantId: TENANT_ID }, take: 6 });

  // Phase 1: Video Events (ensure >= 50) & Coaching Sessions (10: 5 ACK, 3 PENDING, 2 DISPUTED)
  const existingVidEvents = await prisma.videoEvent.count({ where: { tenantId: TENANT_ID } });
  if (existingVidEvents < 50 && dashcams.length > 0) {
    const types = ['HARSH_BRAKE', 'COLLISION', 'DROWSINESS', 'PHONE_USE', 'SEATBELT', 'SMOKING', 'FOLLOWING_TOO_CLOSE'];
    for (let i = existingVidEvents; i < 50; i++) {
      const start = new Date(Date.now() - (i + 1) * 3_600_000 * 6);
      await prisma.videoEvent.create({
        data: {
          tenantId: TENANT_ID,
          dashcamId: dashcams[i % dashcams.length].id,
          driverId: drivers[i % Math.max(1, drivers.length)]?.id ?? null,
          type: types[i % types.length],
          startAt: start,
          endAt: new Date(start.getTime() + 18_000),
          videoUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          thumbnailUrl: '/icons/icon-192.png',
          aiConfidence: Number((0.72 + (i % 25) * 0.01).toFixed(2)),
          coachingAssigned: i < 10,
          reviewedBy: i < 18 ? 'sarah.jenkins@fleetpulse.com.au' : null,
          reviewedAt: i < 18 ? new Date(start.getTime() + 3_600_000) : null,
        },
      });
    }
  }
  const existingCs = await prisma.coachingSession.count({ where: { tenantId: TENANT_ID } });
  if (existingCs === 0 && drivers.length >= 5) {
    const evts = await prisma.videoEvent.findMany({ where: { tenantId: TENANT_ID }, take: 10 });
    const statuses = ['ACKNOWLEDGED', 'ACKNOWLEDGED', 'ACKNOWLEDGED', 'ACKNOWLEDGED', 'ACKNOWLEDGED', 'PENDING', 'PENDING', 'PENDING', 'DISPUTED', 'DISPUTED'];
    for (let i = 0; i < 10; i++) {
      await prisma.coachingSession.create({
        data: {
          tenantId: TENANT_ID,
          driverId: drivers[i % drivers.length].id,
          videoEventId: evts[i]?.id ?? null,
          managerNotes: `Coach on ${evts[i]?.type ?? 'HARSH_BRAKE'} — maintain 4-second following gap.`,
          status: statuses[i],
          driverAcknowledgedAt: statuses[i] === 'ACKNOWLEDGED' ? new Date() : null,
          disputeNote: statuses[i] === 'DISPUTED' ? 'Emergency swerve to avoid debris in lane 2.' : null,
          improvementScore: statuses[i] === 'ACKNOWLEDGED' ? 4.4 : null,
        },
      });
    }
  }

  // Phase 3: Work Orders (20), Purchase Orders (5), extend parts reorder flags
  const existingWo = await prisma.workOrder.count({ where: { tenantId: TENANT_ID } });
  if (existingWo === 0 && vehicles.length >= 10) {
    const statuses = ['OPEN', 'OPEN', 'IN_PROGRESS', 'WAITING_PARTS', 'COMPLETED'];
    const priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
    for (let i = 0; i < 20; i++) {
      const hours = 1.5 + (i % 5) * 1.25;
      const totalCost = Number((hours * 115 + (i % 4) * 190).toFixed(2));
      await prisma.workOrder.create({
        data: {
          tenantId: TENANT_ID,
          code: `WO-2026-${String(i + 1).padStart(3, '0')}`,
          vehicleId: vehicles[i % vehicles.length].id,
          technicianId: techs[i % Math.max(1, techs.length)]?.id ?? null,
          title: ['Brake Pad Service', 'GPS Harness Check', 'Alternator Replacement', 'Oil & Filter A-Service', 'Tyre Rotation & Alignment'][i % 5],
          priority: priorities[i % priorities.length],
          status: statuses[i % statuses.length],
          laborHours: hours,
          laborRate: 115,
          totalCost,
          approvalRequired: totalCost >= 1000,
          scheduledAt: new Date(Date.now() + (i - 5) * 86_400_000),
          completedAt: statuses[i % statuses.length] === 'COMPLETED' ? new Date() : null,
        },
      });
    }
  }
  const existingPo = await prisma.purchaseOrder.count({ where: { tenantId: TENANT_ID } });
  if (existingPo === 0 && vendors.length > 0 && parts.length > 0) {
    for (let i = 0; i < 5; i++) {
      const p = parts[i % parts.length];
      await prisma.purchaseOrder.create({
        data: {
          tenantId: TENANT_ID,
          code: `PO-2026-${String(i + 1).padStart(3, '0')}`,
          supplierId: vendors[i % vendors.length].id,
          partsJson: [{ partId: p.id, sku: p.sku, name: p.name, qty: 12, unitCost: p.unitPriceAud }],
          totalCost: Number((12 * p.unitPriceAud).toFixed(2)),
          status: ['DRAFT', 'SUBMITTED', 'APPROVED', 'RECEIVED', 'SUBMITTED'][i],
          orderedAt: new Date(Date.now() - i * 3 * 86_400_000),
        },
      });
    }
  }

  // Phase 4: Fuel Card Mappings (10)
  for (let i = 0; i < Math.min(10, vehicles.length); i++) {
    const card = `7082-0041-${1000 + i}`;
    await prisma.fuelCardMapping.upsert({
      where: { tenantId_cardNumber: { tenantId: TENANT_ID, cardNumber: card } },
      update: { vehicleId: vehicles[i].id, registrationNumber: vehicles[i].registrationNumber },
      create: {
        tenantId: TENANT_ID,
        provider: ['AMPOL', 'BP', 'CALTEX', 'VIVA'][i % 4],
        cardNumber: card,
        vehicleId: vehicles[i].id,
        registrationNumber: vehicles[i].registrationNumber,
      },
    });
  }

  // Phase 5: Coaching Programs (3), Assignments (15), Feedback (20)
  const existingProg = await prisma.coachingProgram.count({ where: { tenantId: TENANT_ID } });
  if (existingProg === 0 && drivers.length > 0) {
    const progDefs = [
      { name: 'Harsh Braking Reduction', description: '14-day distance & anticipation coaching program.', durationDays: 14, triggersJson: { harshBrakingWeekly: 3 } },
      { name: 'Speed Compliance', description: 'Cruise control & motorway limit discipline.', durationDays: 21, triggersJson: { overspeedWeekly: 2 } },
      { name: 'Fuel Efficiency Mastery', description: 'Idle reduction & smooth throttle control.', durationDays: 30, triggersJson: { idlingMinDaily: 30 } },
    ];
    const progs = [];
    for (const def of progDefs) {
      progs.push(await prisma.coachingProgram.create({ data: { tenantId: TENANT_ID, ...def } }));
    }
    for (let i = 0; i < 15; i++) {
      const a = await prisma.coachingAssignment.create({
        data: {
          tenantId: TENANT_ID,
          driverId: drivers[i % drivers.length].id,
          programId: progs[i % progs.length].id,
          dueDate: new Date(Date.now() + (i - 3) * 86_400_000),
          status: ['ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE'][i % 4],
          assignedBy: 'sarah.jenkins@fleetpulse.com.au',
          managerFeedback: 'Focus on smooth deceleration approaching Port Botany ramps.',
        },
      });
      await prisma.coachingFeedback.create({
        data: {
          assignmentId: a.id,
          type: i % 3 === 0 ? 'POSITIVE' : 'CONSTRUCTIVE',
          message: i % 3 === 0 ? 'Reduced harsh braking 19% week-over-week.' : 'Keep 4s buffer in wet Sydney traffic.',
        },
      });
    }
  }

  // Phase 6: Assets (20), BLE Beacons (15), Asset Movements (30)
  const existingAssets = await prisma.asset.count({ where: { tenantId: TENANT_ID } });
  if (existingAssets === 0) {
    const types = ['TRAILER', 'GENERATOR', 'TOOL', 'CONTAINER', 'OTHER'];
    const createdAssets = [];
    for (let i = 0; i < 20; i++) {
      const a = await prisma.asset.create({
        data: {
          tenantId: TENANT_ID,
          name: `${types[i % types.length]} #${String(i + 1).padStart(2, '0')}`,
          type: types[i % types.length],
          serialNumber: `AST-AU-${3000 + i}`,
          status: ['AVAILABLE', 'IN_USE', 'MAINTENANCE', 'AVAILABLE'][i % 4],
          lastLocation: ['Port Botany Yard', 'Western Sydney Depot', 'Bankstown Hub', 'Melbourne Laverton'][i % 4],
          lastLatitude: -33.8688 - (i % 6) * 0.03,
          lastLongitude: 151.02 + (i % 6) * 0.04,
          lastSeenAt: new Date(Date.now() - i * 3_600_000),
          assignedToVehicleId: i % 2 === 0 ? vehicles[i % Math.max(1, vehicles.length)]?.id ?? null : null,
        },
      });
      createdAssets.push(a);
    }
    for (let i = 0; i < 15; i++) {
      await prisma.bLEBeacon.create({
        data: {
          tenantId: TENANT_ID,
          assetId: createdAssets[i].id,
          uuid: `F7826DA6-4FA2-4E98-8024-BC5B71E089${String(i).padStart(2, '0')}`,
          major: 100,
          minor: i + 1,
          batteryLevel: Math.max(18, 98 - i * 5),
          rssi: -55 - (i % 25),
          lastSeenAt: new Date(Date.now() - i * 1_800_000),
        },
      });
    }
    for (let i = 0; i < 30; i++) {
      await prisma.assetMovement.create({
        data: {
          assetId: createdAssets[i % createdAssets.length].id,
          fromLocation: 'Port Botany Yard',
          toLocation: ['Western Sydney Depot', 'Bankstown Hub', 'Ryde Site'][i % 3],
          movedAt: new Date(Date.now() - i * 86_400_000),
          movedBy: 'dispatch.sydney@fleetpulse.com.au',
        },
      });
    }
  }

  // Phase 7: Carbon / ESG Emissions (120 daily summary rows spanning 12 months) + 4 quarterly reports
  const existingEm = await prisma.emissionRecord.count({ where: { tenantId: TENANT_ID } });
  if (existingEm === 0 && vehicles.length >= 10) {
    for (let i = 0; i < 120; i++) {
      const date = new Date(Date.now() - i * 3 * 86_400_000);
      await prisma.emissionRecord.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: vehicles[i % 10].id,
          date,
          co2Kg: Number((42 + (i % 18) * 3.4).toFixed(1)),
          scope: i % 10 === 0 ? 'SCOPE_2' : 'SCOPE_1',
          source: i % 10 === 0 ? 'ELECTRICITY' : 'FUEL',
          calculationMethod: i % 10 === 0 ? 'ACTIVITY_BASED' : 'FUEL_BASED',
        },
      });
    }
    for (let q = 1; q <= 4; q++) {
      await prisma.sustainabilityReport.create({
        data: {
          tenantId: TENANT_ID,
          periodStart: new Date(`2026-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`),
          periodEnd: new Date(`2026-${String(q * 3).padStart(2, '0')}-28`),
          totalCo2Kg: Number((18400 - q * 850).toFixed(1)),
          co2PerKm: Number((0.31 - q * 0.015).toFixed(3)),
          co2PerVehicle: Number((19.2 - q * 0.9).toFixed(1)),
          reductionTarget: 12,
          actualReduction: Number((2.5 * q).toFixed(1)),
          status: q < 4 ? 'PUBLISHED' : 'DRAFT',
        },
      });
    }
  }

  // Phase 9: US ELD Records (50), HOS Violations (5), IFTA Records (4)
  const existingEld = await prisma.eLDRecord.count({ where: { tenantId: TENANT_ID } });
  if (existingEld === 0 && drivers.length >= 5) {
    const statuses = ['OFF_DUTY', 'SLEEPER_BERTH', 'DRIVING', 'ON_DUTY_NOT_DRIVING'];
    for (let i = 0; i < 50; i++) {
      const start = new Date(Date.now() - i * 8 * 3_600_000);
      await prisma.eLDRecord.create({
        data: {
          tenantId: TENANT_ID,
          driverId: drivers[i % drivers.length].id,
          vehicleId: vehicles[i % Math.max(1, vehicles.length)]?.id ?? null,
          date: start,
          dutyStatus: statuses[i % statuses.length],
          startAt: start,
          endAt: new Date(start.getTime() + 4 * 3_600_000),
          odometerStart: 120000 + i * 210,
          odometerEnd: 120210 + i * 210,
          locationStart: ['Los Angeles, CA', 'Phoenix, AZ', 'Dallas, TX', 'Reno, NV'][i % 4],
        },
      });
    }
    for (let i = 0; i < 5; i++) {
      await prisma.hOSViolation.create({
        data: {
          tenantId: TENANT_ID,
          driverId: drivers[i % drivers.length].id,
          type: ['ELEVEN_HOUR_RULE', 'FOURTEEN_HOUR_RULE', 'SIXTY_HOUR_RULE', 'THIRTY_MIN_BREAK'][i % 4],
          occurredAt: new Date(Date.now() - (i + 1) * 86_400_000 * 3),
          resolvedAt: i < 2 ? new Date() : null,
          resolution: i < 2 ? 'Driver rest break verified' : null,
        },
      });
    }
    const jur = ['CA', 'AZ', 'TX', 'NV'];
    for (let q = 0; q < 4; q++) {
      await prisma.iFTARecord.create({
        data: {
          tenantId: TENANT_ID,
          vehicleId: vehicles[q]?.id ?? null,
          quarter: `2026-Q${q + 1}`,
          jurisdiction: jur[q],
          distanceKm: 4200 + q * 480,
          fuelLiters: 1260 + q * 110,
          fuelType: 'DIESEL',
          taxRate: 0.42 + q * 0.04,
          taxAmount: Number(((1260 + q * 110) * (0.42 + q * 0.04)).toFixed(2)),
        },
      });
    }
  }

  // Phase 10: Yards (2: Sydney & Melbourne), Parking Spots (50), Gate Events (40), Yard Moves (15)
  const existingYards = await prisma.yard.count({ where: { tenantId: TENANT_ID } });
  if (existingYards === 0) {
    const syd = await prisma.yard.create({ data: { tenantId: TENANT_ID, name: 'Sydney Western Depot', address: '42 Eastern Creek Dr, Eastern Creek NSW', capacity: 25, currentOccupancy: 14 } });
    const mel = await prisma.yard.create({ data: { tenantId: TENANT_ID, name: 'Melbourne Laverton Hub', address: '18 Doherty Rd, Laverton North VIC', capacity: 25, currentOccupancy: 11 } });
    const spotTypes = ['TRUCK', 'TRAILER', 'CAR', 'EV_CHARGING'];
    for (const [yIdx, y] of [syd, mel].entries()) {
      for (let i = 0; i < 25; i++) {
        const occ = i < (yIdx === 0 ? 14 : 11);
        const type = spotTypes[i % spotTypes.length];
        await prisma.parkingSpot.create({
          data: {
            yardId: y.id,
            name: `${yIdx === 0 ? 'SYD' : 'MEL'}-${String(i + 1).padStart(2, '0')}`,
            type,
            occupied: occ,
            occupiedSince: occ ? new Date(Date.now() - i * 3_600_000) : null,
            chargingStatus: type === 'EV_CHARGING' ? (occ ? 'CHARGING' : 'READY') : null,
            etaFullMin: type === 'EV_CHARGING' && occ ? 45 + i * 3 : null,
          },
        });
      }
      for (let i = 0; i < 20; i++) {
        await prisma.gateEvent.create({
          data: {
            yardId: y.id,
            vehicleId: vehicles[i % Math.max(1, vehicles.length)]?.id ?? null,
            driverId: drivers[i % Math.max(1, drivers.length)]?.id ?? null,
            type: i % 2 === 0 ? 'ENTRY' : 'EXIT',
            gateNumber: `Gate ${(i % 2) + 1}`,
            timestamp: new Date(Date.now() - i * 7_200_000),
          },
        });
      }
    }
  }

  console.log('SAMSARA_SEED_COMPLETE:', JSON.stringify({
    vehicles: await prisma.vehicle.count({ where: { tenantId: TENANT_ID, deletedAt: null } }),
    videoEvents: await prisma.videoEvent.count({ where: { tenantId: TENANT_ID } }),
    coachingSessions: await prisma.coachingSession.count({ where: { tenantId: TENANT_ID } }),
    workOrders: await prisma.workOrder.count({ where: { tenantId: TENANT_ID } }),
    purchaseOrders: await prisma.purchaseOrder.count({ where: { tenantId: TENANT_ID } }),
    fuelCardMappings: await prisma.fuelCardMapping.count({ where: { tenantId: TENANT_ID } }),
    coachingPrograms: await prisma.coachingProgram.count({ where: { tenantId: TENANT_ID } }),
    assets: await prisma.asset.count({ where: { tenantId: TENANT_ID } }),
    emissions: await prisma.emissionRecord.count({ where: { tenantId: TENANT_ID } }),
    eldRecords: await prisma.eLDRecord.count({ where: { tenantId: TENANT_ID } }),
    yards: await prisma.yard.count({ where: { tenantId: TENANT_ID } }),
  }));
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
