# FleetPulse — Role Access Matrix & Phase 0 Taxonomy Audit

**Date:** 2026-12-28 | **Branch:** `feat/enterprise-operations-and-backoffice` | **Phase:** 0 (Read-Only Audit — NO Application Code Modified)

> **Baseline Confirmed Untouched:**
> - **Vehicles Benchmark:** `957` total (`RUNNING: 144`, `IDLE: 22`, `STOPPED: 611`, `INACTIVE: 173`, `NO_DATA: 7`, `81.19%` availability)
> - **Database Migrations:** `15` finished migrations in `_prisma_migrations` (`0 DROP`)
> - **Navigation & PWA:** `IconSidebar.tsx` (`70px` rail), `sw.js` (`fleetpulse-pwa-v4`), and `public/manifest.json` untouched
> - **Phase 4 Carry-Over Note:** `admin.module.ts:164-168` (`NOT_CONFIGURED` does not force `overallStatus=DEGRADED`) and `admin.spec.ts` (5/5 tests) are **already implemented** in commit `8b703c8` (PR #3).

---

## 1. Canonical 5-Rung Role Ladder & Legacy Mapping

Currently `User.role` in `backend/prisma/schema.prisma:223` is a free-form `String @default("OPERATOR")` — **there is no Prisma `Role` enum yet**. Phase 1 will enforce the 5 canonical rungs (preserving backward compatibility via legacy normalization; **zero parallel role system**):

| Rung | Label | Canonical Role | Legacy Strings Mapped | Scope | Default `ViewMode` |
|---|---|---|---|---|---|
| **①** | `PLATFORM_OWNER` | `SUPER_ADMIN` | `BACK_OFFICE_ADMIN`, `PLATFORM_ADMIN` | Global (all tenants, registry, platform health, resellers) | `FULL` |
| **②** | `RESELLER` | `RESELLER` | `PARTNER`, `SUPPORT_AGENT` *(read-only subset)* | Managed tenants (`Tenant.resellerId`) + registry read | `FULL` |
| **③** | `CUSTOMER_ADMIN` | `OWNER` | `ADMIN` *(tenant-scoped)*, `BRANCH_MANAGER` | Own tenant ONLY (`req.user.tenantId` from JWT) | `FULL` (fleet-only subset — **NO** platform/registry/ports!) |
| **④** | `DISPATCHER` | `MANAGER` | `DISPATCHER`, `OPERATOR`, `CUSTOMER`, `VIEWER`, `READ_ONLY`, `INSTALLER` *(pair-only note)* | Own tenant operational subset | `CUSTOMER_SIMPLE` |
| **⑤** | `DRIVER` | `DRIVER` | — | Self / assigned vehicle only | Stripped Driver PWA shell |

> **Important Security Clarification:** In the existing codebase, `'OWNER'` is conflated with `'SUPER_ADMIN'` in `@Roles('SUPER_ADMIN', 'ADMIN', 'OWNER')`. In the locked model, **`OWNER` = Rung ③ `CUSTOMER_ADMIN`** and MUST be removed from platform-global `/api/admin/**`, registry, and gateway admin endpoints.

---

## 2. Critical Current-State Exposure Findings (FLAW LIST)

| # | Severity | Surface | Current Behavior | Impact / Fix Required (Phase 1–3) |
|---|---|---|---|---|
| **F1** | **P0** | `ProtocolsController` (`GET /api/protocols`, `/:code`), `DeviceModelsController` (`GET /api/device-models`), `DeviceCompatibilityController` (`supported-devices`, `mappings`, `:model/configuration`) | **Zero `@Roles(...)` decorator** in `device-compatibility.module.ts:539-592` | `OWNER`, `MANAGER`, `DISPATCHER`, `DRIVER` can fetch full protocol families, transports, engines, and raw ports. Restrict to `@Roles('SUPER_ADMIN', 'RESELLER')` (with a separate stripped customer-friendly model list DTO for `/pair-device`). |
| **F2** | **P0** | `AdminController` (`/api/admin/**`) in `admin.module.ts:64` | `@Roles('SUPER_ADMIN', 'ADMIN', 'OWNER')` — includes `OWNER`, omits `RESELLER` | Customer `OWNER` can read global tenants, MRR, all users, all resellers, global logs, subscriptions, and platform health! Change to `@Roles('SUPER_ADMIN', 'RESELLER')` with reseller tenant scoping. |
| **F3** | **P0** | `GatewayController` (`/api/gateway/metrics`, `/outbox/stats`, `/outbox/replay-failed`, `/protocols`, `/device-statuses`) | `replay-failed` allows `OWNER`; `metrics`/`outbox/stats`/`protocols`/`device-statuses` have **NO `@Roles`** | Any tenant user can read gateway metrics, listener ports, and protocol list. Lock admin/infra endpoints to `@Roles('SUPER_ADMIN', 'RESELLER')`. |
| **F4** | **P0** | `navigation.ts:235` (`Super Admin` module) + `Vehicles & Assets` children | `Super Admin` has `roles: ["SUPER_ADMIN", "OWNER", "ADMIN"]`; `GPS Gateway`, `Device Type Mapping`, `Compatibility Catalog`, `GPS Simulator`, `Troubleshooting` have **NO `roles:` filter** | Customer `OWNER` in `FULL` mode sees the Super Admin shield icon, GPS Gateway, Protocol Mapping, Simulator, and Compatibility Catalog in `IconSidebar`. |
| **F5** | **P0** | Frontend App Router URL Guards (`/admin/**`, `/gateway`, `/devices/mapping`, `/device-compatibility`, `/simulator`, `/troubleshooting`) | **Zero client/server route role guards** found on any of these pages | Typing `/admin`, `/gateway`, `/devices/mapping`, `/device-compatibility`, or `/simulator` directly renders the page shell for ANY logged-in role (including `CUSTOMER_ADMIN` / `DRIVER`). Note: `/settings/device-integration` does **not** exist yet — the actual screens are `/devices/mapping`, `/device-compatibility`, `/gateway`, `/simulator`. |
| **F6** | **P1** | `/pair-device` (`app/pair-device/page.tsx`) | Directly renders `Protocol Family (15 live)`, `Native Gateway`, `Bridge Protocols`, `PROD Endpoint`, `DEV Listener`, raw TCP/UDP port input, and `lifecycleStatus` codes | Customers must only see Brand + Model + friendly hint (e.g., `"4G tracker"`), IMEI, optional SIM, vehicle selector, and printable install card — NEVER `ProtocolFamily`, `IngestionEndpoint`, `UDP`, or port tables. |
| **F7** | **P1** | Missing `/api/admin/{protocols,device-models,endpoints}` CRUD | Grep confirmed **zero** `@Controller('api/admin/protocols')` / `device-models` / `endpoints` routes exist today | Only read-only `/api/protocols` and `/api/device-models` exist. Phase 1 should add admin-only CRUD only if required for registry management (or confirm scope). |
| **F8** | **P1** | `ViewModeController` (`view-mode.service.ts:100`) & `BillingController` (`billing.controller.ts:59`) | `@Roles('SUPER_ADMIN', 'OWNER', 'ADMIN')` — omits `RESELLER`; `ViewMode` allows any user to call `PATCH /api/view-mode` to switch to `FULL` | Check whether `DISPATCHER`/`DRIVER` should be prevented from self-escalating `ViewMode` to `FULL`, and drive visibility from **role first, ViewMode second**. |
| **F9** | **P1** | `public/manifest.json` (static) & `sw.js` (`fleetpulse-pwa-v4`) | No dynamic `app/manifest.ts` reading `Tenant.sidebarTitle` / `brandColor` / `logoUrl`. Single shared `fleetpulse-pwa-v4-api` CacheStorage bucket with no user/tenant key or logout purge | Reseller customers cannot install a white-labeled PWA yet; shared offline `/api/*` cache risks leaking stale admin responses to a customer on the same browser. |
| **F10** | **P2** | `SimManagement`, `Troubleshooting`, `GpsSimulator` controllers | No `@Roles` decorators on `api/simulator` or `api/troubleshooting` | Customers could trigger synthetic GPS packets (`api/simulator`) or read platform troubleshooting endpoints. Lock simulator to `SUPER_ADMIN` only. |

---

## 3. Sidebar / Navigation Matrix (`IconSidebar.tsx` & `navigation.ts`) × 5 Rungs

Legend: **VISIBLE** | **HIDDEN** | **READ-ONLY** | *(Current Leak Flag marked **⚠ LEAK**)*

| Sidebar Module / Child | Route | ① `PLATFORM_OWNER` | ② `RESELLER` | ③ `CUSTOMER_ADMIN` | ④ `DISPATCHER` | ⑤ `DRIVER` | Current Audit Note |
|---|---|---|---|---|---|---|---|
| **Dashboard** | `/dashboard` | VISIBLE | VISIBLE | VISIBLE | VISIBLE | HIDDEN *(Driver home)* | Same page; customer hides platform widgets |
| **Live Tracking** (group) | `/tracking` | VISIBLE | VISIBLE | VISIBLE | VISIBLE | HIDDEN | Fleet map & status bar |
| ↳ Live Map / Playback / Trips / Routes / Addresses / Geofences | `/tracking`, `/playback`, `/trips`, `/routes`, `/addresses`, `/geofences` | VISIBLE | VISIBLE | VISIBLE | VISIBLE *(Geofences READ-ONLY)* | HIDDEN | OK |
| **Vehicles & Assets** (group) | `/vehicles` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY | HIDDEN | Split admin-only items below! |
| ↳ All Vehicles / Vehicle Groups / Shipments & ePOD | `/vehicles`, `/vehicle-groups`, `/shipments` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY | HIDDEN | Customer fleet |
| ↳ Pair Device *(guided friendly flow)* | `/pair-device` | VISIBLE | VISIBLE | VISIBLE *(simplified)* | HIDDEN | HIDDEN | **⚠ F6** exposes raw protocol/ports today |
| ↳ Device Onboarding / Inventory / SIM Cards / SIM Mgmt / Installations / SIM & Carriers / Device Health | `/onboarding`, `/devices`, `/sim-cards`, `/sim-management`, `/installations`, `/sim`, `/device-health` | VISIBLE | VISIBLE | READ-ONLY *(own tenant devices/SIMs, no raw APN/port table)* | HIDDEN | HIDDEN | Scope SIM credentials & carrier admin |
| ↳ **Device Type Mapping** | `/devices/mapping` | VISIBLE | READ-ONLY | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F4/F5 LEAK** to `OWNER` today |
| ↳ **Compatibility Catalog** | `/device-compatibility` | VISIBLE | READ-ONLY | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F4/F5 LEAK** to `OWNER` today |
| ↳ **GPS Gateway** | `/gateway` | VISIBLE | READ-ONLY | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F4/F5 LEAK** to `OWNER` today |
| ↳ **GPS Simulator (Dev)** | `/simulator` | VISIBLE *(non-prod)* | **HIDDEN** | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F4/F5/F10 LEAK** to `OWNER` today |
| ↳ **Troubleshooting** | `/troubleshooting` | VISIBLE | READ-ONLY | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F4/F5 LEAK** to `OWNER` today |
| **Fuel Management** (11 sub-items) | `/fuel/**`, `/fuel-cards` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY | HIDDEN | Customer-scoped |
| **Drivers & Safety** (9 sub-items) | `/drivers`, `/elog`, `/dvir`, `/video-telematics`, `/coaching`, `/eld-logs`, `/compliance`, `/documents`, `/video` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY | DVIR only *(Driver shell)* | Strip other tabs for Driver |
| **Alerts & Control** (`Alerts & SOS`, `Device Commands`) | `/alerts`, `/commands` | VISIBLE | VISIBLE | VISIBLE | Alerts VISIBLE / Commands HIDDEN | SOS only | Immobilizer stays admin/owner + OTP |
| **Telemetry & Maint.** (12 sub-items) | `/bms`, `/obd`, `/temperature`, `/maintenance`, `/work-orders`, `/parts-inventory`, `/assets`, `/tyres`, `/yard-management`, `/technicians`, `/parts`, `/vendors` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(core)* | HIDDEN | Tenant-scoped |
| **Reports & Analytics** (6 sub-items) | `/reports`, `/charts`, `/analytics`, `/sustainability`, `/custom-reports`, `/cloud-download` | VISIBLE | VISIBLE | VISIBLE *(no platform metrics)* | READ-ONLY *(Standard/Fuel/Playback)* | HIDDEN | OK |
| **Finance & Support** | `/expenses`, `/invoices`, `/crm`, `/integrations`, `/developer`, `/help` | VISIBLE | VISIBLE | VISIBLE *(own invoices/CRM/help; Developer HIDDEN unless enabled)* | Help only | HIDDEN | Hide `/developer` from basic customers |
| **Settings** (11 sub-items) | `/settings/**`, `/security`, `/audit-logs`, `/terms` | VISIBLE | VISIBLE *(no global billing)* | VISIBLE *(own tenant only; no global tariff edit)* | Profile/Terms only | HIDDEN | OK |
| **Super Admin (Back Office)** | `/admin/**` | VISIBLE | VISIBLE *(scoped to own tenants)* | **HIDDEN** | **HIDDEN** | **HIDDEN** | **⚠ F2/F4/F5 LEAK** (`OWNER` included today!) |
| **Driver PWA Shell** *(Target Phase 3)* | My Vehicle, My Trips, DVIR, ePOD, SOS | HIDDEN *(previewable via View As)* | HIDDEN | HIDDEN | HIDDEN | **VISIBLE** | Not built as stripped shell yet |

---

## 4. Complete Frontend App Router Route Matrix (All 102 Routes) × 5 Rungs

| Group | Route(s) | ① `PLATFORM_OWNER` | ② `RESELLER` | ③ `CUSTOMER_ADMIN` | ④ `DISPATCHER` | ⑤ `DRIVER` | Flag |
|---|---|---|---|---|---|---|---|
| **Public / Unauth** | `/`, `/login`, `/register`, `/terms`, `/offline`, `/share/[token]` | VISIBLE | VISIBLE | VISIBLE | VISIBLE | VISIBLE | Public by design |
| **Back Office / Admin (9 routes)** | `/admin`, `/admin/customers`, `/admin/users`, `/admin/resellers`, `/admin/logs`, `/admin/subscriptions`, `/admin/tickets`, `/admin/devices`, `/admin/vehicles` | VISIBLE | VISIBLE *(own tenants; `/admin/resellers` READ-ONLY)* | **HIDDEN** *(redirect → `/dashboard`)* | **HIDDEN** | **HIDDEN** | **⚠ F2/F5** — currently reachable by URL for all roles & `OWNER` passes API guard |
| **Protocol / Gateway / Dev (4 routes)** | `/gateway`, `/devices/mapping`, `/device-compatibility`, `/simulator` | VISIBLE | READ-ONLY *(`/simulator` HIDDEN)* | **HIDDEN** *(redirect → `/dashboard`)* | **HIDDEN** | **HIDDEN** | **⚠ F1/F4/F5** — currently open to all roles |
| **Diagnostics (1 route)** | `/troubleshooting` | VISIBLE | READ-ONLY | **HIDDEN** *(redirect → `/dashboard`)* | **HIDDEN** | **HIDDEN** | **⚠ F4/F5** |
| **Customer Pairing (2 routes)** | `/pair-device`, `/onboarding` | VISIBLE | VISIBLE | VISIBLE *(friendly mode — no raw protocols/ports)* | HIDDEN | HIDDEN | **⚠ F6** — strip technical fields for Rung ③ |
| **Core Fleet & Tracking (8 routes)** | `/dashboard`, `/tracking`, `/playback`, `/trips`, `/routes`, `/addresses`, `/geofences`, `/charts` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(`/dashboard`, `/tracking`, `/playback`, `/trips`, `/charts`)* | My Vehicle / My Trips *(Phase 3 shell)* | Tenant-scoped |
| **Vehicles, Devices & SIMs (9 routes)** | `/vehicles`, `/vehicles/[id]`, `/vehicle-groups`, `/devices`, `/device-health`, `/sim`, `/sim-cards`, `/sim-management`, `/installations` | VISIBLE | VISIBLE | VISIBLE *(own tenant; SIM APN secrets masked)* | READ-ONLY *(`/vehicles`, `/vehicles/[id]`)* | My Vehicle READ-ONLY | Check API masking |
| **Fuel Suite (12 routes)** | `/fuel`, `/fuel/dashboard`, `/fuel/records`, `/fuel/refuelling`, `/fuel/consumption`, `/fuel/sensors`, `/fuel/adjustments`, `/fuel/trends`, `/fuel/economy`, `/fuel/alerts`, `/fuel/reports`, `/fuel-cards` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(`/fuel/reports`, `/fuel/dashboard`)* | HIDDEN | Tenant-scoped |
| **Drivers, Safety & Compliance (10 routes)** | `/drivers`, `/drivers-and-safety`, `/elog`, `/dvir`, `/eld-logs`, `/coaching`, `/compliance`, `/documents`, `/video`, `/video-telematics` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(Drivers, E-Log, DVIR, Docs)* | `/dvir` VISIBLE *(Driver shell)* | Tenant-scoped |
| **Alerts & Commands (2 routes)** | `/alerts`, `/commands` | VISIBLE | VISIBLE | VISIBLE | `/alerts` VISIBLE; `/commands` HIDDEN | SOS only | Immobilizer OTP gated |
| **Telemetry & Maintenance (12 routes)** | `/bms`, `/obd`, `/temperature`, `/maintenance`, `/work-orders`, `/parts`, `/parts-inventory`, `/assets`, `/tyres`, `/yard-management`, `/technicians`, `/vendors` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(`/bms`, `/obd`, `/temperature`)* | HIDDEN | Tenant-scoped |
| **Reports & Shipments (6 routes)** | `/reports`, `/analytics`, `/sustainability`, `/custom-reports`, `/cloud-download`, `/shipments` | VISIBLE | VISIBLE | VISIBLE | READ-ONLY *(`/reports`, `/cloud-download`)* | `/shipments` ePOD *(Driver shell)* | Tenant-scoped |
| **Business, API & Support (6 routes)** | `/expenses`, `/finance`, `/invoices`, `/crm`, `/integrations`, `/developer`, `/help` *(7 routes)* | VISIBLE | VISIBLE | VISIBLE *(own tenant; `/developer` opt-in)* | `/help` only | `/help` only | Note `/finance` + `/expenses` |
| **Settings (11 routes)** | `/settings`, `/settings/general`, `/settings/master`, `/settings/geofences`, `/settings/technical`, `/settings/billing`, `/settings/bulk`, `/settings/developer`, `/settings/profile`, `/security`, `/audit-logs` | VISIBLE | VISIBLE *(no global billing)* | VISIBLE *(own tenant; `/settings/developer` opt-in; no platform settings)* | `/settings/profile` only | HIDDEN | Note: `/settings/device-integration` does **not** exist |

*(Count sanity: 6 public + 9 admin + 4 gateway/dev + 1 diag + 2 pairing + 8 tracking + 9 vehicles/SIM + 12 fuel + 10 drivers/safety + 2 alerts/cmds + 12 maint/telemetry + 6 reports/shipments + 7 business + 11 settings + 3 aliases/sub-paths = **102 App Router pages** verified against `next build`.)*

---

## 5. Admin, Protocol, Gateway & Core API Endpoint Matrix × 5 Rungs

| Endpoint(s) | Controller | Current `@Roles` | ① `PLATFORM_OWNER` | ② `RESELLER` | ③ `CUSTOMER_ADMIN` | ④ `DISPATCHER` | ⑤ `DRIVER` | Action |
|---|---|---|---|---|---|---|---|---|
| `GET /api/admin/health`, `system-health`, `troubleshoot` | `AdminController` | `SUPER_ADMIN, ADMIN, OWNER` | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F2** Remove `OWNER`, add `RESELLER` |
| `GET /api/admin/overview`, `customers`, `users`, `vehicles`, `devices`, `subscriptions`, `support`, `tickets`, `logs` | `AdminController` | `SUPER_ADMIN, ADMIN, OWNER` | VISIBLE | READ-ONLY *(own tenants)* | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F2** Scope Rung ② by `resellerId` |
| `GET /api/admin/partners`, `GET/POST /api/admin/resellers`, `PATCH /api/admin/tenants/:id/{status,reseller}` | `AdminController` | `SUPER_ADMIN, ADMIN, OWNER` | VISIBLE | READ-ONLY *(self)* / POST **403** | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F2** Mutate = Rung ① only |
| `GET /api/protocols`, `GET /api/protocols/:code` | `ProtocolsController` | **NONE** | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F1** Add `@Roles('SUPER_ADMIN','RESELLER')` |
| `GET /api/device-models` | `DeviceModelsController` | **NONE** | VISIBLE | READ-ONLY | **HIDDEN (403)** *(use friendly DTO)* | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F1** Add customer-safe `/api/onboarding/models` or stripped projection |
| `GET /api/device-compatibility/{supported-devices,mappings,:model/configuration}` | `DeviceCompatibilityController` | **NONE** | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F1** Add `@Roles('SUPER_ADMIN','RESELLER')` |
| `/api/admin/{protocols,device-models,endpoints}` CRUD | *(Not yet implemented)* | N/A | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F7** Confirm if CRUD needed in Phase 1 |
| `GET /api/gateway/health` | `GatewayController` | `@Public()` | Public | Public | Public | Public | Public | OK (liveness; strip listener ports for anon?) |
| `GET /api/gateway/{metrics,protocols,outbox/stats,device-statuses}` | `GatewayController` | **NONE** | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F3** Add `@Roles('SUPER_ADMIN','RESELLER')` |
| `POST /api/gateway/outbox/replay-failed` | `GatewayController` | `SUPER_ADMIN, OWNER, ADMIN` | VISIBLE | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F3** Remove `OWNER`/`ADMIN` |
| `POST /api/gateway/ingest/osmand` | `GatewayController` | `@Public()` + token | Device token | Device token | Device token | Device token | Device token | OK (`GATEWAY_OSMAND_TOKEN`) |
| `ALL /api/simulator/**` | `GpsSimulatorController` | **NONE** | VISIBLE *(non-prod)* | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F10** Lock to `SUPER_ADMIN` |
| `ALL /api/troubleshooting/**` | `TroubleshootingController` | **NONE** | VISIBLE | READ-ONLY | **HIDDEN (403)** | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F10** Lock to Rung ①+② |
| `PATCH /api/view-mode/tenant` | `ViewModeController` | `SUPER_ADMIN, OWNER, ADMIN` | VISIBLE | VISIBLE *(own tenants)* | VISIBLE *(own tenant)* | **HIDDEN (403)** | **HIDDEN (403)** | **⚠ F8** Add `RESELLER` + View As preview |
| `GET /api/vehicles/grid`, `/api/vehicles/:id/workspace`, `POST /api/vehicles/:id/pair-device` | `VehiclesController` | Auth only (`@TenantId()`) | VISIBLE | VISIBLE *(scoped)* | VISIBLE *(own tenant)* | READ-ONLY *(no pair)* | READ-ONLY *(assigned only)* | Enforce `@Roles` + cross-tenant `404` |
| `GET /api/dashboard/metrics`, `/api/charts/**`, `/api/tracking/**` | Dashboard / Charts / Tracking | Auth only (`@TenantId()`) | VISIBLE | VISIBLE *(scoped)* | VISIBLE *(own tenant)* | READ-ONLY | Own vehicle only | Add `@Roles` where appropriate |
| `POST /api/billing/**` | `BillingController` | `SUPER_ADMIN, OWNER, ADMIN` | VISIBLE | VISIBLE *(own)* | VISIBLE *(own)* | **HIDDEN (403)** | **HIDDEN (403)** | Tenant-scoped billing |
| `ALL /api/dvir/**`, `/api/elog/**`, `/api/shipments/**` | Tier1/2/E-Log | Auth only (`@TenantId()`) | VISIBLE | VISIBLE | VISIBLE | READ-ONLY | DVIR/ePOD submit own | Tenant-scoped |

---

## 6. PWA & White-Label Readiness Audit

- **Manifest:** Currently static [manifest.json](file:///c:/Users/yadav/Downloads/TrackingSoftware/fleet-platform/frontend/public/manifest.json) (referenced by [layout.tsx](file:///c:/Users/yadav/Downloads/TrackingSoftware/fleet-platform/frontend/app/layout.tsx#L30)). No dynamic `app/manifest.ts` exists yet. `Tenant` already stores `sidebarTitle`, `brandColor`, and `logoUrl` (`schema.prisma:84-87`) — **zero migration needed** for Phase 3 white-label manifest!
- **Install Button:** No `beforeinstallprompt` button or iOS "Add to Home Screen" instructions modal exists in `Topbar.tsx` yet.
- **Service Worker ([sw.js](file:///c:/Users/yadav/Downloads/TrackingSoftware/fleet-platform/frontend/public/sw.js)):** `fleetpulse-pwa-v4` caches all `GET /api/*` responses in a single shared `fleetpulse-pwa-v4-api` bucket with **no logout cache clear** and **no role/tenant segmentation**. Phase 3 must purge the API cache on logout / role switch / "View As" exit and avoid caching `/api/admin/**` responses offline.

---

## 7. Open Questions Before Starting Phase 1

1. **Missing `/api/admin/{protocols,device-models,endpoints}` CRUD:** Do you want Phase 1 to add full admin-only CRUD controllers for `ProtocolFamily`, `GpsDeviceModel`, and `IngestionEndpoint`, or lock down the existing read-only registry endpoints first?
2. **`/pair-device` customer model list:** Since `GET /api/protocols` and `GET /api/device-models` must return **`403`** for `CUSTOMER_ADMIN`, should Phase 1/2 expose a clean stripped endpoint (e.g., `GET /api/onboarding/device-choices` returning `{ id, brand, model, friendlyLabel }` only — zero ports, zero `ProtocolFamily`, zero transport strings) for the customer `/pair-device` flow?
3. **`ADMIN` legacy role interpretation:** In legacy rows, `ADMIN` may mean either `PLATFORM_OWNER` or tenant-level `CUSTOMER_ADMIN`. Confirm mapping: `ADMIN` → `OWNER` (tenant-scoped Rung ③, safer default-deny!) and only `SUPER_ADMIN` gets global Rung ① access.
4. **Prisma `Role` enum vs TypeScript canonical enum:** To preserve zero schema migrations (`15` untouched), confirm implementing the canonical 5-rung enum + legacy mapper in TypeScript (`backend/src/auth/roles.ts`) rather than altering `User.role` column type in PostgreSQL (which would require a 16th migration).

---

*Stopping here at Phase 0 as instructed. Confirm approval and answers to the 4 questions above to proceed to Phase 1.*
