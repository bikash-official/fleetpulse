# FleetPulse — Phase 0 Final Bug Sweep Audit

> **Date:** 2026-12-28 | **Branch:** `feat/enterprise-operations-and-backoffice` | **HEAD:** `29c4515`
> **Mode:** Static source-code + live Docker PostgreSQL (`fleetdb`) audit. **Zero edits made prior to Phase 1 approval.**
> **Honest Scope Note:** Local app servers (`3000`, `3002`, `3011`) are currently stopped after a workspace server restart; live HTTP/Playwright checks will execute once you approve starting them or proceeding to Phase 1/2.

## Executive Summary
| Metric | Audited Count | Notes |
|---|---|---|
| SaaS frontend `page.tsx` routes | **99** | 95 active + 4 redirects (Next.js compiles **102** total build routes incl. special entries) |
| Marketing `page.tsx` routes | **7** | Compiles **12** static entries incl. `_not-found`, `icon.svg`, `robots.txt`, `sitemap.xml` |
| Backend controller routes | **490** | 8 `PUBLIC`, 57 `SUPER_ADMIN`/`RESELLER`, 425 `AUTH` |
| Duplicate backend route signatures | **3** | Video routes shadowed by `Tier2Module` over `VideoTelematicsModule` |
| Legacy `Sidebar.tsx` callers | **1** | **Only** `SettingsWorkspace.tsx` (8 `/settings/*` routes) |
| Stale `localhost:3001` references | **0** | Clean (fixed in `29c4515`) |
| Dead `navigation.ts` links | **0** | Clean |
| Dead static page links | **0** | Clean |
| Missing requested UI routes | **2** | `/settings/device-integration`, `/ledger` |
| Raw `fetch` lacking `res.ok` check | **4** | `/cloud-download`, `/commands`, `/crm`, `/documents` |
| `useSWR` lacking error state | **31** | Includes `/crm`, `/integrations`, `/settings/geofences`, `/developer` |
| `useSWR` lacking loading state | **31** | Includes `/crm`, `/integrations`, `/settings/geofences`, `/developer` |
| XSS sink (`document.write`) | **1** | `fleet-platform/frontend/app/invoices/page.tsx` |
| Hardcoded `vercel.app` URL | **1** | `fleet-platform/frontend/app/help/page.tsx` |
| Stale tour key (`fleetpulse_tour_dismissed`) | **1** | `fleet-platform/frontend/app/help/page.tsx` |
| Raw `<img>` tags (verify QR vs remote) | **5** | `pair-device`, `security`, `vehicles`, `vehicles/[id]`, `ShareVehicleModal` |

---

## 1. The Supabase Trap (Environment Truth Check)
- **What is actually configured locally:**
  - `backend/.env` sets `DATABASE_URL` host to **`localhost`** (Docker container `fleetpulse-postgres`, database `fleetdb`).
  - Verified row counts in local Docker `fleetdb`: **113 tables**, **15 applied Prisma migrations**, **957 vehicles**, **958 GPS devices**, **15 protocol families**, **14 device models**, **26 ingestion endpoints**, **94 CRM tickets**, **6 invoices**, **60 expenses**, **8 fuel-card transactions**, **8 toll transactions**, **0 Zapier hooks**, **1 tenant**, **2 users**.
  - **No Supabase SDK or Supabase URL** exists in `backend/` or `fleet-platform/frontend/.env.local`. (Unrelated `supabase_*_Carhire` Docker containers belong to a separate local project and must not be touched.)
- **Why live Vercel deployments show empty/erroring pages:**
  - Deployed frontend builds only serve UI chrome unless `NEXT_PUBLIC_API_URL` points to a live reachable NestJS backend **AND** that backend's `DATABASE_URL` points to a Postgres database containing all 15 migrations + seeded data.
  - Pointing a backend at an empty Supabase database causes HTTP 500/503/empty responses across dashboard, billing, CRM, expenses, integrations, and device registry.
- **Local tunnel tooling check:** `cloudflared.exe` **is installed** (`C:\Program Files (x86)\cloudflared\cloudflared.exe`); `ngrok` is **not** installed locally.

