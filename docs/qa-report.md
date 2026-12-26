# FleetPulse — QA, Load Test, Security Audit & AU Pilot GO/NO-GO Report

**Date:** 2026-12-26  
**Target Market:** Australia (Sydney `ap-southeast-2`) — Pilot Launch Readiness  
**Environment:** Local verification stack (`fleetpulse-postgres` PG 15, `fleetpulse-redis` Redis 7, `FleetPulse Telemetry Engine` 6.18.1 on `:8082`/`:5055`, NestJS backend on `:3011`, Next.js 16.5.3 production build on `:3000`).

---

## 1. Benchmark & Build Verification

| Check | Result | Notes |
|---|---|---|
| Backend `nest build` | **PASS (0 errors)** | ESM NestJS 12, TS 6.0.2 |
| Backend `oxlint --type-aware` | **PASS (0 warnings, 0 errors)** | 71 files, 111 rules |
| Backend `vitest run` | **PASS (4/4 files, 7/7 tests)** | AU compliance, SMS adapters, seed, health |
| Frontend `eslint` | **PASS (0 warnings, 0 errors)** | `public/maplibre-gl-worker.mjs` ignored |
| Frontend `next build` | **PASS (24/24 routes)** | `output: "standalone"` verified (`.next/standalone/server.js` = `True`) |
| Live DB Benchmark (`GET /api/dashboard/metrics`) | **EXACT MATCH** | `957` total, `777` available (`81.19%`), `144` Running, `22` Idle, `611` Stopped, `173` Inactive, `7` NoData, `22` Immobilized, `4` Faulty, `176` Alerts, Inactive buckets `9/9/9` |
| Brand Hygiene Scan (18 rendered pages) | **PASS (0 violations)** | Zero `FleetPulse Telemetry Engine`, `FleetPulse`, or `FleetPulse` strings in UI DOM |

---

## 2. Load Test Results (`backend/scripts/load-test-1000.mjs`)

Simulates 1,000-device bursts equivalent to 30-second reporting intervals (all writes executed in an intentionally rolled-back transaction so zero pollution remained).

| Benchmark | Metric | Target | Result | Status |
|---|---|---|---|---|
| PostgreSQL `Position` bulk write (1,000 rows) | Elapsed / Throughput | ≥ 33.3 writes/s (1,000 veh @ 30s) | **335.7 ms (2,979 writes/s)** | **PASS (~89× headroom)** |
| FleetPulse Location Protocol `:5055` ingest burst (1,000 req, 50 concurrent) | Throughput / p95 / p99 | Stable, 0 5xx | **842 req/s**, p50 **39.4 ms**, p95 **166.2 ms**, p99 **254.4 ms**, 0 5xx | **PASS** *(HTTP 400 expected for unregistered synthetic IDs)* |
| `GET /api/dashboard/metrics` (40 req, 10 concurrent) | p50 / p95 / p99 | p95 < 2,000 ms | **p50 51.1 ms / p95 155.2 ms / p99 379.1 ms** (40/40 OK) | **PASS (12.9× under SLA)** |
| `GET /api/charts/fleet-status` (40 req, 10 concurrent) | p50 / p95 / p99 | p95 < 2,000 ms | **p50 33.5 ms / p95 55.4 ms / p99 74.0 ms** (40/40 OK) | **PASS** |
| `GET /api/alerts/counts` (40 req, 10 concurrent) | p50 / p95 / p99 | p95 < 2,000 ms | **p50 14.2 ms / p95 19.6 ms / p99 23.3 ms** (40/40 OK) | **PASS** |
| `GET /api/settings/objects` (40 req sequential) | p50 / p95 | p95 < 2,000 ms | **p50 18.1 ms / p95 45.9 ms** | **PASS** |
| WebSocket `/ws/positions` fan-out | Concurrent subscribers | 25/25 connected | **25/25 connected, 0 errors** | **PASS** |
| Post-test DB integrity | Vehicle count | Exactly 957 | **957 before / 957 after** | **PASS** |

