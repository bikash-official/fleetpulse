/**
 * Canonical 5-rung FleetPulse role ladder (zero-migration TypeScript layer).
 *
 * Rung 1: SUPER_ADMIN — Platform Owner (global tenants, registry CRUD, platform health, simulator)
 * Rung 2: RESELLER    — Partner (own reseller tenants + read-only registry/health)
 * Rung 3: OWNER       — Customer Admin (own tenant only; legacy `ADMIN` maps here by default-deny)
 * Rung 4: MANAGER     — Dispatcher / Operator (own tenant operational subset)
 * Rung 5: DRIVER      — Driver (assigned vehicle, trips, DVIR, ePOD, SOS)
 */
export enum CanonicalRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  RESELLER = 'RESELLER',
  OWNER = 'OWNER',
  MANAGER = 'MANAGER',
  DRIVER = 'DRIVER',
}

export const ROLE_LADDER_RANK: Record<CanonicalRole, number> = {
  [CanonicalRole.SUPER_ADMIN]: 1,
  [CanonicalRole.RESELLER]: 2,
  [CanonicalRole.OWNER]: 3,
  [CanonicalRole.MANAGER]: 4,
  [CanonicalRole.DRIVER]: 5,
};

const LEGACY_ROLE_MAP: Record<string, CanonicalRole> = {
  // Rung 1 — Platform Owner
  SUPER_ADMIN: CanonicalRole.SUPER_ADMIN,
  BACK_OFFICE_ADMIN: CanonicalRole.SUPER_ADMIN,
  PLATFORM_ADMIN: CanonicalRole.SUPER_ADMIN,
  PLATFORM_OWNER: CanonicalRole.SUPER_ADMIN,
  // Rung 2 — Reseller / Partner
  RESELLER: CanonicalRole.RESELLER,
  PARTNER: CanonicalRole.RESELLER,
  SUPPORT_AGENT: CanonicalRole.RESELLER,
  // Rung 3 — Customer Admin (legacy ADMIN intentionally maps here: safer default-deny)
  OWNER: CanonicalRole.OWNER,
  ADMIN: CanonicalRole.OWNER,
  CUSTOMER_ADMIN: CanonicalRole.OWNER,
  BRANCH_MANAGER: CanonicalRole.OWNER,
  // Rung 4 — Dispatcher / Operator
  MANAGER: CanonicalRole.MANAGER,
  DISPATCHER: CanonicalRole.MANAGER,
  OPERATOR: CanonicalRole.MANAGER,
  CUSTOMER: CanonicalRole.MANAGER,
  VIEWER: CanonicalRole.MANAGER,
  READ_ONLY: CanonicalRole.MANAGER,
  INSTALLER: CanonicalRole.MANAGER,
  // Rung 5 — Driver
  DRIVER: CanonicalRole.DRIVER,
};

/** Maps any raw/legacy role string onto the canonical 5-rung role ladder (default-deny: MANAGER). */
export function normalizeRole(raw?: string | null): CanonicalRole {
  const key = (raw ?? '').trim().toUpperCase();
  return LEGACY_ROLE_MAP[key] ?? CanonicalRole.MANAGER;
}

export function isPlatformOwner(raw?: string | null): boolean {
  return normalizeRole(raw) === CanonicalRole.SUPER_ADMIN;
}

export function isResellerOrAbove(raw?: string | null): boolean {
  const role = normalizeRole(raw);
  return role === CanonicalRole.SUPER_ADMIN || role === CanonicalRole.RESELLER;
}