---

## 2. Deep-Dive A — Settings Navigation Duplication
- **Root cause:** `fleet-platform/frontend/components/settings/SettingsWorkspace.tsx` is the **only file** in the repository still importing the legacy 272px `components/Sidebar.tsx`. It also renders a horizontal 8-tab `role="tablist"` bar (`General`, `Master`, `Address & Geofence`, `Technical`, `Billing`, `Bulk Action`, `Developer`, `Profile & AU`).
- **Inconsistency:** `IconSidebar` already defines the **11-item Settings drawer**:
  1. General (`/settings/general`)
  2. Master (`/settings/master`)
  3. Geofences (`/settings/geofences`) — **already uses `AppShell`**, so it looks completely different from the other 8 settings routes!
  4. Technical (`/settings/technical`)
  5. Billing Config (`/settings/billing`)
  6. Bulk Actions (`/settings/bulk`)
  7. API Keys (`/settings/developer`)
  8. Security & 2FA (`/security`)
  9. Audit Logs (`/audit-logs`)
  10. Profile & AU (`/settings/profile`)
  11. Terms & Privacy (`/terms`)
- **Additional issues:** `SettingsWorkspace.tsx` calls `refreshAll()` (14 parallel fetches on every tab via `lib/fleet-api.ts`, which lacks silent 401 refresh retry).
- **Phase 1 Fix Plan:** Replace `Sidebar` + horizontal top tab bar in `SettingsWorkspace.tsx` with `AppShell` (making `IconSidebar`'s 11-item drawer the single navigation source), lazy-load only the active tab's API calls, upgrade `lib/fleet-api.ts` to use `fetchWithAuthRetry`, and retire/remove `components/Sidebar.tsx` once zero imports remain.

---

## 3. Deep-Dive B — Finance & Support Page Root Causes
All backend APIs exist and have seeded rows in local `fleetdb` (**zero missing endpoints** for existing pages). Failures stem from frontend error handling, auth retry gaps, XSS risk, and (on Vercel) unconfigured backend/empty external DB:

| Page | Backend Endpoint(s) | Local DB Rows | Confirmed Code Defect |
|---|---|---|---|
| `/finance` | Redirects to `/invoices` | — | Redirect alias only (no standalone UI) |
| `/ledger` | **None** | — | Standalone route **MISSING** (billing ledger is `/invoices`; fuel ledger is `/fuel/records`) |
| `/invoices` | `/api/billing/{entitlements,invoices,checkout,change-plan}`, `/api/documents` | 6 invoices | Raw `fetch` (no silent 401 refresh); **`win.document.write` XSS sink** with unescaped invoice strings; expiry tab lacks `ErrorState` |
| `/expenses` | `/api/expenses`, `/api/expenses/analytics`, `/api/expenses/:id/approve` | 60 expenses | Analytics `useSWR` omits error/loading; `approve()` lacks error banner; blank chart axes on error/empty |
| `/crm` | `/api/crm/{stats,tickets}` | 94 tickets | Raw `fetch` lacks `res.ok` check (**crashes on 401/500/503 with `tickets.filter is not a function`**); no `LoadingSkeleton`, `ErrorState`, or `EmptyState` |
| `/integrations` | `/api/integrations/{fuel-cards,tolls,zapier/subscriptions}` | 8 cards, 8 tolls, 0 zaps | `useSWR` ignores error/isLoading; `DataTable` renders silently empty on failures; mutations lack error handling |
| `/help` | Static FAQ | — | Hardcoded `vercel.app` link; stale `fleetpulse_tour_dismissed` key; outdated "Phase 9" / "5-step" tour copy; raw backticks in prose |

---

## 4. Deep-Dive C — "Add New Device" Gap Analysis
- **What already works:**
  - Full `@Roles('SUPER_ADMIN')` backend CRUD already exists in `backend/src/device-compatibility/admin-registry.controller.ts`:
    - `GET/POST/PATCH/DELETE /api/admin/protocols`
    - `GET/POST/PATCH/DELETE /api/admin/device-models`
    - `GET/POST/PATCH/DELETE /api/admin/endpoints`
  - `/api/device-models`, `/api/onboarding/device-choices`, `/pair-device`, `generateConfigCardPdf()`, and `generateWiringDiagramSvg()` **all read directly from PostgreSQL**.
  - `Naturelink NL01` vs `NL02` manual differences are **already accurately seeded** in `features` JSON (`NL01`: `rs232Ports:2, canbus:true, camera:true, audioPort35mm:true, gnssAntenna:"EXTERNAL", backupBatteryMah:500`; `NL02`: `rs232Ports:1, canbus:false, camera:false, audioPort35mm:false, gnssAntenna:"INTERNAL", backupBatteryMah:200, ip67:true`).
- **What is MISSING / Honesty Notes:**
  1. **No Frontend UI:** `/settings/device-integration` does not exist yet (even though `lib/roles.ts` already protects it!). Admins cannot add a new `ProtocolFamily`, `GpsDeviceModel`, or `IngestionEndpoint` without calling APIs or SQL manually.
  2. **4 Models Lack `wiringDiagram` JSON:** `FMC920`, `FMM920`, `FTC961`, and `FTM927` have `wiringDiagram = null` in local `fleetdb` (falling back to generic 4-wire harness).
  3. **Dynamic Port Binding Limitation (CRITICAL HONESTY):** `POST /api/admin/endpoints` persists rows in PostgreSQL, **but `GatewayService.onModuleInit()` only starts 3 hardcoded TCP listeners at boot** (`6027` Teltonika, `6023` GT06, `6015` JT808). Adding an endpoint for an existing native protocol requires a hot-rebind method or server restart — and **brand-new binary protocols still require a decoder adapter or Traccar bridge port**.
  4. **Hardcoded Compatibility Metadata:** `DeviceCompatibilityService.listSupported()` merges hardcoded `COMPAT_META` / `EXTRA_AU_CANDIDATES`, and `getMappings()` returns a hardcoded array; Phase 3 should keep `/device-compatibility` and `/pair-device` 100% DB-driven.

---

## 5. Complete Route & Endpoint Audit Table

### Missing Requested Routes
| Route/Endpoint | Status | Root Cause | Fix Required |
|---|---|---|---|
| `/settings/device-integration` | MISSING | Referenced in lib/roles.ts REGISTRY_AND_ADMIN_PREFIXES, but no App Router page exists for SUPER_ADMIN ProtocolFamily/GpsDeviceModel/IngestionEndpoint CRUD | Phase 3: build 3-panel admin UI wired to /api/admin/{protocols,device-models,endpoints} |
| `/ledger` | MISSING | Prompt mentions Ledger page; standalone /ledger route does not exist (fuel ledger is /fuel/records; billing ledger is /invoices) | Phase 2: confirm whether to alias /ledger -> /invoices or add dedicated view |

### Duplicate Backend Endpoints
| Route/Endpoint | Status | Root Cause | Fix Required |
|---|---|---|---|
| `GET /api/video/events` | DUPLICATE | Declared in both backend/src/enterprise/tier2.module.ts:62 AND backend/src/video-telematics/video-telematics.module.ts:66; both modules registered in app.module.ts (Tier2Module shadows VideoTelematicsModule) | Remove duplicate handlers from Tier2Module so VideoTelematicsModule serves canonical paginated AI endpoints |
| `POST /api/video/upload` | DUPLICATE | Declared in both backend/src/enterprise/tier2.module.ts:80 AND backend/src/video-telematics/video-telematics.module.ts:105; both modules registered in app.module.ts (Tier2Module shadows VideoTelematicsModule) | Remove duplicate handlers from Tier2Module so VideoTelematicsModule serves canonical paginated AI endpoints |
| `POST /api/video/webhook` | DUPLICATE | Declared in both backend/src/enterprise/tier2.module.ts:115 AND backend/src/video-telematics/video-telematics.module.ts:149; both modules registered in app.module.ts (Tier2Module shadows VideoTelematicsModule) | Remove duplicate handlers from Tier2Module so VideoTelematicsModule serves canonical paginated AI endpoints |

### All 99 SaaS Frontend Routes (`fleet-platform/frontend/app`)
| Route/Endpoint | Status | Root Cause | Fix Required |
|---|---|---|---|
| `/addresses` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/customers` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/devices` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/logs` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/resellers` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/subscriptions` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/tickets` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/users` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/admin/vehicles` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/alerts` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/analytics` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/assets` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/audit-logs` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/bms` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/charts` | WORKING | Renders in AppShell; APIs exist; UX gap: no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/cloud-download` | BROKEN | Raw fetch without res.ok check; missing SWR error/loading handling | Phase 2/5: adopt fetchWithAuthRetry + ErrorState/LoadingSkeleton |
| `/coaching` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/commands` | BROKEN | Raw fetch without res.ok check; missing SWR error/loading handling | Phase 2/5: adopt fetchWithAuthRetry + ErrorState/LoadingSkeleton |
| `/compliance` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/crm` | BROKEN | Raw fetch omits res.ok check (401/500/503 returns error JSON -> tickets.filter crashes); missing LoadingSkeleton, ErrorState, EmptyState | Phase 2: switch to fetchWithAuthRetry + res.ok + standard state triad |
| `/custom-reports` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/dashboard` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/developer` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/device-compatibility` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/device-health` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/devices/mapping` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/devices` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/documents` | BROKEN | Raw fetch without res.ok check; missing SWR error/loading handling | Phase 2/5: adopt fetchWithAuthRetry + ErrorState/LoadingSkeleton |
| `/drivers-and-safety` | DUPLICATE | Server redirect alias (alias) | Keep if bookmarked; verify no circular links |
| `/drivers` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/dvir` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/eld-logs` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/elog` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/expenses` | BROKEN | Analytics useSWR omits error/isLoading; approve() lacks try/catch error banner; blank chart frame on error | Phase 2: add error/loading/empty states & approve error feedback |
| `/finance` | DUPLICATE | Server redirect alias (-> /invoices) | Keep if bookmarked; verify no circular links |
| `/fuel-cards` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/fuel/adjustments` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/alerts` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/consumption` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/dashboard` | DUPLICATE | Server redirect alias (-> /fuel) | Keep if bookmarked; verify no circular links |
| `/fuel/economy` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/records` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/refuelling` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state | Phase 5: harden error/loading states & verify images |
| `/fuel/reports` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/sensors` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/fuel/trends` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/gateway` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/geofences` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/help` | BROKEN | Hardcoded vercel.app URL; stale fleetpulse_tour_dismissed key; outdated Phase 9/5-step tour copy; raw backticks in prose | Phase 2/5: use API/window origin, /api/onboarding/tour, accurate copy |
| `/installations` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/integrations` | BROKEN | useSWR ignores error/isLoading; DataTable shows empty table silently on API errors; actions lack try/catch feedback | Phase 2: wire error/isLoading/onRetry + action error banners |
| `/invoices` | BROKEN | Raw fetch lacks silent 401 refresh retry; XSS sink via win.document.write with unescaped invoice strings; expiry tab lacks ErrorState | Phase 2: use server /api/billing/invoices/:id/pdf & fetchWithAuthRetry |
| `/login` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/maintenance` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/obd` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/offline` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/onboarding` | WORKING | Renders in AppShell; APIs exist; UX gap: no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/` | DUPLICATE | Server redirect alias (-> /dashboard) | Keep if bookmarked; verify no circular links |
| `/pair-device` | WORKING | Renders in AppShell; APIs exist; UX gap: uses <img> (verify QR data URL vs remote image) | Phase 5: harden error/loading states & verify images |
| `/parts-inventory` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/parts` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/playback` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/register` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/reports` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/routes` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/security` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton, uses <img> (verify QR data URL vs remote image) | Phase 5: harden error/loading states & verify images |
| `/settings/billing` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/bulk` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/developer` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/general` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/geofences` | BROKEN | Uses AppShell (inconsistent with sibling /settings/* pages); useSWR omits error/loading states; raw fetch without silent refresh | Phase 1/2: unify shell & add LoadingSkeleton/ErrorState/EmptyState |
| `/settings/master` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/profile` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/settings/technical` | DUPLICATE | Uses legacy components/Sidebar.tsx (272px) + horizontal 8-tab bar instead of AppShell IconSidebar drawer; lib/fleet-api.ts lacks silent 401 refresh; fires 14 API calls on every tab | Phase 1: refactor to AppShell single-nav panel matching IconSidebar 11 items |
| `/share/[token]` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/shipments` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/sim-cards` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/sim-management` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/sim` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/simulator` | WORKING | Renders in AppShell; APIs exist; UX gap: no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/sustainability` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/technicians` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state | Phase 5: harden error/loading states & verify images |
| `/temperature` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/terms` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/tracking` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state | Phase 5: harden error/loading states & verify images |
| `/trips` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/troubleshooting` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/tyres` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/vehicle-groups` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/vehicles/[id]` | WORKING | Renders in AppShell; APIs exist; UX gap: uses <img> (verify QR data URL vs remote image) | Phase 5: harden error/loading states & verify images |
| `/vehicles` | WORKING | Renders in AppShell; APIs exist; UX gap: uses <img> (verify QR data URL vs remote image) | Phase 5: harden error/loading states & verify images |
| `/vendors` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/video-telematics` | WORKING | AppShell single-nav; APIs exist; standard error/loading patterns present | Verify live via Playwright in Phase 6 |
| `/video` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/work-orders` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |
| `/yard-management` | WORKING | Renders in AppShell; APIs exist; UX gap: no SWR error state, no loading skeleton | Phase 5: harden error/loading states & verify images |

### All 7 Marketing Routes (`marketing/app`)
| Route/Endpoint | Status | Root Cause | Fix Required |
|---|---|---|---|
| `marketing:/contact` | WORKING | Static Next.js 16 page (57 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/features` | WORKING | Static Next.js 16 page (155 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/hardware` | WORKING | Static Next.js 16 page (30 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/` | WORKING | Static Next.js 16 page (279 lines); next/image: true, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/pricing` | WORKING | Static Next.js 16 page (149 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/privacy` | WORKING | Static Next.js 16 page (36 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |
| `marketing:/terms` | WORKING | Static Next.js 16 page (36 lines); next/image: false, raw <img>: false | Phase 5: run Lighthouse audit (Perf>=90, A11y=100, BP>=95, SEO>=95) |

### Backend API Summary (490 Total Routes)
| Route/Endpoint | Status | Root Cause | Fix Required |
|---|---|---|---|
| `GET /api/health` | WORKING | Public liveness endpoint (ap-southeast-2) | None |
| `/api/auth/* (login/register/refresh/change-password)` | WORKING | JWT + bcrypt + ACCOUNT_SUSPENDED enforcement on login & refresh | None |
| `/api/admin/* (57 SUPER_ADMIN/RESELLER endpoints)` | WORKING | Role-gated via @Roles; tenant provisioning POST /api/admin/tenants live; fail-closed RESELLER scope | None |
| `/api/admin/{protocols,device-models,endpoints} (12 CRUD)` | WORKING | Full SUPER_ADMIN CRUD exists in admin-registry.controller.ts, no frontend UI yet; POST endpoint writes DB only (GatewayService binds 6027/6023/6015 at boot) | Phase 3: build UI & document/implement listener reload strategy honestly |
| `/api/device-compatibility/*, /api/protocols*, /api/device-models` | WORKING | Restricted to SUPER_ADMIN/RESELLER; listSupported() merges hardcoded COMPAT_META & getMappings() is hardcoded | Phase 3: ensure newly created DB models appear cleanly without relying on hardcoded maps |
| `GET /api/onboarding/device-choices` | WORKING | Customer-safe projection (no ports/protocols/engines) | None |
| `GET /api/onboarding/devices/:id/config-card` | WORKING | Dynamic server:port + wiringDiagram + smsTemplates from registry DB | Phase 3: populate wiringDiagram JSON for FMC920/FMM920/FTC961/FTM927 & custom models |
| `/api/billing/* (8 endpoints)` | WORKING | Tenant-scoped; webhook @Public(), dunning/run @Roles(SUPER_ADMIN); 6 invoices in local fleetdb | Phase 2: wire frontend PDF download to /api/billing/invoices/:id/pdf |
| `/api/expenses/* (4 endpoints)` | WORKING | Tenant-scoped; 60 expenses in local fleetdb | Phase 2: frontend error/loading polish |
| `/api/crm/* (7 endpoints)` | WORKING | Tenant-scoped; 94 tickets in local fleetdb | Phase 2: frontend res.ok + state triad |
| `/api/integrations/* (7 endpoints)` | WORKING | Tenant-scoped; 8 fuel cards & 8 tolls in local fleetdb (0 Zapier hooks) | Phase 2: frontend error/loading polish |
| `POST /api/gateway/ingest/osmand` | WORKING | Public token-gated HTTP ingest (GATEWAY_OSMAND_TOKEN) | Phase 4: document in local tunnel guide |
| `GET /api/tracking/share/:token` | WORKING | Public HMAC-signed share viewer endpoint | None |
| `Other AUTH endpoints (425 routes across 30+ modules)` | WORKING | Static route inventory complete (490 total routes parsed; zero dead nav hrefs, zero dead static links; regex false positives verified against controllers) | Spot-checked during Phase 6 live Playwright sweep |

### Public Endpoints (Verified Intentional)
- `GET /api/health` (`backend/src/app.controller.ts:10`)
- `POST /api/auth/register` (`backend/src/auth/auth.controller.ts:25`)
- `POST /api/auth/login` (`backend/src/auth/auth.controller.ts:46`)
- `POST /api/auth/refresh` (`backend/src/auth/auth.controller.ts:55`)
- `POST /api/billing/webhook` (`backend/src/billing/billing.controller.ts:51`)
- `GET /api/gateway/health` (`backend/src/gateway/gateway.module.ts:367`)
- `POST /api/gateway/ingest/osmand` (`backend/src/gateway/gateway.module.ts:408`)
- `GET /api/tracking/share/:token` (`backend/src/vehicles/tracking-workspace.controller.ts:778`)

---

## 6. Recommended Execution Order (Awaiting Approval)
1. **Phase 1 — Settings Single-Nav Refactor:** Refactor `SettingsWorkspace.tsx` onto `AppShell` (removing legacy `Sidebar.tsx` and top 8-tab bar), lazy-fetch per tab, add silent refresh to `lib/fleet-api.ts`.
2. **Phase 2 — Finance, Support & Duplicate Route Fixes:** Fix `/crm`, `/invoices` (remove `document.write` XSS + use server PDF), `/expenses`, `/integrations`, `/help`, `/settings/geofences`, and resolve `Tier2Module` duplicate `/api/video/*` routes; clarify whether `/ledger` should redirect to `/invoices`.
3. **Phase 3 — `/settings/device-integration` Admin UI:** Build the 3-panel `SUPER_ADMIN`/`RESELLER` UI (Protocol Families, Device Models w/ full feature toggles & wiring rows, Ingestion Endpoints) + honest gateway listener status + `docs/add-new-device.md`.
4. **Phase 4 — Local Tunnel Guide (`docs/LOCAL_DEVICE_TESTING.md`):** Exact Windows `cloudflared` + free `ngrok tcp` fallback + Naturelink NL02 NCT server/APN/interval/wiring steps (referencing existing PDF).
5. **Phase 5 — Performance & Polish:** Harden remaining SWR error/loading states, Lighthouse audit, CLS=0 check, verify dynamic imports & `<img>` QR justifications.
6. **Phase 6 — Final QA Sweep:** Live Playwright click/nav check, `axe-core` 0 violations, `vitest`, `oxlint`, `eslint`, `next build`, `gitleaks`, 957 benchmark guard, RBAC re-verify, and update `docs/FLEETPULSE_PILOT_GO_NO_GO.md`.

> **STOPPING HERE FOR APPROVAL** — Please approve Phase 1 (and confirm whether `/ledger` should redirect to `/invoices` and whether to remove the 3 duplicate `Tier2Module` video handlers in Phase 2).
