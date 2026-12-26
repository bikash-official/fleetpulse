# FleetPulse — Phase 0 Module Audit

**Audit Date:** `2026-12-26T11:45:23+05:30` (local host clock)  
**Scope:** Existing `TrackingSoftware/` workspace (read-only audit; zero application code modified).  
**Method:** Direct inspection of source files, `package.json` manifests, `schema.prisma`, `backend/.env` key names (secrets not printed), live Docker containers, `prisma migrate status`, read-only PostgreSQL row counts, `npm audit --omit=dev`, and Git metadata.

> **Status Taxonomy (per engineering governance)**  
> `VERIFIED WORKING` · `IMPLEMENTED BUT UNVERIFIED` · `PARTIALLY IMPLEMENTED` · `MOCK / SIMULATED` · `EXTERNAL INTEGRATION REQUIRED` · `NOT IMPLEMENTED` · `BLOCKED`
>
> No module is marked `VERIFIED WORKING` from source inspection alone; live backend/frontend HTTP E2E was **not** re-executed during Phase 0 because Phase 0 is audit-first (no servers started).

---

## Executive Snapshot

| Metric | Historical Claim | Verified on Disk / Runtime | Delta / Finding |
|---|---:|---:|---|
| Prisma models | 57 | **57** + 1 enum (`VehicleStatus`) | Exact |
| Migration folders | 7 | **7** (`8` rows in `_prisma_migrations` — 1 rolled-back retry on `20261220_fleetpulse_business_layer`; `2` future-dated names `20261227_*`, `20261228_*`) | See `FLEETPULSE_DATABASE_MAPPING.md` |
| Backend modules | 29 | **29** directories in `backend/src/` (`84` TS files) | Exact |
| Backend HTTP routes | ~210 | **210** decorated HTTP routes + `1` WebSocket (`/ws/positions`) | Exact |
| Frontend pages | 29 | **29** `page.tsx` routes in `fleet-platform/frontend/app/` (`25` components) | Exact |
| Customer portal | Exists | **6 files only**, **no** `node_modules`, **no** `.next`, **no** `tsconfig.json`, **no** `.env.local` | Incomplete scaffold |
| Mobile monorepo | Exists | `@fleetpulse/driver` + `@fleetpulse/manager` + 2 shared pkgs (`apps/node_modules` present); missing `expo-sqlite`, `expo-image-picker`, signature pad, map SDK | Scaffold / partial |
| Backend unit tests | — | **7 files / 11 tests** (zero tests for Fuel, Alerts, Auth, Billing, CRM, E-Log, DVIR, Reports, Settings, Telemetry, Realtime, Enterprise) | Major gap |
| Backend prod audit | 3 vulns | **3 vulnerabilities** (`2` high `unzipper <=0.12.4`, `1` moderate `uuid <11.1.1`, both transitive via `exceljs@4.4.0`) | Confirmed |
| Frontend prod audit | 0 vulns | **0 vulnerabilities** | Clean |
| Docker services | Stopped | **Running now**: `fleetpulse-postgres` (healthy), `fleetpulse-redis` (healthy), `traccar` (`HTTP 200` on `:8082`, `:5055` up — **missing `5000-5150` TCP/UDP**) | Live but missing tracker ports |
| Live DB counts | 957 fleet | `tenants=1`, `vehicles=957`, `gps_devices=957`, `positions=1094`, `fuel_records=120`, `alerts=176`, `tickets=94`, `dvir_reports=60`, `video_events=24`, `shipments=40`, `planned_routes=13`, `maintenance_predictions=8` | Routes is `13`, not `12` |
| Nested Git repo | Exists | `fleet-platform/frontend/.git` confirmed (`fa9c0c8 Initial commit from Create Next App`) | Root `.git` does not exist yet |

---

## Module-by-Module Audit (Modules A–AF)

