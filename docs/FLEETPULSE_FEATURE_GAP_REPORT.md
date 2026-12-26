# FleetPulse — Phase 0 Feature Gap & Risk Report

**Audit Date:** `2026-12-26T11:45:23+05:30`

---

## 1. Re-Check of All 9 Previously Reported Risks

| # | Previously Reported Risk | Live Phase 0 Verification | Current Status |
|---|---|---|---|
| 1 | Docker Desktop was stopped | **Changed — Docker is RUNNING now** (`29.7.2`): `fleetpulse-postgres` (healthy), `fleetpulse-redis` (healthy), `traccar` (`HTTP 200` on `:8082`, `:5055` up). **New finding:** `traccar` container does **not** publish TCP/UDP `5000-5150` needed for physical FMB920/Concox trackers! | Partially resolved — needs `5000-5150` mapping via Compose recreate (approval required) |
| 2 | Customer Portal build unverified | Confirmed: only `6` minimal files exist; **no** `node_modules`, **no** `.next`, **no** `tsconfig.json`, **no** `next.config.ts`, **no** `.env.local`. | Open (`PARTIALLY IMPLEMENTED`) |
| 3 | Native Android/iOS emulator tests missing | Confirmed: `apps/driver` & `apps/manager` lack `expo-sqlite`, `expo-image-picker`, signature canvas, and MapLibre RN packages; no native emulator/EAS run recorded. | Open (`PARTIALLY IMPLEMENTED`) |
| 4 | Real GPS hardware testing pending | Confirmed: no physical FMB920 / Concox JM-LL01 packet test yet; local `traccar` lacks ports `5000-5150`. | Open (`BLOCKED` on hardware + port mapping) |
| 5 | Nested Git repo at `fleet-platform/frontend/.git` | Confirmed (`fa9c0c8 Initial commit from Create Next App` + many modified/untracked files); root `.git` does not exist yet. Do **not** delete without owner approval. | Open — awaiting approval |
| 6 | 3 transitive ExcelJS vulnerabilities | Confirmed via `npm audit --omit=dev`: `2` high (`unzipper <=0.12.4`, GHSA-2756-j7rr-9464 Zip Slip) + `1` moderate (`uuid <11.1.1`, GHSA-w5hq-g745-h8pq), transitive via `exceljs@4.4.0`. Frontend audit: `0` vulns. | Open — evaluate alternative writer (`write-excel-file` / isolated service) or verify write-only usage |
| 7 | Billing, SMS, Email, Accounting, Video in mock mode | Confirmed — **even stronger finding:** `SesEmailAdapter`, `TwilioSmsAdapter`, `AakashSmsAdapter`, `SparrowSmsAdapter`, `Msg91SmsAdapter` perform **zero** SDK/HTTP calls (they falsely return `mode: 'live', status: 'SENT'` if env vars exist!). `payment-adapters.ts` has `0` `fetch()` calls. `Xero`/`MYOB` have `0` `fetch()` calls. `CloudDownload` uses local disk, not S3. `Video` uses local disk + simulated AI webhook (`ffmpeg` missing). Only `web-push` VAPID is genuinely live. | **Critical honesty gap** — fix before any commercial pilot |
| 8 | Route optimisation uses local ordering | Confirmed: Haversine straight-line ordering via `@turf/turf` — no road network routing API. | Open (`MOCK / SIMULATED`) |
| 9 | Predictive maintenance is heuristic | Confirmed: `POST /api/maintenance/predictions/recompute` only returns current DB row count; no ML pipeline or real heuristic recompute. | Open (`MOCK / SIMULATED`) |

---

## 2. Newly Discovered Security & Correctness Defects (High Priority)

