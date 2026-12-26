#!/usr/bin/env node
/**
 * FleetPulse Clean-Install Database Bootstrap (Prisma Baseline Strategy)
 *
 * Why this exists:
 * Historical migration `20261226170000_customer_journey_all_phases/migration.sql:395`
 * sorts alphabetically before `20261228_fleetpulse_enterprise_suite` and fails with
 * P3018 / SQLSTATE 42P01 on a brand-new empty PostgreSQL database.
 * Existing persistent databases already have all 13 migrations recorded in
 * `_prisma_migrations` — DO NOT modify those immutable applied migration files.
 *
 * Safety Guarantee:
 * Aborts immediately if ANY non-`_prisma_migrations` table exists in `public`.
 * Never drops, truncates, or resets an existing database.
 */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

const HISTORICAL_MIGRATIONS = [
  '20261219111933_init_fleetpulse_schema',
  '20261219124500_add_no_data_vehicle_status',
  '20261219_add_fleetpulse_business_tables',
  '20261220_fleetpulse_business_layer',
  '20261226_billing_whitelabel_i18n',
  '20261227_fleetpulse_uffizio_extras',
  '20261228_fleetpulse_enterprise_suite',
  '20261226120000_fuel_reference_module',
  '20261226130000_enterprise_modules_expansion',
  '20261226170000_customer_journey_all_phases',
  '20261226173000_samsara_tier_platform',
  '20261229_sim_heartbeat_hardening',
  '20261230_phase8_provenance_security_status',
];

const baselinePath = resolve('prisma/bootstrap/00_baseline.sql');
if (!existsSync(baselinePath)) {
  console.error(`Baseline SQL missing at ${baselinePath}`);
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const existing = await prisma.$queryRawUnsafe(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations' ORDER BY tablename;",
  );
  if (Array.isArray(existing) && existing.length > 0) {
    console.error(
      `REFUSED: Target database is NOT empty (${existing.length} table(s) found, e.g. ${existing[0].tablename}). ` +
        'Use normal `npx prisma migrate deploy` on existing databases.',
    );
    process.exit(2);
  }
} finally {
  await prisma.$disconnect();
}

console.log('Target database verified empty. Applying prisma/bootstrap/00_baseline.sql...');
execSync(
  `npx prisma db execute --file "${baselinePath}" --schema prisma/schema.prisma`,
  { stdio: 'inherit' },
);

console.log(`Baselining ${HISTORICAL_MIGRATIONS.length} historical migrations via prisma migrate resolve --applied...`);
for (const name of HISTORICAL_MIGRATIONS) {
  execSync(`npx prisma migrate resolve --applied "${name}"`, { stdio: 'inherit' });
}

console.log('Running npx prisma migrate deploy for any subsequent forward migrations...');
execSync('npx prisma migrate deploy', { stdio: 'inherit' });
console.log('Clean-install bootstrap complete.');
