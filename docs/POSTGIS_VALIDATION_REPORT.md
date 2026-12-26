# PostGIS Validation Report (Phase 11)

## 1. Local PostgreSQL 15 vs PostGIS 3.4.3 Verification
- Current `docker-compose.yml` uses `postgres:15-alpine`, which does **not** include the PostGIS binary (`0` rows in `pg_available_extensions`).
- **Live Verification Executed** on disposable container `postgis/postgis:15-3.4-alpine` (`POSTGIS="3.4.3 0"`, `PGSQL="150"`, `GEOS="3.12.2"`, `PROJ="9.4.0"`, port `127.0.0.1:5439`, cleanly removed after test):
  - `CREATE EXTENSION IF NOT EXISTS postgis;` → **OK**
  - `geometry(Polygon, 4326)` + `geography(Point, 4326)` + GiST indexes (`geo_test_fences_geom_gix`, `geo_test_fences_center_gix`) → **OK**
  - `ST_Contains` Sydney CBD point → **`t`**; Parramatta point → **`f`**
  - `ST_DWithin` 500 m radius check → **`t`**
  - `ST_Distance` CBD → Parramatta → **`20113.4` m**
  - `EXPLAIN` verified **`Index Scan using geo_test_fences_center_gix`**
- **Exit:** `POSTGIS_TEST_EXIT=0`

## 2. AWS RDS PostgreSQL 15 Compatibility
- AWS RDS PostgreSQL 15 ships PostGIS `3.4.x`/`3.3.x` out of the box (verify exact version via `SELECT * FROM pg_available_extensions WHERE name = 'postgis';` after provisioning).
- **Least-Privilege Provisioning:** Enable `CREATE EXTENSION IF NOT EXISTS postgis;` once via the RDS admin/provisioning role (`rds_superuser`), **not** the runtime application role (`fleetpulse_app`).
- **Migration Integration:** Historical applied Prisma migrations remain immutable. When adding spatial columns in future migrations, prepend PostGIS activation in the provisioning runbook (clean-install `bootstrap-fresh-db.mjs` remains schema-exact).
