# Local Docker Infrastructure & Exact 957-Vehicle Seeding

## 1. Why Docker Compose + Exact Seeding

Running PostgreSQL 15 and Redis 7 via a dedicated root [docker-compose.yml](../docker-compose.yml) gives every developer a reproducible local FleetPulse environment with persistent named volumes (`fleetpulse_postgres_data`, `fleetpulse_redis_data`).

The idempotent `SeedService` (`POST /api/seed/full-fleet`) populates PostgreSQL (`fleetdb`) for tenant `tenant_fleetpulse_sydney` with **957 realistic Sydney fleet vehicles** engineered to match the exact target dashboard metrics:

| Metric | Target Count | Share / Notes |
|---|---|---|
| **Total Objects** | `957` | `NSW-001` – `NSW-957`, IMEIs `864210060000001` – `864210060000957` |
| **Object Availability** | `777 of 957` | `81.19%` (`Running + Idle + Stopped`) |
| **Running** | `144` | `15.05%` |
| **Idle** | `22` | `2.30%` |
| **Stopped** | `611` | `63.85%` |
| **Inactive** | `173` | `18.08%` (`9` >7d, `9` >30d, `9` >90d, `146` 2–5d offline) |
| **No Data (`NO_DATA`)** | `7` | Additive `VehicleStatus.NO_DATA` value accounting for `957 - 777 - 173 = 7` |
| **Immobilize Status ON** | `22` | Assigned to 22 stopped vehicles |
| **Alerts** | `176` | `36 × 2 + 104 × 1 = 176` |
| **Faulty Devices** | `4` | Flagged on both `Vehicle` and paired `GpsDevice` |

## 2. How Idempotency & Multi-Tenancy Are Enforced

- **Strict Tenant Scope:** Every `Tenant`, `Vehicle`, `GpsDevice`, and `Position` record is scoped to `tenant_fleetpulse_sydney`.
- **Upsert-Based Idempotency:** Vehicles are upserted on compound unique key `(tenantId, registrationNumber)` and GPS devices on `(tenantId, imei)`. Initial `Position` rows are inserted only for vehicles that do not already have a position row, so calling `POST /api/seed/full-fleet` repeatedly produces zero duplicates.
- **Additive Schema Evolution:** Added `NO_DATA` to `VehicleStatus` via migration `20261219124500_add_no_data_vehicle_status` (`ALTER TYPE "VehicleStatus" ADD VALUE 'NO_DATA';`) without dropping or altering existing columns.
- **Zero UI Changes:** `DashboardService.getFleetMetrics` counts `NO_DATA` in `totalVehicles` while `getTrackingVehicles` safely maps `NO_DATA` to `INACTIVE` so existing frontend components require no modifications.

## 3. Legacy Demo Vehicle Cleanup (`NSW-FP101..110`)

Earlier local simulator testing seeded 10 throwaway mock-data rows (`NSW-FP101`–`NSW-FP110`) inside `tenant_fleetpulse_sydney`, temporarily inflating live DB counts from `957` to `967`.

The idempotent transactional script [remove-legacy-demo-vehicles.sql](../backend/scripts/remove-legacy-demo-vehicles.sql) safely removes **only** those 10 throwaway seed vehicles and their child telemetry/device rows (40 `positions`, 10 `gps_devices`, 10 `vehicles`), leaving the benchmark `NSW-001`–`NSW-957` fleet intact.

Additionally, `Position.attributes.reportIntervalSec` is cycled across `[10, 30, 60, 120, 300]` so the Data Frequency chart reflects realistic fleet ping intervals (`189 / 191 / 190 / 190 / 190`).

## 4. Local Ports & Environment
- `backend/.env` permanently sets `PORT=3011` (port `3001` is reserved by an unrelated host container).
- `fleet-platform/frontend/.env.local` sets `NEXT_PUBLIC_API_URL=http://localhost:3011`.
- FleetPulse Telemetry Engine engine runs on `:8082` (REST/Web UI) and `:5055` (FleetPulse Location Protocol HTTP ingest).
