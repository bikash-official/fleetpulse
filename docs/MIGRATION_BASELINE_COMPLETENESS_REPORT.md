# FleetPulse — Migration Baseline Completeness Report (Phase 10)

## 1. Historical SQL Scan (All 13 Migrations)
Regex scan across `backend/prisma/migrations/*/migration.sql` for:
`CREATE EXTENSION | CREATE FUNCTION | CREATE TRIGGER | INSERT INTO | GRANT | REVOKE | ^UPDATE | ^DELETE`
- **Result:** **`0` matches.** No hidden PostgreSQL extensions, triggers, PL/pgSQL functions, role grants, or SQL data backfills are lost when baselining with `backend/prisma/bootstrap/00_baseline.sql`.
- **Forward-Reference Finding:** `20261226170000_customer_journey_all_phases/migration.sql:395` (`ALTER INDEX "maintenance_predictions_tenantId_confidence_predictedFailureDat" ...`) remains the **only** ordering defect; immutable applied checksums on `fleetdb` are untouched.

## 2. PostGIS Verification (Local Container)
- `SELECT extname, extversion FROM pg_extension;` → `plpgsql 1.0` ONLY.
- `SELECT name, default_version FROM pg_available_extensions WHERE name = 'postgis';` → **`0` rows** (`postgres:15-alpine` lacks PostGIS binary).
- **Action Required for Spatial SQL:** Enable `postgis` on AWS RDS PostgreSQL 15 (`CREATE EXTENSION IF NOT EXISTS postgis;`) and switch local dev image to `postgis/postgis:15-3.4-alpine` only when adding `geometry`/`geography` columns. Current geofencing runs pure TypeScript Haversine/ray-casting in `geofence-evaluator.ts`.

## 3. Clean-Install & Existing-DB Evidence (Verified Phase 9/10)
- **Fresh Disposable DB (`fleetdb_p9_fresh`):** `bootstrap-fresh-db.mjs` → `104` tables, `13/13` applied, `prisma migrate diff` = `-- This is an empty migration.` (zero schema drift), forward DDL probe succeeded.
- **Clone of Existing `fleetdb` (`fleetdb_p9_clone`):** `bootstrap-fresh-db.mjs` safely refused (`exit 2` on `104` existing tables), `13/13` checksums intact.
- **Backup & Restore Drill (`fleetdb_p10_restore`):** Executed live via `pg_dump` + `psql` (exact metrics recorded in `PHASE10_PRODUCTION_VALIDATION_REPORT.md`).
