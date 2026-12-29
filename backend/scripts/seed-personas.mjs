#!/usr/bin/env node
/**
 * FleetPulse — DB-Agnostic, Idempotent Two-Persona Seed
 *
 * Works against ANY PostgreSQL DATABASE_URL (local Docker fleetdb, Supabase Postgres, AWS RDS).
 * Uses strictly portable Prisma ORM calls (zero Postgres-extension or raw-SQL assumptions).
 *
 * Upserts:
 *   1. super@fleetpulse.com.au    -> role: 'SUPER_ADMIN' (Platform Owner — full console + Device Integration + Back Office)
 *   2. admin@fleetpulse.com.au    -> role: 'ADMIN' (legacy ADMIN -> OWNER Customer Admin; never escalated)
 *   3. dispatch@fleetpulse.com.au -> role: 'DISPATCHER' (optional Manager/Dispatcher persona)
 *
 * Also restores the demo tenant to isActive=true, billingStatus='ACTIVE' if previously suspended.
 * Password resolution: SEED_SUPER_ADMIN_PASSWORD -> SEED_ADMIN_PASSWORD -> dev constant 'FleetPulse!2026'.
 * NEVER logs password values or hashes.
 *
 * Usage:
 *   node backend/scripts/seed-personas.mjs
 *   (or inside backend/: node scripts/seed-personas.mjs)
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const TENANT_ID = process.env.DEFAULT_TENANT_ID ?? 'tenant_fleetpulse_sydney';
const TENANT_NAME = 'FleetPulse Sydney Operations';
const TENANT_SLUG = 'fleetpulse-sydney';
const isProd = process.env.NODE_ENV === 'production';
const forceRotate = isProd || process.env.SEED_FORCE_PASSWORD_CHANGE === 'true';

const superPassword =
  process.env.SEED_SUPER_ADMIN_PASSWORD ??
  process.env.SEED_ADMIN_PASSWORD ??
  'FleetPulse!2026';
const customerPassword = process.env.SEED_ADMIN_PASSWORD ?? 'FleetPulse!2026';

const PERSONAS = [
  {
    email: process.env.SEED_SUPER_ADMIN_EMAIL ?? 'super@fleetpulse.com.au',
    name: 'Platform Owner',
    role: 'SUPER_ADMIN',
    password: superPassword,
    mustChangeOnCreate: forceRotate,
  },
  {
    email: 'admin@fleetpulse.com.au',
    name: 'Sarah Jenkins',
    role: 'ADMIN', // Intentionally preserved legacy ADMIN (maps to canonical OWNER)
    password: customerPassword,
    mustChangeOnCreate: forceRotate,
  },
  {
    email: 'dispatch@fleetpulse.com.au',
    name: 'David Chen',
    role: 'DISPATCHER', // Optional rung 4 Manager/Dispatcher
    password: customerPassword,
    mustChangeOnCreate: forceRotate,
  },
];

const prisma = new PrismaClient();

try {
  // 1. Ensure demo tenant exists and is ACTIVE (never suspended)
  const tenant = await prisma.tenant.upsert({
    where: { id: TENANT_ID },
    update: { isActive: true, billingStatus: 'ACTIVE' },
    create: {
      id: TENANT_ID,
      name: TENANT_NAME,
      slug: TENANT_SLUG,
      isActive: true,
      billingStatus: 'ACTIVE',
      region: 'ap-southeast-2',
      currency: 'AUD',
      gstRate: 0.1,
      gstRegistered: true,
    },
    select: { id: true, isActive: true, billingStatus: true },
  });
  console.log(`Tenant ready: ${tenant.id} (isActive=${tenant.isActive}, billingStatus=${tenant.billingStatus})`);

  // 2. Idempotent upsert for each persona (preserves existing bcrypt passwords)
  for (const p of PERSONAS) {
    const existing = await prisma.user.findUnique({
      where: { tenantId_email: { tenantId: TENANT_ID, email: p.email } },
    });

    if (!existing) {
      const passwordHash = await bcrypt.hash(p.password, 10);
      await prisma.user.create({
        data: {
          tenantId: TENANT_ID,
          email: p.email,
          name: p.name,
          role: p.role,
          passwordHash,
          mustChangePassword: p.mustChangeOnCreate,
        },
      });
      console.log(`CREATED ${p.email} (role=${p.role}, mustChangePassword=${p.mustChangeOnCreate})`);
    } else {
      const needsHashUpgrade = !existing.passwordHash.startsWith('$2');
      const passwordHash = needsHashUpgrade ? await bcrypt.hash(p.password, 10) : undefined;
      await prisma.user.update({
        where: { id: existing.id },
        data: {
          name: p.name,
          role: p.role,
          deletedAt: null,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });
      console.log(`UPDATED ${p.email} (role=${p.role}, passwordHashPreserved=${!needsHashUpgrade})`);
    }
  }

  // 3. Report exact verification rows (no password hashes)
  const users = await prisma.user.findMany({
    where: {
      tenantId: TENANT_ID,
      email: { in: PERSONAS.map((p) => p.email) },
    },
    select: { email: true, role: true, tenantId: true, mustChangePassword: true },
    orderBy: [{ role: 'asc' }, { email: 'asc' }],
  });
  const vehicleCount = await prisma.vehicle.count({
    where: { tenantId: TENANT_ID, deletedAt: null },
  });
  console.log(JSON.stringify({ tenant, users, vehicleCount }, null, 2));
} finally {
  await prisma.$disconnect();
}