| Severity | Location | Defect | Remediation Phase |
|---|---|---|---|
| **CRITICAL** | `backend/src/realtime/positions-ws.service.ts` | `/ws/positions` trusts unauthenticated `?tenantId=` query string — any client can subscribe to another tenant's live vehicle locations. | Phase 2 / 4 |
| **CRITICAL** | `backend/src/auth/jwt-auth.middleware.ts` + `backend/.env` | `JWT_SECRET` is absent from `backend/.env` (falls back to hardcoded literal string). Missing `Authorization` header bypasses middleware and falls back to `DEFAULT_TENANT_ID` outside `NODE_ENV=production`. | Phase 2 |
| **HIGH** | `backend/src/seed/seed.controller.ts` & `mock-data.controller.ts` | `POST /api/seed/full-fleet` and `POST /api/mock-data/*` have **no `NODE_ENV` guard and no auth/role guard** (risk of accidental production seeding). | Phase 2 |
| **HIGH** | `backend/src/alerts/alerts.service.ts` | `evaluatePosition()` logs hardcoded `AlertDelivery.status = 'SENT'` to `'dispatch@fleetpulse.com.au'` **without calling `NotificationsService`**, evaluates only `3` rule types (`OVERSPEED`, `BATTERY_LOW`, `TOW`), and has **no deduplication/cooldown** (duplicate alerts every 5s!). | Phase 5 |
| **HIGH** | `backend/src/admin/admin.module.ts` | `assertAdmin()` skips role enforcement outside `NODE_ENV=production`, and **no Reseller hierarchy exists** (`Tenant` has no `resellerId`/`parentTenantId`). | Phase 2 / 16 |
| **HIGH** | `backend/src/main.ts` | No global `ValidationPipe` (`class-validator`/`zod` not installed) and no global `RolesGuard` or `ApiKeyGuard` enforcing `ApiKey.scopes`. | Phase 1 / 2 / 15 |
| **MEDIUM** | `backend/src/realtime/position-poller.service.ts` | In-memory snapshot dedup lost on restart; does not reject out-of-order `fixTime` packets older than `vehicle.lastPositionAt`. | Phase 4 |
| **MEDIUM** | `backend/prisma/migrations/` | `20261227_*` and `20261228_*` are future-dated folder names; `20261220_*` had 1 rolled-back retry row. | Documented (future migrations use real UTC timestamps) |
| **MEDIUM** | `fleet-platform/frontend/app/settings/page.tsx` | Single `2,173`-line monolithic component housing Vehicles, Technicians, Parts, Vendors, Announcements, Reminders, Billing, Bulk CSV, Provisioning, SSO, Alerts, and Customisation. | Phase 1 / 3 / 9 / 16 |
| **MEDIUM** | Automated Tests | Only `7` backend unit test files (`11` tests); `0` tests for Fuel, Alerts, Auth, Billing, E-Log, DVIR, Reports, Telemetry, Realtime, RBAC, or Frontend E2E committed in repo. | Every phase (starting Phase 6 Fuel) |

---

## 3. Fuel Management Reference Module Gap Summary (Phase 6 — Build First After Phase 1)

| Submodule | Current State | Missing to Reach Reference Standard |
|---|---|---|
| `/fuel` (Dashboard) | Basic 3 KPI cards + bar chart | 8 KPIs (spend, purchased, estimated consumption, economy, anomalies, recent refills, trends, cost compare) |
| `/fuel/records` | Flat table in `/fuel`, no pagination, no delete | Full CRUD + void/soft-delete, `driverId`, `fuelType`, `unitPrice`, `paymentMethod`, `receiptUrl`, `notes`, filters, pagination, audit trail, CSV/XLSX/PDF export |
| `/fuel/refuelling` | None | Dedicated workflow, full/partial tank, receipt upload, duplicate detection |
| `/fuel/consumption` | Report query only | Measured sensor vs estimated distance/refill distinction, cost/km, anomalies, export |
| `/fuel/sensors` | None | `FuelSensor` + immutable `FuelSensorReading` models, calibration status, health, errors |
| `/fuel/adjustments` | Overwrites `FuelRecord` directly | `FuelAdjustment` table preserving raw values, reason, evidence, approval workflow, history |
| `/fuel/trends` | None | Daily/weekly/monthly trend charts, vehicle compare, cost & consumption exports |
| `/fuel/economy` | None | Documented formulas (`km/L`, `L/100km`, `cost/km`), missing-odometer handling, rankings |
| `/fuel/alerts` | None | Potential anomaly events (drop, abnormal consumption, sensor fail, low fuel) — never labeled proven theft |
| `/fuel/reports` | Inside `/reports` | Dedicated 6-report hub with formulas, units, data sources, and export |
| Automated Tests | `0` tests | Unit + API integration + DB + permission + tenant isolation + export + audit + E2E tests |

---

## 4. Recommended Execution Sequence (Approval-Gated)

1. **Approve Phase 1:** Shared navigation config (`lib/navigation.ts`), expandable hierarchical `Sidebar`, reusable page shell/header/filter-bar/data-table/dialog/permission-denied components, and API versioning/validation strategy (`/api/v1` vs additive compat) — zero destructive edits.
2. **Immediately address critical security items** in Phase 2 (`JWT_SECRET` enforcement, WS JWT auth, `SeedController`/`MockDataController` env guards, global `ValidationPipe`, RBAC foundation).
3. **Complete Fuel Management (Phase 6)** early as the **Reference Implementation** (or immediately after Phase 1 + Phase 2 security gates, per Section 10 & 17) so every subsequent module replicates its exact engineering & UI standard.
4. Proceed phase-by-phase through Phases 3–19 with approval after each phase report.
