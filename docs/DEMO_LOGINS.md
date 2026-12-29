# FleetPulse — Demo Logins (Two-Persona Model)

> **Live Vercel note:** Live Vercel login requires **(a)** a reachable HTTPS NestJS backend set in `NEXT_PUBLIC_API_URL` and **(b)** `node backend/scripts/seed-personas.mjs` run against that backend's `DATABASE_URL` (local `fleetdb`, Supabase Postgres, or AWS RDS). Until then, demo on `http://localhost:3000`.

## The Two Primary Operator Logins

| Persona | Email | Stored DB Role | Canonical Role | Dev Password | What They See |
| --- | --- | --- | --- | --- | --- |
| **Owner / Platform Admin** *(unified Super Admin + Back Office)* | `super@fleetpulse.com.au` | `SUPER_ADMIN` | `SUPER_ADMIN` | `FleetPulse!2026` *(dev only)* | Everything: all fleet modules, **`Settings → Device Integration`** (protocols, models, endpoints), **Back Office** (`/admin/**`: customers, users, partners, logs, subscriptions, support, troubleshoot), **GPS Gateway/Simulator**, **`Pair Device`**, and Topbar **`View As Customer`** toggle. |
| **Customer / Company Admin** | `admin@fleetpulse.com.au` | `ADMIN` *(legacy preserved)* | `OWNER` | `FleetPulse!2026` *(dev only)* | Own tenant fleet only: Dashboard, Live Tracking, Vehicles (`Add Vehicle` = Plate, Name, Driver, Group — no IMEI), Fuel, Drivers & Safety, Alerts, Telemetry & Maintenance, Reports, Integrations, own Settings. **Zero** `Pair Device`, **zero** `Device Integration`, **zero** Back Office (`/admin/**`), **zero** `View As Customer`, **zero** raw ports/protocols. |

*Optional internal persona preserved for future multi-role fleets:* `dispatch@fleetpulse.com.au` (`DISPATCHER` → `MANAGER`, dev password `FleetPulse!2026`). `DRIVER` rung also remains intact in `backend/src/auth/roles.ts`.

---

## Production Password Rotation (Mandatory)

- **NEVER** use `FleetPulse!2026` in staging or production.
- Set `SEED_SUPER_ADMIN_PASSWORD` and `SEED_ADMIN_PASSWORD` in your environment / Secrets Manager before running the seed against Supabase or AWS RDS.
- When `NODE_ENV=production` or `SEED_FORCE_PASSWORD_CHANGE=true`, newly created accounts are flagged `mustChangePassword = true`.
- Re-running `seed-personas.mjs` is safe and idempotent — existing bcrypt password hashes are **preserved** (never overwritten).

---

## Running `seed-personas.mjs` Against Any Database

The script uses strictly portable Prisma ORM calls (works identically on **local Docker `fleetdb`**, **Supabase Postgres**, and **AWS RDS**):

```bash
# Local Docker fleetdb (from backend/)
node scripts/seed-personas.mjs

# Supabase Postgres or AWS RDS (replace with your real connection string via env var — never commit)
DATABASE_URL="<postgres-connection-string>" NODE_ENV=production SEED_SUPER_ADMIN_PASSWORD="<strong-secret>" SEED_ADMIN_PASSWORD="<strong-secret>" node scripts/seed-personas.mjs
```

> **Note:** On a brand-new empty Supabase or AWS RDS database, apply the schema bootstrap (`node scripts/bootstrap-fresh-db.mjs` or `npx prisma migrate deploy`) before running `seed-personas.mjs`.

## SQL Verification Query

```sql
SELECT email, role, "tenantId", "mustChangePassword"
FROM users
WHERE email IN ('super@fleetpulse.com.au', 'admin@fleetpulse.com.au', 'dispatch@fleetpulse.com.au')
ORDER BY role, email;
```

---

## Disposable QA Sandbox Accounts (`fleetpulse_phase2_disposable` ONLY)

> **Never present in `fleetdb`.** Used only for local isolated testing against `fleetpulse_phase2_disposable`:

| Persona | Email | Role | Purpose |
| --- | --- | --- | --- |
| **Disposable Super Admin** | `super@fleetpulse.test` | `SUPER_ADMIN` | Local `fleetpulse_phase2_disposable` admin & `/onboarding` QA (dev password `FleetPulse!2026`). |
| **Disposable Customer Owner** | `owner@fleetpulse.test` | `OWNER` | Local `CUSTOMER_SIMPLE` vehicle emoji & RBAC QA (dev password `FleetPulse!2026`). |
| **Isolation Tenant A** | `brother@acme.test` | `OWNER` | Created via **Create Customer** form for two-tenant isolation QA (sees only Acme vehicle). |
| **Isolation Tenant B** | `sister@beta.test` | `OWNER` | Created via **Create Customer** form for two-tenant isolation QA (sees only Beta vehicle). |

See [CREATE_CUSTOMER.md](CREATE_CUSTOMER.md) for the exact onboarding workflow.