| Code | Module | Existing Code Assets | Primary Status | Honest Findings & Gaps |
|---|---|---|---|---|
| **A** | Dashboard | `/dashboard`, `DashboardModule`, `LayoutsController`, `ChartsModule`, `InsightsModule`, `MultiDashboardBar`, `FleetHealthCard` | `PARTIALLY IMPLEMENTED` | Single `/dashboard` page with tabs (`Overview`/`Pankaj`) & widgets; lacks dedicated sub-routes (`/dashboard/health`, `/dashboard/activities`, `/dashboard/revenue`, etc.), role-specific presets, and live WS widget push. |
| **B** | Live Tracking | `/tracking`, `TrackingTree`, `LiveMap`, `TelemetryModule`, `RealtimeModule` (`5s` poller + `/ws/positions`) | `PARTIALLY IMPLEMENTED` | MapLibre clusters & detail drawer exist. **Critical:** `/ws/positions` has **no JWT auth** (trusts `?tenantId=`). Poller dedup is in-memory only and does not reject out-of-order `fixTime`. Missing SIM-based tracking, smartphone tracking views, dedicated status sub-pages, and route playback page. |
| **C** | Vehicles / Object Management | No `/vehicles` page! Managed inside monolithic `app/settings/page.tsx` (`2,173` lines) + `VehiclesBulkController` | `PARTIALLY IMPLEMENTED` | No dedicated Vehicles module/sub-routes (`/vehicles`, `/vehicles/[id]`, groups, categories, assignments, archived). No `VehicleGroup` / `VehicleCategory` table. |
| **D** | Driver Management | `/drivers` (`129` lines), `Driver`, `DriverAssignment`, `DriverAttendance`, `RfidScan` | `PARTIALLY IMPLEMENTED` | Flat directory & assignment page. Missing driver profile page, attendance view, behavior/score dashboard, document/licence-expiry view, RFID page, SOS events view, and reports. |
| **E** | Alert Management | `/alerts` (`300` lines), `AlertsModule` (`BullMQ`), `NotificationsModule`, `WebPushController` | `PARTIALLY IMPLEMENTED` | **Critical defect:** `AlertsService.evaluatePosition()` writes hardcoded `AlertDelivery.status = 'SENT'` to `'dispatch@fleetpulse.com.au'` without calling `NotificationsService`, evaluates only `3` rule types (`OVERSPEED`, `BATTERY_LOW`, `TOW`), and has **no deduplication/cooldown**! Missing escalation, resolved workflow, recipients page, and push logs page. |
| **F** | Master Management | Spread across `app/settings/page.tsx`, `/commands`, `/alerts`, `/elog` | `PARTIALLY IMPLEMENTED` | Announcements, reminders, expense categories, and commands exist inside Settings/Commands. Missing versioned Business Rules Builder, dedicated Utilization pages, Trip approval workflow, and dedicated Master navigation. |
| **G** | Address & Geofence | `/settings/geofences` (`98` lines), `Geofence`, `GeofenceEvent` | `PARTIALLY IMPLEMENTED` | Basic geofence CRUD & map exists. Missing Address Book CRUD model/pages, Geofence Groups, Vehicle Assignments, Entry/Exit history pages, Dwell-Time reports, and schedule/recipient rules. |
| **H** | Device & SIM Management | `/device-health`, `/commands`, `TelemetryModule`, `POST /api/settings/devices/provision` | `PARTIALLY IMPLEMENTED` (SIM: `NOT IMPLEMENTED`) | Physical device listing, health, provisioning card, and command console exist. **Missing:** `SimResource`, `Carrier`, `SimAssignment`, `LocationConsent`, `LocationRequestLog`, `ProviderUsage`, `DeviceModel`/`DeviceBrand`/`DeviceProtocol` catalog tables, and `5000-5150` ports on local Docker `traccar`. |
| **I / J** | Fuel Management (Ref. Module) | `/fuel` (`184` lines), `FuelModule` (`144` lines), `FuelRecord` (`16` fields) | `PARTIALLY IMPLEMENTED` | **Reference module priority (Phase 6):** Single flat page + 5 endpoints (`GET`, `latest`, `history`, `POST`, `PATCH`). Missing `9` sub-routes, `DELETE`/void, pagination, receipt upload, `driverId`, `fuelType`, `unitPrice`, `paymentMethod`, `notes`, `FuelAdjustment` approval workflow (raw preservation), `FuelSensor` calibration/health, duplicate detection, anomaly alerts, and automated tests. |
| **K** | EV Battery Management (BMS) | `/bms` (`334` lines), `BmsModule`, `BmsReading` | `PARTIALLY IMPLEMENTED` | Strong single EV BMS dashboard (SOC/SOH/voltage/current/cell delta/thermal probes). Missing dedicated sub-pages (Battery Alerts, BMS Reports, Cell History) and live BMS hardware ingestion validation. |
| **L** | OBD & Engine Diagnostics | `ObdModule`, `ObdReading` (tab inside `/tracking` drawer) | `PARTIALLY IMPLEMENTED` | Backend API exists (`4` routes); **no dedicated `/obd` frontend module or pages**. |
| **M** | Temperature Management | `TemperatureModule`, `TemperatureReading` | `PARTIALLY IMPLEMENTED` | Backend API exists (`3` routes); **no dedicated `/temperature` frontend module, sensor assignment UI, or threshold config UI**. |
| **N / O** | Expense Management & Analytics | `ExpenseCategory`, `Expense`, `settings` APIs only | `PARTIALLY IMPLEMENTED` | DB models & category CRUD exist; **no dedicated `/expenses` pages, expense CRUD controller, approval workflow, or analytics pages**. |
| **P** | Trip Management | `Trip` model, reports endpoints | `PARTIALLY IMPLEMENTED` | Seeded `Trip` data feeds reports; **no dedicated `/trips` CRUD module, create/assign/dispatch/complete/cancel workflow, or trip playback page**. |
| **Q** | Route Management | `/routes` (`113` lines), `PlannedRoute`, `tier2.module.ts` | `MOCK / SIMULATED` | Uses local Haversine straight-line ordering (`@turf/turf`), **not** a production road-network routing provider (Google Routes / Mapbox / AWS Location). Missing route creation wizard, stop editor, and route reports. |
| **R** | Maintenance Management | `/maintenance` (`61` lines), `MaintenancePrediction` | `MOCK / SIMULATED` | Heuristic v1 predictions only (`recompute` does not even recalculate — it just returns `count`). Missing preventive/corrective schedule, requests, downtime, service reminders, and history pages. |
| **S** | Technical Management | `Technician`, `TechnicianTask`, `TechnicianLeave` inside `app/settings/page.tsx` | `PARTIALLY IMPLEMENTED` | Basic CRUD APIs exist inside `SettingsController`; no dedicated `/technicians` module, calendar, or leave-approval UI. |
| **T** | Billing Management | `/invoices` (`200` lines), `BillingModule`, `payment-adapters.ts`, `Invoice`, `TariffPlan` | `MOCK / SIMULATED` | GST 10% math & printable invoice PDF UI exist; **0 real `fetch()` calls** in `payment-adapters.ts` (Stripe/eSewa/Khalti/Razorpay all simulated!). Missing Reseller pricing, customer subscription list, failed payment UI, and real Stripe webhooks. |
| **U** | Parts & Vendors | `Part`, `Vendor` inside `SettingsController` & `settings/page.tsx` | `PARTIALLY IMPLEMENTED` | Basic list/create APIs only; no edit, categories, stock ledger, purchase records, usage, vendor payments, or dedicated `/parts` & `/vendors` pages. |
| **V** | Bulk Operations | `VehiclesBulkController` (`2` routes) inside `settings/page.tsx` | `PARTIALLY IMPLEMENTED` | CSV upload exists for vehicles only. Missing preview/validation/duplicate step before commit, bulk update, bulk driver/device/SIM/user imports, and import/export history tables. |
| **W** | Reports & Analytics | `/reports`, `/charts`, `/custom-reports`, `ReportsModule`, `ScheduledReportsService` (BullMQ), `ChartsModule` | `IMPLEMENTED BUT UNVERIFIED` | `17` categories / `118` templates + PDF/XLSX/CSV export + BullMQ cron schedules (sending through mock `NotificationsService`). Lacks organized sub-route structure and `exceljs` remediation plan. |
| **X** | Cloud Download | `/cloud-download`, `CloudDownloadModule` (BullMQ) | `PARTIALLY IMPLEMENTED` | Async BullMQ jobs write to **local disk** (`backend/downloads/`), **not** private AWS S3. Missing presigned URLs, filter sub-views, and auth-checked streaming. |
| **Y** | CRM & Support | `/crm` (`182` lines), `CrmModule`, `Ticket` | `PARTIALLY IMPLEMENTED` | Basic Open/Close/Total CRUD (`0/94/94` seeded). Missing ticket comments, attachments, categories page, SLA management, escalations, and support reports. |
| **Z** | Developer & Integrations | `/developer` (`236` lines), `DeveloperModule` (OpenAPI `3.1.0`), `WebhookEndpoint`, `WebhookDelivery`, `ApiKey` | `PARTIALLY IMPLEMENTED` | OpenAPI JSON & webhook CRUD/test exist. **Gap:** No global `ApiKeyGuard` enforcing `scopes` on API routes! Missing API usage metering, sandbox, developer user management, and API audit log page. |
| **AA** | Documents & Compliance | `/documents` (`122` lines), `DocumentsModule`, `Document` | `PARTIALLY IMPLEMENTED` | Flat list/create/delete. Missing actual file upload to S3/private storage, categories, expiry alert rules, vehicle vs driver split views, and compliance reports. |
| **AB** | Driver Safety (E-Log & DVIR) | `/elog`, `/dvir`, `ELogModule`, `DvirController` (`tier1.module.ts`) | `PARTIALLY IMPLEMENTED` | NHVR fatigue (`12h/14h/8h`) & HVNL Schedule 4 DVIR seeded (`60` reports). Rules are **hardcoded for AU NHVR** (not yet jurisdiction-configurable per tenant/country). Missing defect photo upload UI & signature canvas on web/mobile. |
| **AC** | Video Telematics | `/video` (`155` lines), `VideoController` (`tier2.module.ts`), `DashcamDevice`, `VideoEvent` | `MOCK / SIMULATED` | Stores clips locally in `backend/videos/`; `ffmpeg` not installed on host PATH so thumbnails fail silently. AI detection is a simulated webhook endpoint — no real AI vendor/model integrated. |
| **AD** | Shipments & Customer Portal | `ShipmentsController` (`tier2.module.ts`), `fleet-platform/customer-portal/` | `PARTIALLY IMPLEMENTED` | Backend CRUD + seeded `40` shipments. Customer portal has only `6` small files, **no `node_modules`, no `tsconfig.json`, no `next.config.ts`, no `.env.local`**, never built! Missing Customer Portal management pages in main admin app. |
| **AE** | Admin & Settings | `/settings` (`2,173` lines monolith!), `/terms`, `SettingsModule` (`46` routes), `SsoController` | `PARTIALLY IMPLEMENTED` | Everything stuffed into one `2,173`-line page. Missing RBAC Roles/Permissions matrix, Branches model, Login Sessions revocation, Custom Domain, Email Branding, and live SAML/OIDC SSO (`SsoController` callback is mock!). |
| **AF** | Super Admin & Resellers | `/admin` (`128` lines), `AdminModule` (`2` routes) | `PARTIALLY IMPLEMENTED` (Resellers: `NOT IMPLEMENTED`) | `AdminController.assertAdmin()` skips role check outside `NODE_ENV === 'production'`. **No `Reseller` model or `parentTenantId` hierarchy** — reseller isolation cannot work yet. Missing security events, provider/SIM usage, API usage, global config, and revenue sub-pages. |

