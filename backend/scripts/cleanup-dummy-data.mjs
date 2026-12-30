/**
 * Safe, opt-in dummy data cleanup script (DRY-RUN BY DEFAULT).
 *
 * Refuses to run against `fleetdb` (957-vehicle benchmark DB) unless
 * --allow-fleetdb is explicitly provided.
 *
 * Usage:
 *   # Preview counts only (safe, makes zero changes):
 *   DATABASE_URL="postgresql://..." node scripts/cleanup-dummy-data.mjs
 *
 *   # Delete dummy rows while keeping a live physical tracker (e.g. FMC130):
 *   DATABASE_URL="postgresql://..." node scripts/cleanup-dummy-data.mjs --confirm-truncate --preserve-imei=865124076154113
 *
 *   # Full wipe of vehicles, gps_devices, positions, telemetry_outbox (keeps Super Admin users & DeviceModels):
 *   DATABASE_URL="postgresql://..." node scripts/cleanup-dummy-data.mjs --confirm-truncate
 */
import { PrismaClient } from '@prisma/client';

const args = new Set(process.argv.slice(2));
const confirm = args.has('--confirm-truncate');
const allowFleetdb = args.has('--allow-fleetdb');
const preserveArg = process.argv.find((a) => a.startsWith('--preserve-imei='));
const preserveImeis = preserveArg
  ? preserveArg
      .slice('--preserve-imei='.length)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  : [];

const dbUrl = process.env.DATABASE_URL ?? '';
if (!dbUrl) {
  console.error('ERROR: DATABASE_URL must be explicitly set.');
  process.exit(1);
}
if (/\/fleetdb(\?|$)/i.test(dbUrl) && !allowFleetdb) {
  console.error('REFUSED: DATABASE_URL targets fleetdb (957-vehicle benchmark). Pass --allow-fleetdb only if you are 100% certain.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  const preservedDevices = preserveImeis.length
    ? await prisma.gpsDevice.findMany({
        where: { imei: { in: preserveImeis } },
        select: { id: true, vehicleId: true, imei: true },
      })
    : [];
  const keepDeviceIds = preservedDevices.map((d) => d.id);
  const keepVehicleIds = preservedDevices.map((d) => d.vehicleId).filter(Boolean);

  const [vehCount, devCount, posCount, outboxCount, modelCount, superAdminCount] = await Promise.all([
    prisma.vehicle.count({ where: keepVehicleIds.length ? { id: { notIn: keepVehicleIds } } : undefined }),
    prisma.gpsDevice.count({ where: keepDeviceIds.length ? { id: { notIn: keepDeviceIds } } : undefined }),
    prisma.position.count({ where: keepDeviceIds.length ? { gpsDeviceId: { notIn: keepDeviceIds } } : undefined }),
    prisma.telemetryOutbox.count(),
    prisma.gpsDeviceModel.count(),
    prisma.user.count({ where: { role: 'SUPER_ADMIN' } }),
  ]);

  console.log(
    JSON.stringify(
      {
        mode: confirm ? 'EXECUTE' : 'DRY_RUN',
        targetDb: dbUrl.replace(/\/\/[^@]*@/, '//***@'),
        preserveImeis,
        preservedDeviceCount: keepDeviceIds.length,
        preservedVehicleCount: keepVehicleIds.length,
        willDelete: {
          telemetryOutbox: outboxCount,
          positions: posCount,
          gpsDevices: devCount,
          vehicles: vehCount,
        },
        willKeep: {
          gpsDeviceModels: modelCount,
          superAdmins: superAdminCount,
        },
      },
      null,
      2,
    ),
  );

  if (!confirm) {
    console.log('DRY RUN complete — no rows were deleted. Re-run with --confirm-truncate to apply.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.telemetryOutbox.deleteMany({});
    await tx.position.deleteMany(keepDeviceIds.length ? { where: { gpsDeviceId: { notIn: keepDeviceIds } } } : {});
    await tx.gpsDevice.deleteMany(keepDeviceIds.length ? { where: { id: { notIn: keepDeviceIds } } } : {});
    await tx.vehicle.deleteMany(keepVehicleIds.length ? { where: { id: { notIn: keepVehicleIds } } } : {});
  });

  console.log('CLEANUP COMPLETE. Base GpsDeviceModels and Super Admin user(s) preserved.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