> **TimescaleDB Decision:** **NOT required for launch (up to ~5,000 vehicles).** Standard PostgreSQL 15 with composite indexes (`[tenantId, vehicleId, fixTime DESC]`, `[tenantId, gpsDeviceId, fixTime DESC]`, `[tenantId, fixTime DESC]`) already delivers ~2,979 writes/s and 155 ms dashboard p95. Revisit **monthly native range partitioning** on `positions` at >5,000 vehicles or >100M rows, and TimescaleDB only if continuous aggregates are required. Note: our load-test script initially targeted non-existent `/api/tracking/vehicles` (404); real tracking object list latency was measured against `/api/settings/objects` (`p95 45.9 ms`).

---

## 3. Playwright E2E Suite (18 Routes + Live Interactions)

Executed via Playwright Chromium (`1440×900`) against production Next.js build (`:3000`) + hardened NestJS backend (`:3011`):

- **Login UI flow:** `admin@fleetpulse.com.au` → redirected to `/dashboard`, JWT saved to `localStorage`.
- **18/18 routes HTTP `200`, `0` uncaught `pageerror`s, `0` console errors, `0` banned brand words:**
  `/dashboard`, `/tracking`, `/reports`, `/charts`, `/settings`, `/bms`, `/alerts`, `/commands`, `/device-health`, `/fuel`, `/drivers`, `/elog`, `/crm`, `/cloud-download`, `/documents`, `/invoices`, `/admin`, `/terms`.
- **Key functional checks verified:**
  - `/dashboard`: renders `957` and `81.19%`; live `next-intl` switch (`en → ne → en`) translates sidebar immediately to `ड्यासबोर्ड`.
  - `/tracking`: exact search placeholder `"IMEI, VIN, Registration, Object Model, SIM Number"` present; Esri Sydney map + markers render cleanly.
  - `/crm`: renders `Open 0 | Close 94 | Total 94`.
  - `/commands`: immobilizer safety confirm dialog opens (`immobilizerConfirmModalOpened: true`) and cancels safely without firing `D002`.
  - Report CSV export (`GET /api/reports/activity/total-activity/export?format=csv`): HTTP `200`, `22,869 bytes`.
  - Stripe AU checkout (`POST /api/billing/checkout`): HTTP `201`, `mode: "mock"`, `taxCode: "txcd_10103001"`, total `A$548.90` (A$499 + GST 10%).
- **Minor visual polish observations (non-blocking for pilot):**
  1. On `/tracking`, the top status strip aggregates `NO_DATA` into `INA` (`180 INA / 0 NOD`), whereas `/dashboard` displays `173 Inactive / 7 No Data`. Align status bucketing in a follow-up UI patch.
  2. On `/cloud-download`, `NSW-001` wraps onto 2 lines inside the `Plate No` column (`whitespace-nowrap` recommended).

---

## 4. Security Audit & Penetration Checks (`backend/scripts/security-probe.mjs`)

