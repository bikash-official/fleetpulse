# FleetPulse — Migration Repair & Clean-Install Bootstrap Guide

> **Date:** 2026-12-26  
> **Branch:** `feat/gps-gateway-audit-hardening`  
> **Strategy Selected:** **Strategy B — Prisma-Supported Clean-Install Baseline Bootstrap** (zero changes to immutable applied migration files or `_prisma_migrations` checksums on existing `fleetdb`).

---

## 1. Root Cause Analysis

When running `npx prisma migrate deploy` on a genuinely empty disposable PostgreSQL database (`fleetdb_mig_check`), deployment failed deterministically at migration #7:

- **Error:** `P3018` / `SQLSTATE 42P01`
- **Migration:** `20261226170000_customer_journey_all_phases/migration.sql:395`
- **Offending Statement:**
  ```sql
  ALTER INDEX "maintenance_predictions_tenantId_confidence_predictedFailureDat"
    RENAME TO "maintenance_predictions_tenantId_confidence_predictedFailur_idx";
  ```
- **Forward Dependency:** Table `maintenance_predictions` and index `maintenance_predictions_tenantId_confidence_predictedFailureDate_idx` are created in **`20261228_fleetpulse_enterprise_suite/migration.sql`** (lines 117 & 153).
- **Why Existing `fleetdb` Passed:** On `fleetdb`, `20261228_fleetpulse_enterprise_suite` was executed **earlier** (`2026-12-26 01:50:26+00`) than `20261226170000_customer_journey_all_phases` (`2026-12-26 11:25:04+00`). Lexicographical sorting on a brand-new database executes `20261226170000` *before* `20261228`.
- **Forward-Ref Scan Result:** Across all 13 migrations, line 395 of `20261226170000` is the **only** forward reference.

---

## 2. Existing Applied Migration Checksums (`fleetdb._prisma_migrations`)

| Migration | Checksum (SHA-256) | Finished At (UTC) |
|---|---|---|
| `20261219111933_init_fleetpulse_schema` | `71c1958cae0d70300fe7945ee6a5b47b356d9d4c57fcb1d55c3155a4a31e1990` | `2026-12-19 12:56:35` |
| `20261219124500_add_no_data_vehicle_status` | `8b6e95330d77e47feb47819b66ece999b63c060a92be3b97afe0a359d724f002` | `2026-12-19 12:56:35` |
| `20261219_add_fleetpulse_business_tables` | `6f8d5aacae4e1656c2e7ac007b18586488f2f22247569f5f8e3e1e56ee2c4098` | `2026-12-19 14:00:34` |
| `20261220_fleetpulse_business_layer` | `17e86dad5704a0dc49ecf13dccd1b96471518dbf8ecff1410ecd0265c53f1d4d` | `2026-12-25 19:35:27` |
| `20261226_billing_whitelabel_i18n` | `28b4388b6f6849352c32d33518090b54489bd8b34e3ae38e3669b8e6002d0c6f` | `2026-12-25 20:22:05` |
| `20261227_fleetpulse_uffizio_extras` | `47f7884b034ad86b8fbf2a1a3c664f544a82d4a191fd5bbbd4af8934968dcb46` | `2026-12-25 20:47:13` |
| `20261228_fleetpulse_enterprise_suite` | `5eeec8855bb163d7f63fed0c3a7dd54e36237dc381b61af684ff386da5a5736b` | `2026-12-26 01:50:26` |
| `20261226120000_fuel_reference_module` | `34dc8cec49e81744efc5b9c16e561c2f6806865bb93ecc6d74cadba5a6f3040f` | `2026-12-26 06:21:54` |
| `20261226130000_enterprise_modules_expansion` | `c7c68a3dae9b0d85e1697424db3d4019ec8cce119f80735df2c86cbafc543b24` | `2026-12-26 06:33:32` |
| `20261226170000_customer_journey_all_phases` | `74e6daaf8bf0d4d2095d9a791b209cf2cc0b128c749b7ca2fc08f8843b0b035f` | `2026-12-26 11:25:04` |
| `20261226173000_samsara_tier_platform` | `8807f7c748118e8b2b8db1c6188675346857ec3e55dd56f6dc9c10c276558146` | `2026-12-26 11:55:52` |
| `20261229_sim_heartbeat_hardening` | `d588de48ae7864643bf21fd7ef3f1f57991d5902ea23f2a78097db6b3cb840f5` | `2026-12-26 15:54:48` |
| `20261230_phase8_provenance_security_status` | `ace1fa8c9cd1ec759e25863b6f676fd21efd3183200c2d2777a1e37569b5263c` | `2026-12-26 16:26:57` |

*(Plus 2 previously rolled-back rows preserved unchanged: `20261220_fleetpulse_business_layer`, `20261226173000_samsara_tier_platform`.)*

---

## 3. Clean-Install Procedure (Brand-New Empty AWS RDS / CI Database)
```bash
cd backend
# Safety guard aborts (exit 2) if ANY user table already exists!
node scripts/bootstrap-fresh-db.mjs
```
What `bootstrap-fresh-db.mjs` executes:
1. Verifies `pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'` is empty.
2. Applies `backend/prisma/bootstrap/00_baseline.sql` (generated via `prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`, UTF-8 **no BOM**).
3. Marks all 13 historical migrations applied via `npx prisma migrate resolve --applied <name>`.
4. Runs `npx prisma migrate deploy` so all future migrations (`20261231+`) execute identically on fresh and existing databases.

## 4. Existing Database Procedure (`fleetdb` / Persistent Environments)
- **Do NOT run `bootstrap-fresh-db.mjs`** (it fails closed with `exit 2`).
- Run normal `npx prisma migrate deploy` for all future forward migrations.

## 5. Verification Evidence & Recovery
- **TEST 1 — Fresh Disposable DB (`fleetdb_p9_fresh`):** **PASSED** (`TEST1_EXIT=0 STATUS=0 TABLES=104 MIGRATIONS_APPLIED=13 DIFF=-- This is an empty migration.`). Forward DDL probe executed cleanly; temp DB dropped cleanly.
- **TEST 2 — Disposable Clone of Existing `fleetdb` (`fleetdb_p9_clone`):** **PASSED** (`TEST2_GUARD_EXIT=2` — `bootstrap-fresh-db.mjs` safely refused because `104 table(s) found`; `MIGRATE_STATUS=0`, `MIGRATIONS_APPLIED=13`). Temp clone dropped cleanly.
- **Recovery / Rollback:** Existing migration files remain immutable (zero checksum drift on `fleetdb`). Note: `postgres:15-alpine` currently has **no PostGIS extension installed** — enable PostGIS on AWS RDS (`CREATE EXTENSION IF NOT EXISTS postgis;`) before introducing spatial geometry columns.
