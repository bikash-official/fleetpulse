# PR #2 Draft — NOT YET PUSHED OR OPENED

- **Title:** `feat: FleetPulse enterprise operations and global back office`
- **Base:** `main` (`7fd5f2b`)
- **Head:** `feat/enterprise-operations-and-backoffice`

## Summary

Adds the complete **FleetPulse Enterprise Operations & Global SaaS Back Office** upgrade with zero destructive migrations, strict RBAC/multi-tenant enforcement, live PostgreSQL/Redis runtime verification, and authenticated Playwright E2E validation:

- **Navigation & Dual Environments:** Role-aware **`Fleet Ops` ↔ `Back Office`** Sidebar switcher; `BACKOFFICE_NAVIGATION_MODULES`; `87` links verified (`0` missing routes).
- **Live Tracking & 8-Tab Drawer:** 4-level hierarchy (`Company → Branch → Vehicle Group → Vehicle`), group select-all, sort, selected-only map filter, WebSocket JWT auth (`?token=`), comprehensive 8-tab right-side `VehicleDetailsDrawer` (masked IMEI/SIM, audited command dialog requiring reason, honest `N/A` and ACK messaging).
- **Gap-Safe Trip Playback (`/playback`):** Real `GET /api/trips/playback` dropping invalid `(0,0)` / out-of-range coordinates, splitting GPS gaps cleanly, Haversine distance, stops/idles/overspeed, 7 date presets, `1x/2x/4x/6x`, timeline slider, and direct links from `/trips`.
- **Device Type Mapping (`/devices/mapping`):** `GET /api/device-compatibility/mappings` (`NATIVE | TRACCAR_BRIDGE | UNINTEGRATED`), explicitly keeping Naturelink `NL01`/`NL02` as `UNINTEGRATED` pending official protocol docs.
- **Read-Only Troubleshooting Centre (`/troubleshooting`):** 5-step diagnostics (`POST /api/troubleshooting/diagnose`, `SimCard.dataLimitMb` verified live) + CSV analyzer (`POST /api/troubleshooting/csv-analyze`, 512 KB cap, validation, duplicate detection).
- **Geofencing & Tyre Management:** `PATCH /api/settings/geofences/:id`, `GET /api/settings/geofences/events`, `/geofences`; persistent `TyreManagementModule` + `/tyres` reusing existing `assets` (`type='TYRE'`) and `asset_movements` tables.
- **Global SaaS Back Office (`/admin/*`):** Unconditionally fail-closed `@Roles('SUPER_ADMIN','ADMIN','OWNER')` endpoints + clickable KPI dashboard + `/admin/vehicles`, `/admin/devices`, `/admin/subscriptions`, `/admin/tickets`, `/admin/customers`, `/admin/users` (fixed `User.deletedAt`, zero `passwordHash` leakage), `/admin/resellers`, `/admin/logs` (all 6 streams verified live).
- **Security Fixes (Phase 12):** Fixed optimistic `isImmobilized` mutation + missing `@Roles` + hardcoded `sentBy` on `POST /api/telemetry/commands`; upgraded `settings.service.ts` `createUser` from `sha256` to `bcrypt` cost 12; passed JWT on WS client; tightened `assertAdmin()`; enforced 512 KB CSV cap; removed fabricated device-health firmware/signal/battery fallbacks.

## Verification

- `prisma validate`: **PASS** (`104` models, `13` immutable migrations, up to date)
- Backend: `oxlint` `0/0` (`146` files), `nest build` `0`, `vitest` **`21/21` (`64/64`)**
- Frontend: `eslint` `0`, `next build` **`98/98` static routes**
- Live Runtime (`STRICT_AUTH=true`, `fleetdb` `957` vehicles intact): **`55/55` PASS** (RBAC, multi-tenant header-spoof blocking, playback, diagnostics, CSV, tyre CRUD, geofences, WS JWT, native TCP `:6027`/`:6023`)
- Playwright MCP E2E (`SUPER_ADMIN` JWT): **`18/18` routes**, `8/8` drawer tabs, `0` pageErrors, `0` consoleErrors, `0` httpErrors, `0` overflow on desktop (`1440×900`) and mobile (`390×844`)
- `npm audit`: Frontend `0` vulns; Backend `0` critical / `2` unreachable high (`exceljs`/`unzipper`, review due `2027-03-31`) / `1` mod / `2` low

## Important Disclaimers

- **No destructive migrations** — `schema.prisma` and all `13` immutable applied migrations are unchanged.
- **No production deployment or AWS provisioning** executed.
- **Physical GPS hardware** (`FTM927-Q5AB0`, `FMC130-ME3/MCIB0`, `JM-LL01`, Naturelink `NL01`/`NL02`) and **AU cellular/IPv6 field tests** remain **`UNVERIFIED`**.
- **External providers** (Stripe AU, SES/Twilio, Carrier APIs, Xero/MYOB) remain **`MOCKED` / sandbox-only**.
- **Traccar `:8082` `/api/devices`** remains **`BROKEN` (`HTTP 401`)** because Traccar 6.x has `"registration": false` with no default admin initialized.
- **Open low/medium follow-ups:** `F-11` (map heading arrows), `F-12` (popup overlaps drawer), `F-13` (mask raw IMEI in MapLibre popup).
- **Previously pasted Vercel token revocation** remains **`UNCONFIRMED`**.
