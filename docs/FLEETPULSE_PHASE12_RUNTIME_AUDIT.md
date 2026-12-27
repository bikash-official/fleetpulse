# FleetPulse — Phase 12 Runtime Audit Report (Post-Fix)

- **Date:** 2026-12-27
- **Branch:** `feat/enterprise-operations-and-backoffice`
- **Base (`origin/main`):** `7fd5f2b3f994d142ca90b68ec8a1aea558def95a`
- **Pre-existing Untracked Files Preserved:** `.agents/`, `.claude/`, `.firebaserc`, `firebase.json`, `functions/`, `package.json`, `package-lock.json`, `skills-lock.json`

## Findings Register & Final Disposition

| ID | Module | Severity | Summary | Fix Applied | Verification | Status |
|---|---|---|---|---|---|---|
| **F-01** | `telemetry-engine.service.ts` | HIGH | `sendCommand()` flipped `vehicle.isImmobilized` optimistically even when `engineDispatched === false` and hardcoded `sentBy`. | Removed optimistic mutation; set status `DISPATCHED_PENDING_ACK` vs `QUEUED_LOCAL`; pass authenticated `user?.email`. | `oxlint=0`, `nest build=0`, `vitest=64/64` | **PASS** |
| **F-02** | `telemetry-engine.controller.ts` | HIGH | `POST /api/telemetry/commands` lacked `@Roles(...)`. | Added `@Roles('SUPER_ADMIN','OWNER','ADMIN','MANAGER','DISPATCHER','OPERATOR')` + `@CurrentUser()`. | Live runtime: `DRIVER` → **`403`**, anon → **`401`** | **PASS** |
| **F-03** | `settings.service.ts` | HIGH | `createUser()` used unsalted `sha256` instead of `bcrypt`. | Switched to `bcrypt.hash(..., 12)` via `bcryptjs` matching `auth.service.ts`. | `oxlint=0`, `nest build=0`, `vitest=64/64` | **PASS** |
| **F-04** | `tracking/page.tsx` | MEDIUM | WebSocket client omitted `?token=` JWT query parameter. | Reads `fleetpulse_access_token` and passes `?token=...` when signed in. | Confirmed in Playwright console (`ws://localhost:3011/ws/positions?token=...`) + live WS test (`auth=true`) | **PASS** |
| **F-05** | `admin.module.ts` | MEDIUM | `assertAdmin()` only enforced roles in `NODE_ENV=production`. | Rejects any non-admin `user` unconditionally regardless of `NODE_ENV`. | Unit test + live runtime (`DRIVER`/`CUSTOMER`/`COMPANY_ADMIN` → **`403`** across all 8 endpoints) | **PASS** |
| **F-06** | `troubleshooting.module.ts` | LOW | `analyzeCsv()` had no raw byte cap prior to line splitting. | Added `csvContent.length > 512_000` check. | Unit test + live runtime (520 KB payload → **`413`**) | **PASS** |
| **F-07** | `telemetry-engine.service.ts` + `device-health/page.tsx` | MEDIUM | `getDeviceHealth()` fabricated firmware/signal/battery fallbacks. | Returns `null` when absent; UI renders `N/A`. | Live runtime: `sampleFirmware=null`, `sampleSignal=null` | **PASS** |
| **F-08** | `admin.module.ts` (caught LIVE) | **HIGH** | `GET /api/admin/users` returned **`HTTP 500`** (`Unknown field isActive on User`). | Replaced with `deletedAt` select and mapped `isActive: u.deletedAt === null`. | Live runtime: `200 OK`, `hasPasswordHash=false` | **PASS** |
| **F-09** | `troubleshooting.module.ts` (caught LIVE) | **HIGH** | `POST /api/troubleshooting/diagnose` returned **`HTTP 500`** (`Unknown field dataPlanMb on SimCard`); POST returned `201`. | Fixed select to `dataLimitMb`, kept `dataPlanMb` alias, added `@HttpCode(200)` on `diagnose` & `csv-analyze`. | Live runtime: both return **`200 OK`** (`found=true`, `findings=3`, `valid=1 inv=2 dup=1`) | **PASS** |
| **F-10** | Traccar `:8082` + `backend/.env` | HIGH | `GET /api/server` returns `200` (`"registration":false`); `GET /api/devices` returns **`HTTP 401`**. Duplicate `TRACCAR_*` / `TELEMETRY_ENGINE_*` keys exist. | Root cause confirmed live (Traccar 6.x has no default `admin:admin` until first admin registered on `:8082`). Did NOT disable auth. | Documented truthfully | **BROKEN** *(external container setup)* |
| **F-11** | `LiveMap.tsx` Direction Arrows | LOW | Unclustered markers render status circles without heading arrows. | Tracked for follow-up UI polish. | Visual screenshot QA | **PARTIALLY VERIFIED** |
| **F-12** | `tracking/page.tsx` Popup Overlap | LOW | On `1440×900`, MapLibre marker popup sits slightly behind the right-side `VehicleDetailsDrawer`. | Visual polish tracked for follow-up (close popup when drawer opens). | `p12-tracking-drawer.png` | **PARTIALLY VERIFIED** |
| **F-13** | `LiveMap.tsx` Popup IMEI Masking | MEDIUM | MapLibre marker popup displays raw IMEI text, whereas `VehicleDetailsDrawer` masks IMEI to `••••1234`. | Documented in `FLEETPULSE_SECURITY_AUDIT.md` — mask popup IMEI for non-privileged roles in follow-up. | `p12-tracking-drawer.png` | **OPEN** *(follow-up hardening)* |