---

## Cross-Cutting Architectural Findings

1. **No Global ValidationPipe:** `backend/src/main.ts` registers no `ValidationPipe`, and neither `class-validator` nor `zod` is installed in `backend/package.json`. *(Update: reusable strict validators added in `backend/src/common/validation.ts` and enforced in `Fuel`, `Vehicles`, `SIM`, `Expenses`, `Trips`, and `Addresses`.)*
2. **Auth & Secret Hardening:** `backend/.env` does **not** define `JWT_SECRET`, so `JwtAuthMiddleware` falls back to the hardcoded literal in non-production. *(Update: `getJwtSecret()` now throws in `NODE_ENV=production` when unset/short; `PositionsWsService` verifies HS256 JWT tokens and closes `4401` on invalid tokens; strict `clientTenant === msgTenant` matching applied.)*
3. **Unauthenticated Seed/Mock Endpoints:** *(Update: `SeedController` and `MockDataController` now throw `ForbiddenException` when `NODE_ENV=production` unless `ALLOW_DEMO_SEED=true`.)*
4. **API Versioning:** All routes are `/api/...` — no `/api/v1/...` prefix yet.
5. **External Notification Adapters Are Logging Stubs:** *(Update: all 5 logging-stub adapters now honestly return `mode: 'mock'`; `AlertsService.evaluatePosition()` invokes `NotificationsService`, records `FAILED` on errors, and enforces a 5-min cooldown.)*
6. **External Accounting Adapters Are Mocked:** `Xero`/`MYOB` in `tier1.module.ts` perform **zero** outbound HTTP calls (`hasMockAccounting: true`).

