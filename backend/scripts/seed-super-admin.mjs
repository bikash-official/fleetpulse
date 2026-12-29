#!/usr/bin/env node
/**
 * Idempotent Platform Owner (SUPER_ADMIN) bootstrap script.
 * Does NOT modify legacy ADMIN (-> OWNER) users or any fleet/telemetry records.
 * Reads password from SEED_SUPER_ADMIN_PASSWORD, falling back to SEED_ADMIN_PASSWORD,
 * and finally the documented local dev constant 'FleetPulse!2026'.
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';
const SUPER_EMAIL = process.env.SEED_SUPER_ADMIN_EMAIL ?? 'super@fleetpulse.com.au';
const SUPER_NAME = 'Platform Owner';
const rawPassword =
  process.env.SEED_SUPER_ADMIN_PASSWORD ??
  process.env.SEED_ADMIN_PASSWORD ??
  'FleetPulse!2026';
const mustChangeOnCreate =
  process.env.NODE_ENV === 'production' || process.env.SEED_FORCE_PASSWORD_CHANGE === 'true';

const prisma = new PrismaClient();
try {
  const tenant = await prisma.tenant.findUnique({ where: { id: TENANT_ID } });
  if (!tenant) {
    console.error(`Tenant ${TENANT_ID} not found. Run base fleet seed first.`);
    process.exit(1);
  }

  const existing = await prisma.user.findUnique({
    where: { tenantId_email: { tenantId: TENANT_ID, email: SUPER_EMAIL } },
  });

  if (!existing) {
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    await prisma.user.create({
      data: {
        tenantId: TENANT_ID,
        email: SUPER_EMAIL,
        name: SUPER_NAME,
        role: 'SUPER_ADMIN',
        passwordHash,
        mustChangePassword: mustChangeOnCreate,
      },
    });
    console.log(`Created SUPER_ADMIN user: ${SUPER_EMAIL} (tenant=${TENANT_ID}, mustChangePassword=${mustChangeOnCreate})`);
  } else {
    const needsHashUpgrade = !existing.passwordHash.startsWith('$2');
    const passwordHash = needsHashUpgrade ? await bcrypt.hash(rawPassword, 10) : undefined;
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name: SUPER_NAME,
        role: 'SUPER_ADMIN',
        deletedAt: null,
        ...(passwordHash ? { passwordHash } : {}),
      },
    });
    console.log(`Updated existing user to SUPER_ADMIN: ${SUPER_EMAIL} (passwordHashPreserved=${!needsHashUpgrade})`);
  }
} finally {
  await prisma.$disconnect();
}
