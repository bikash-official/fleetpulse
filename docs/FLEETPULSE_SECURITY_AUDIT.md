# FleetPulse — Phase 12 Security Audit

- **Date:** 2026-12-27
- **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. Security Controls Verified Live (`STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`)

- **Default-Deny JWT Authentication:** Anonymous requests to `/api/dashboard/metrics`, `/api/admin/overview`, and `POST /api/telemetry/commands` return **`HTTP 401`**. Malformed JWTs return **`HTTP 401`**. OsmAnd ingest missing token returns **`HTTP 401`**.
- **Role-Based Access Control (RBAC):**
  - All 8 `/api/admin/*` endpoints returned **`HTTP 200`** for `SUPER_ADMIN` and **`HTTP 403`** for `DRIVER`, `CUSTOMER`, and `COMPANY_ADMIN`.
  - `POST /api/telemetry/commands` returned **`HTTP 403`** for `DRIVER`.
  - `AdminController.assertAdmin()` now fails closed unconditionally whenever a non-admin `user` is attached (fixed `F-05`).
- **Multi-Tenant Isolation:** A valid `ADMIN` JWT for `tenant_probe_isolation_b` supplying spoofed header `x-tenant-id: tenant_fleetpulse_sydney` received:
  - `0` vehicles on `/api/dashboard/metrics`
  - `404` on `/api/vehicles/:id`, `PATCH /api/vehicles/:id`, `/api/trips/playback`, `POST /api/telemetry/commands`, and `DELETE /api/tyres/:id`.
- **WebSocket Auth:** `PositionsWsService` verifies HS256 JWT; `tracking/page.tsx` now passes `?token=` (fixed `F-04`). Live authenticated connect returned `auth=true`, `tenant=tenant_fleetpulse_sydney`.
- **Password & Secret Hygiene:**
  - `settings.service.ts` `createUser()` upgraded from unsalted `sha256` to **`bcrypt` cost 12** (fixed `F-03`).
  - `/api/admin/users` verified live with **`passwordHash` absent**.
  - `/api/admin/devices` masks IMEIs (`••••0012`).
  - `VehicleDetailsDrawer` masks IMEI and SIM.
  - `POST /api/troubleshooting/csv-analyze` enforces **512 KB** raw payload guard (`HTTP 413` verified live; fixed `F-06`).
- **Command Safety:** `POST /api/telemetry/commands` no longer optimistically flips `vehicle.isImmobilized` before verified hardware ACK, requires `@Roles(...)`, logs authenticated caller's email, and requires an audit reason in UI `ConfirmDialog` (fixed `F-01`, `F-02`).
- **XSS / DOM Safety:** Zero `dangerouslySetInnerHTML` or `innerHTML` occurrences across `fleet-platform/frontend/{app,components}/`.
- **Dependency Audit:** Frontend: **`0` vulnerabilities**. Backend: **`0` critical**, `2` unreachable high (`exceljs@4.4.0` / `unzipper` export-only `writeBuffer()`, exception review due **`2027-03-31`**), `1` moderate, `2` low.

## 2. Open / Tracked Security Items

1. **`F-13` (MEDIUM — Open):** `LiveMap.tsx` marker popup still displays raw IMEI text behind the right-side drawer; mask popup IMEI to match `VehicleDetailsDrawer` in a follow-up PR.
2. **Traccar `:8082` (`F-10` — External):** First admin account not initialized (`registration: false` in Traccar 6.x); keep auth enabled and align credentials via `/api/users` or web UI setup when enabling bridge mode.
3. **Local `backend/.env`:** `ALLOW_HEADER_TENANT` and `STRICT_AUTH` remain unset for local convenience; production deployments **must** set `NODE_ENV=production`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`, `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, and `GATEWAY_OSMAND_TOKEN`.
4. **Previously disclosed Vercel access token:** Revocation in Vercel Dashboard remains **`UNCONFIRMED`**.