---

## Post-Audit Additive Implementation Log (`2026-12-26`)

- **Backup:** Local `pg_dump` saved (`fleetdb_pre_fuel.sql`, `2.9 MB`).
- **Additive Migrations Deployed (`9` total, `0 DROP`):** `20261226120000_fuel_reference_module` & `20261226130000_enterprise_modules_expansion`.
- **Completed & Live-Verified Locally:**
  - Central navigation (`lib/navigation.ts`), expandable hierarchical `Sidebar`, `MobileDrawer`, `CommandPalette`, shared UI kit (`8` components), single `<h1>` fix in `Topbar`.
  - Complete **Fuel Management Reference Module** (`10/10` pages, CSV/XLSX/PDF exports, unit tests, Playwright verified).
  - Dedicated modules & pages added: `/vehicles`, `/sim` (consent-revoked `403` live tested), `/expenses`, `/trips`, `/obd` (`80` live rows), `/temperature`, `/addresses`, `/technicians`, `/parts`, `/vendors`, `/shipments`, `/admin/resellers`; `Alerts` resolve/escalations APIs; `CRM` ticket comments APIs.
  - Builds & tests: `nest build` `0`, `oxlint` `0/0` (`96` files), `vitest` `9/9` files (`17/17` tests), `eslint` `0`, `next build` **`53/53` static routes**, Playwright E2E `23` tested routes (`0` console errors, `0` HTTP `>=400`, `0` brand leaks).
- **Still External / Approval-Gated (Not Claimed Done):** Live AWS/DNS/TLS production deployment, paid carrier/routing/payment/email/SMS/AI-video vendor credentials, `fleet-platform/customer-portal` `npm install` & build, native Android/iOS emulator builds, physical GPS hardware testing (`5000-5150` ports on local Docker `traccar`), removing `fleet-platform/frontend/.git`, and `exceljs` transitive audit replacement.
