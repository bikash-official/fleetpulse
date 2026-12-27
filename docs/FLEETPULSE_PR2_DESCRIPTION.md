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
- **Security & Map Fixes (Phases 12–13):** Fixed optimistic `isImmobilized` mutation + missing `@Roles` + hardcoded `sentBy` on `POST /api/telemetry/commands`; upgraded `settings.service.ts` `createUser` from `sha256` to `bcrypt` cost 12; passed JWT on WS client; tightened `assertAdmin()`; enforced 512 KB CSV cap + formula-injection neutralization; removed fabricated device-health firmware/signal/battery fallbacks; removed hardcoded `'admin':'admin'` Traccar fallback; **closed F-11 (WebGL directional arrows + satellite layer + decoupled `flyTo`), F-12 (hover-only popup suppressed when `z-40` drawer open + `right: 420` padding), and F-13 (consistent IMEI/SIM masking across APIs, nested admin device logs, health, gateway, popups, and drawers)**.
- **Phase 14 Production Readiness & Hardening:** Added truthful Traccar health state machine (`CONNECTED | AUTHENTICATION_REQUIRED | CONFIGURATION_ERROR | CONNECTION_FAILED | DEGRADED | DISABLED`) + `/gateway` badge; 23-field provenance-aware normalized telemetry contract + Naturelink `UNINTEGRATED` stub; multi-region timezone/units/tax helper (`AU`/`NP`/`IN`/`US`/`GB`/`EU`); central `@Roles`-protected `GET /api/admin/system-health` + live `/admin` panel (`OVERALL: DEGRADED`, PG/Redis/Traccar/TCP/WS/Outbox probes); hardened billing webhook (fail-closed `STRIPE_WEBHOOK_SECRET` + `stripe-signature`, no default `tenantId`, dunning `@Roles`, `FRONTEND_ORIGIN` URLs); enforced WS `4401` under `STRICT_AUTH=true`; blocked Zapier SSRF; masked imported fuel cards; required `ACCOUNTING_ENC_KEY` in prod.

## Verification

- `prisma validate` & `migrate status`: **PASS** (`104` models, `13` immutable migrations, up to date)
- Backend: `oxlint` `0/0` (`149` files), `nest build` `0`, `vitest` **`22/22` (`70/70`)**
- Frontend: `eslint` `0`, `next build` **`98/98` static routes**
- Live Runtime (`STRICT_AUTH=true`, `fleetdb` `957` vehicles intact): Phase 13 **`59/59`**, Phase 14 **`22/22` PASS** (Traccar state machine, system-health probes, webhook `503`, dunning `403`, SSRF `400`, WS `4401` + JWT `auth=true`, IMEI masking)
- Isolated DB Backup/Restore Drill: `pg_dump` `651,762` B (`1.16s`), `pg_restore` (`30.78s`) to disposable DB, `9/9` exact counts, cleaned up
- Isolated Telemetry Benchmark: `100`–`5,000` Codec 8 frames (`16,248 pkt/s`, `p95=0.1164 ms`, `+3.36 MB` heap, zero `fleetdb` writes)
- Playwright MCP E2E (`http://localhost:3000`, `SUPER_ADMIN` JWT): **`/admin` System Health, `/gateway` Traccar badge, `F-11`/`F-12`/`F-13`**, `0` pageErrors, `0` consoleErrors, `0` httpErrors, `0` overflow on desktop (`1440×900`), tablet (`768×1024`), and mobile (`390×844`)
- `npm audit`: Frontend `0` vulns; Backend `0` critical / `2` unreachable high (`exceljs`/`unzipper`, review due `2027-03-31`) / `1` mod / `2` low (`total: 5`)

## Important Disclaimers

- **No destructive migrations** — `schema.prisma` and all `13` immutable applied migrations are unchanged.
- **No production deployment or AWS provisioning** executed.
- **Physical GPS hardware** (`FTM927-Q5AB0`, `FMC130-ME3/MCIB0`, `JM-LL01`, Naturelink `NL01`/`NL02`) and **AU cellular/IPv6 field tests** remain **`UNVERIFIED`**.
- **External providers** (Stripe AU, SES/Twilio, Carrier APIs, Xero/MYOB/QuickBooks) remain **`MOCKED` / sandbox-only**.
- **Traccar `:8082` `/api/devices`** remains **`BLOCKED` (`AUTHENTICATION_REQUIRED`, `authReady: false`)** because Traccar `6.18.1` H2 DB has `newServer: true` and `registration: false` with no first admin initialized.
- **Previously pasted Vercel token revocation** remains **`UNCONFIRMED`**.