| Check | Result | Detail |
|---|---|---|
| **Multi-tenant isolation (Tenant B vs Tenant A)** | **PASS** | Temp Tenant B saw `0` vehicles, `0` alerts, `0` objects, `0` invoices |
| **Header-spoof resistance** (`Tenant B JWT` + `x-tenant-id: Tenant A`) | **PASS** | Returned `0` vehicles (JWT claim strictly overrides header) |
| **IDOR probe** (`GET /api/telemetry/routes?vehicleId=<A>`) | **PASS** | HTTP `404` |
| **IDOR mutation** (`PATCH /api/settings/objects/<A>`) | **PASS** | HTTP `404`, Tenant A record verified untouched |
| **JWT Fuzz** (`missing`, `malformed`, `alg-none`, `tampered-sig`) | **FIXED & PASS** | Initial run returned HTTP `200` on `/api/auth/me` due to silent catch in `JwtAuthMiddleware`. **Fixed immediately**: pinned `algorithms: ['HS256']`, reject empty/invalid/claimless Bearer headers with HTTP `401` across all routes, and require valid Bearer user on `/api/auth/me`. Re-run: **4/4 returned HTTP `401`**. |
| **Production guard** (`ALLOW_HEADER_TENANT=false`) | **PASS (verified in code)** | `TenantId` throws `401` without JWT when `NODE_ENV=production` |
| **Nginx security headers & rate limits** | **PASS (static check)** | CSP, HSTS, X-Frame-Options, `auth_limit 10r/m`, `api_limit 120r/m`, FleetPulse Telemetry Engine `/FleetPulse Telemetry Engine/` basic-auth protected (8082 never public) |
| **Frontend `npm audit --omit=dev`** | **PASS (0 vulns)** | 0 critical / high / moderate / low |
| **Backend `npm audit --omit=dev`** | **ACCEPT WITH MITIGATION** | 0 critical, 2 high, 1 moderate — all transitive inside `exceljs` (`unzipper <= 0.12.4` Zip Slip GHSA-2756-j7rr-9464, `uuid < 11.1.1`). Fix forces breaking downgrade to `exceljs@1.7.0`. **Mitigation:** FleetPulse only *writes* XLSX exports via `exceljs` and never extracts untrusted uploaded ZIP/XLSX archives. |
| **Backend app-level rate limiting** | **OPEN ITEM** | Rate limiting is configured in `deploy/nginx.conf`, not yet via `@nestjs/throttler` in-app (defense-in-depth recommended before public exposure). |

Temporary Tenant B created during isolation testing was deleted inside a transaction (`qaTenantsDeletedCount: 1`); final vehicle count verified at `957`.

---

## 5. Australian Pilot — GO / NO-GO Checklist

- [x] **GO** — Exact fleet benchmark (`957 / 81.19% / 144 / 22 / 611 / 173 / 7 / 22 immob / 4 faulty / 176 alerts / 9-9-9`) verified live.
- [x] **GO** — Multi-tenant isolation, header-spoof resistance, IDOR protection, and HS256 JWT validation verified.
- [x] **GO** — Load performance clears `< 2s` p95 SLA with ~12.9× API margin and ~89× DB write margin.
- [x] **GO** — 18/18 UI pages load cleanly with zero console errors and zero banned third-party branding.
- [x] **GO** — NHVR fatigue E-Log rules (12h/14h/8h), ABN mod-89 validation, GST 10% (`txcd_10103001`), and Privacy Act 1988 consent capture active.
- [x] **GO** — AWS Sydney (`ap-southeast-2`) Terraform, Dockerfiles, Nginx TLS/CSP, CI/CD, and backup scripts ready under `deploy/`.
- [ ] **PENDING (External Pre-Launch)** — Provision AWS Sydney stack (`terraform apply`) and populate Secrets Manager (`DATABASE_URL`, `JWT_SECRET`, `FleetPulse Telemetry Engine_*`).
- [ ] **PENDING (External Pre-Launch)** — Supply live credentials to move Stripe AU, AWS SES, and Twilio AU (`FleetPulse` sender ID) from `mode: "mock"` to `mode: "live"`.
- [ ] **PENDING (Hardware Next Week)** — Physical bench test with Teltonika FMB920 + 1NCE SIM (`iot.1nce.net`, port `5027`) + Concox JM-LL01 backup, verifying live cut-engine `D002` relay behavior on a test bench before vehicle install.
- [ ] **RECOMMENDED** — Add `@nestjs/throttler` app-level rate limiting alongside Nginx rate limits, and reconcile `/tracking` `INA/NOD` split (`173/7` vs `180/0`).

**Overall Recommendation:** **CONDITIONAL GO for Internal / Friendly Sydney Pilot** (all software gates green; complete AWS provisioning, live Stripe/SES/Twilio keys, and FMB920 bench test before commercial rollout).
