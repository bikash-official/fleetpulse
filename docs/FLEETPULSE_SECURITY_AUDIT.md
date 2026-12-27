# FleetPulse — Phase 12 Security Audit

- **Date:** 2026-12-27
- **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. Security Controls Verified Live (`STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`)

- **Default-Deny JWT Authentication:** Anonymous requests to `/api/dashboard/metrics`, `/api/admin/overview`, and `POST /api/telemetry/commands` return **`HTTP 401`**. Malformed JWTs return **`HTTP 401`**. OsmAnd ingest missing token returns **`HTTP 401`**.
- **Role-Based Access Control (RBAC):**
  - All 8 `/api/admin/*` endpoints returned **`HTTP 200`** for `SUPER_ADMIN` and **`HTTP 403`** for `DRIVER`, `CUSTOMER`, and `COMPANY_ADMIN`.
  - `POST /api/telemetry/commands` returned **`HTTP 403`** for `DRIVER`.
  - `AdminController.assertAdmin()` fails closed unconditionally whenever a non-admin `user` is attached (fixed `F-05`).
- **Multi-Tenant Isolation:** A valid `ADMIN` JWT for `tenant_probe_isolation_b` supplying spoofed header `x-tenant-id: tenant_fleetpulse_sydney` received:
  - `0` vehicles on `/api/dashboard/metrics`
  - `404` on `/api/vehicles/:id`, `PATCH /api/vehicles/:id`, `/api/trips/playback`, `POST /api/telemetry/commands`, and `DELETE /api/tyres/:id`.
- **WebSocket Auth:** `PositionsWsService` verifies HS256 JWT; `tracking/page.tsx` passes `?token=` (fixed `F-04`). Live authenticated connect returned `auth=true`, `tenant=tenant_fleetpulse_sydney`.
- **Password & Secret Hygiene:**
  - `settings.service.ts` `createUser()` uses **`bcrypt` cost 12** (fixed `F-03`).
  - `telemetry-engine.service.ts` no longer falls back to hardcoded `'admin':'admin'` credentials when env vars are unset (Phase 13 `F-10` hardening).
  - `/api/admin/users` verified live with **`passwordHash` absent**.
  - **Consistent IMEI/SIM Masking (`F-13` — VERIFIED CLOSED):** Live runtime verified **`rawLeaks=0`** on `/api/dashboard/vehicles` (`957` rows), **`nestedLeak=false`** on `/api/admin/logs?type=device` (`33` rows), **`rawLeak=false`** on `/api/telemetry/device-health` (`250` rows, `imei` + `simIccid`), **`rawLeak=false`** on `/api/gateway/device-statuses` (`200` rows), masked `••••XXXX` on `LiveMap.tsx` popup, `VehicleDetailsDrawer`, `/troubleshooting`, `/device-health`, and `/admin/logs`, and zero raw 15-digit IMEIs in Playwright DOM checks. Server-side `?search=` continues matching IMEIs cleanly.
  - `POST /api/troubleshooting/csv-analyze` enforces **512 KB** raw payload guard (`HTTP 413` verified live; fixed `F-06`); CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`).
  - `AdminController.createReseller()` validates `commissionPct` in `[0, 100]`, non-empty `name`, and `contactEmail` format.
- **Command Safety:** `POST /api/telemetry/commands` never optimistically flips `vehicle.isImmobilized` before verified hardware ACK, requires `@Roles(...)`, logs authenticated caller's email, and requires an audit reason in UI `ConfirmDialog` (fixed `F-01`, `F-02`).
- **XSS / DOM Safety:** Zero `dangerouslySetInnerHTML` or `innerHTML` occurrences across `fleet-platform/frontend/{app,components}/`.
- **Dependency Audit:** Frontend: **`0` vulnerabilities**. Backend: **`0` critical**, `2` unreachable high (`exceljs@4.4.0` / `unzipper` export-only `writeBuffer()`, exception review due **`2027-03-31`**), `1` moderate, `2` low (`total: 5`).

## 2. Open / Tracked Security Items

1. **Traccar `:8082` (`F-10` — External Setup):** Container runs Traccar `6.18.1` with embedded H2 (`newServer: true`, `registration: false`); `/api/devices` returns `401` (`authReady: false`) until first admin is created via `http://localhost:8082`. Duplicate legacy `TRACCAR_*` keys remain in local `backend/.env` (zero code refs; safe to remove locally).
2. **Local `backend/.env`:** `ALLOW_HEADER_TENANT` and `STRICT_AUTH` remain unset for local convenience; production deployments **must** set `NODE_ENV=production`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`, `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, and `GATEWAY_OSMAND_TOKEN`.
3. **Previously disclosed Vercel access token:** Revocation in Vercel Dashboard remains **`UNCONFIRMED`**.
