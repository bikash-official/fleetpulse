# FleetPulse — Pilot GO / NO-GO Decision Matrix (Phase 12)

> **Date:** 2026-12-27 | **Branch:** `feat/gps-gateway-audit-hardening` | **Baseline:** `a4306ac`

## Comprehensive Verification Matrix
| Layer | Capability | Status | Evidence / Notes |
|---|---|---|---|
| **Software** | Backend build / type-aware lint / `vitest` (`20/20`, `57/57`) | **`WORKING`** | Green in Phase 11 (`a4306ac`); no app code modified in Phase 12 |
| **Software** | Native-only pilot mode (`DISABLE_POLLER=true`, `GATEWAY_ENABLED=true`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`) | **`WORKING`** | Verified in `gateway.module.ts`, `position-poller.service.ts`, `jwt-auth.guard.ts` |
| **Software** | Outbox + BullMQ retained `jobId` replay + `AuditLog` + `@Throttle` | **`WORKING`** | `phase10-validation.spec.ts` + `phase11-replay-and-security.spec.ts` |
| **Database** | Existing `fleetdb` (`957` vehicles, `13/13` migs, provenance tagged) | **`WORKING`** | Untouched |
| **Database** | Clean-install bootstrap (`00_baseline.sql` + `bootstrap-fresh-db.mjs`) | **`WORKING`** | Tested on `fleetdb_p9_fresh` (`104` tables, 0 drift) & `fleetdb_p9_clone` (`exit 2` guard) |
| **Database** | Backup & restore drill (`pg_dump` → disposable DB) | **`WORKING`** | `2,038,386 B`, `104` tables, `13` migs, `1094` positions restored |
| **Database** | PostGIS 3.4.3 spatial queries & GiST index | **`WORKING`** *(disposable)* / **`MISSING`** *(local compose)* | Verified in `postgis/postgis:15-3.4-alpine`; enable on AWS RDS via admin role |
| **Security** | Default-deny JWT + mandatory `GATEWAY_OSMAND_TOKEN` + AES-256-GCM APN | **`WORKING`** | Unit/failure-injection verified |
| **Security** | Disclosed Vercel token revocation | **`MISSING`** | **User must revoke in Vercel Dashboard** |
| **Security** | `exceljs@4.4.0` → `unzipper` high exception | **`PARTIALLY_WORKING`** | Export-only (`writeBuffer()`), unreachable; **reassess before `2027-03-31`** |
| **Infra** | Terraform `1.9.8` + `hashicorp/aws ~> 6.0` (disabled & enabled dual-stack NLB) | **`WORKING`** *(IaC)* | See `TERRAFORM_PROVIDER_AND_DUALSTACK_CERTIFICATION.md` |
| **Infra** | Live AWS Sydney staging, DNS `A`/`AAAA`, TLS, VPN | **`UNVERIFIED`** | Not provisioned (explicit approval required) |
| **Optional** | Traccar `6.18.1` REST (`/api/devices`) | **`BROKEN`** | `HTTP 401` locally; bypassed cleanly by `DISABLE_POLLER=true` |
| **External** | Carrier APIs / Stripe / SMS / SES / Xero / MYOB | **`MOCKED`** | Explicit `MOCK` mode (`providerExecuted: false`) |
| **Hardware** | `FTM927-Q5AB0` distributor procurement | **`UNVERIFIED`** | `SUPPLY_UNCONFIRMED`; RFQ checklist ready |
| **Cellular** | AU IoT SIM + written APN (`telstra.iot` vs `telstra.m2m`) | **`UNVERIFIED`** | Checklist + data-usage table ready |
| **Field** | Physical Test A (21 acceptance cases) | **`UNVERIFIED`** | Template ready; zero results fabricated |

## Final Pilot Verdict
- **Commercial AU Launch / Paid Customer Pilot:** **`NO-GO`**
- **Hardware Procurement RFQ & AWS Staging Approval Request:** **`GO`** (pending written approval to order 1–2 `FTM927-Q5AB0` units, activate 1 AU IoT SIM, revoke Vercel token, and run `terraform apply` on AWS Sydney `ap-southeast-2`).

---

## Vehicle Workspace Upgrade Verification (2026-12-27)

Added on branch `feat/enterprise-operations-and-backoffice` (additive migration `20270101_vehicle_workspace`, zero `DROP` statements, `14/14` migrations applied, `957` benchmark exact `144/22/611/173/7`):

| Check | Status | Evidence |
|---|---|---|
| Disposable DB migration drill (`fleetdb_vw_mig_test`) | **`WORKING`** | `prisma migrate deploy` exit `0`, dropped cleanly |
| Idempotent workspace seed (`seed-vehicle-workspace.mjs`) | **`WORKING`** | `60` sensors, `4` groups, `2×3` shifts, `144` bindings, `10` docs, `957` vehicles untouched |
| Backend lint / build / `vitest` | **`WORKING`** | `oxlint --type-aware`: `0/0` (`153` files); `nest build`: `0` errors; `vitest`: `23/23` files, `77/77` tests |
| Live Vehicle Workspace API suite (`:3011`) | **`WORKING`** | `24/24` passed (18-col grid, `PATCH` save/revert, `audit_logs`, QR, PDF card, `400`/`409` pairing, cross-tenant `404`/`0`) |
| Frontend lint / build (`next build`) | **`WORKING`** | `eslint`: `0` errors; `101/101` routes compiled |
| Playwright E2E, `CUSTOMER_SIMPLE`, `GeofenceModal`, branding | **`WORKING`** | `0` `pageErrors`, `0` `consoleErrors`, `0` `httpErrors` (fixed `fleet-api.ts` missing `Authorization` header), `0` overflow across desktop/tablet/mobile, `0` 3rd-party brands |
| Accessibility (`axe-core` `wcag2a`/`wcag2aa`) | **`WORKING`** | `0` violations across `/vehicles`, `/vehicles/[id]`, `/pair-device`, `/vehicle-groups` |
| Physical GPS hardware pairing & AU cellular | **`UNVERIFIED`** | No physical device / AU IoT SIM tested |

---

## Unified Tracking Workspace (3-Pane Widget-Rail) Verification (2026-12-27)

Extended on branch `feat/enterprise-operations-and-backoffice` (**0 new migrations**, `users.preferences` JSON reused, `14/14` migrations applied, `957` benchmark exact):

| Check | Status | Evidence |
|---|---|---|
| Backend `/api/tracking/*` (`status-bar`, `tree`, `rail`, `playback`, `trail`, `share-link`, `share/:token`, `preferences`) | **`WORKING`** | `oxlint`: `0/0` (`156` files); `nest build`: `0` errors; `vitest`: `25/25` files, `83/83` tests; live API: `14/14` passed (`957 / 144 / 22 / 611 / 173 / 7 / 81.19%`) |
| 3-Pane Shell + Top-Center Playback + 19-Widget Rail + Follow Camera | **`WORKING`** | `17` visible widgets in `FULL` mode (+ conditional `TPMS`/`BLE` when bound), top-center blue dropdown (`8` presets) sliding timeline under map, legend moved clear of playback pill |
| Share Modal (signed link + QR + origin fix) | **`WORKING`** | Fixed comma-separated `FRONTEND_ORIGIN` bug; HMAC-SHA256 expiring link + QR + `@Public()` resolver + `403` `VIEWER` + `401` tamper rejection |
| Tooltip Widget (26 fields, max-12 guard) & Choose Columns (8 toggles) | **`WORKING`** | UI modal + `Settings → Profile` links + `400` max-12 API guard + `users.preferences` persistence |
| `CUSTOMER_SIMPLE` mode collapse | **`WORKING`** | Sidebar collapses to `5` items AND right rail collapses to exact `5` widgets (`Summary`, `Location`, `Alerts`, `Fuel`, `Today Activity`) |
| Playwright E2E, responsiveness & `axe-core` | **`WORKING`** | `16/16` checks passed, `0` `pageErrors`, `0` `consoleErrors`, `0` `httpErrors`, `0` overflow (`1440`/`768`/`390`), `0` `axe-core` `wcag2a`/`wcag2aa` violations, `0` 3rd-party brands |
| Physical GPS hardware / AU cellular / external SMS OTP | **`UNVERIFIED / MOCKED`** | `EXTERNAL_SMS_REQUIRED` in production; no live device/SIM tested |

---

## Multi-Device Integration GO/NO-GO (Phase 5 — 2026-12-27)

Added on branch `feat/enterprise-operations-and-backoffice` (additive migration `20270102_protocol_registry`, zero `DROP` statements, `15/15` migrations applied, `957` benchmark exact `144/22/611/173/7`):

| Layer | Capability | Status | Evidence / Notes |
|---|---|---|---|
| **Database** | Protocol Registry schema (`ProtocolFamily`, `IngestionEndpoint`, extended `GpsDeviceModel`) | **`GO`** | `15` migrations, `15` families, `26` endpoints, `14` honest models (0 fabricated 311 rows); idempotent double-seed passed |
| **Database** | Exact `957` benchmark (`144/22/611/173/7`) | **`GO`** | Verified live via `GET /api/tracking/status-bar` (`81.19%`, `22` immob, `4` faulty, `176` alerts, `9/9/9`) |
| **Bridge** | Traccar `6.18.1` H2 persistent volume + `protocols.enable` (`5027`/`5023` excluded) | **`GO`** | `POST /api/session` `200`, `GET /api/devices` `200`, `GET /api/telemetry/health` `CONNECTED` (`newServer: false`); 13 TCP6 + 7 UDP6 verified |
| **Ingestion** | P0 `PositionPollerService` routed through `GatewayService.persistNormalizedPacket()` | **`GO`** | `source: 'TRACCAR_BRIDGE'`, atomic `telemetry_outbox.dedupeKey` (`deviceId:ts:lat:lon`), `P2002` safe, ESM circular-metadata TDZ fixed |
| **Protocols** | Native `teltonika` (`6027`), `gt06` (`6023`), `jt808` (`6015`), `osmand` (`3011`) | **`GO`** *(software)* | All 3 TCP listeners verified `listening: true`; `jt808.spec.ts` `7/7` incl. TCP loopback |
| **Ports** | CalAmp `5082` (UDP-only) vs H02 `5013` (TCP+UDP), `gt06`/`gl200` canonical names | **`GO`** | Verified vs `traccar.org` & live `/proc/net/{tcp6,udp6}`; `concox`/`queclink`/`huabao` aliases resolve `200` |
| **APIs & UI** | `/api/protocols`, `/api/device-models`, `/pair-device`, `/device-compatibility`, NL01/NL02 PDF & SVG | **`GO`** | Live smoke `200`, NL01 `18`-row / NL02 `12`-row distinct wiring SVGs, Playwright E2E `100%`, `axe-core` `0` violations on both pages |
| **Security** | `gitleaks` scan (`origin/main..HEAD` + source dirs) | **`GO`** *(1 pre-existing doc FP)* | `0` leaks in `backend/src`, `backend/prisma`, `deploy`, `frontend/app`, `frontend/components`, and `16` commits; pre-existing placeholder at `docs/developer-portal.md:29` (`fp_live_...`) |
| **Security** | Local Traccar admin password strength | **`NO-GO (prod)`** | Weak local dev default in `backend/.env` — rotate before any non-local exposure |
| **Hardware** | Naturelink `NL01`/`NL02` physical & protocol confirmation | **`NO-GO (field)`** | `UNVERIFIED_ON_BENCH` + `PENDING_PROTOCOL_CONFIRMATION`; JT/T 808 assumed pending official PDF / raw hex capture |
| **Hardware** | Physical bench test (`FTM927-Q5AB0`, `FMC130-ME3/MCIB0`, `JM-LL01`, `NL01`/`NL02`) & AU Band 28 / RCM / IPv6 SS | **`NO-GO (field)`** | Zero physical hardware tests fabricated |
| **Production** | Production `traccar.xml` (`jt808` exclusion decision + PostgreSQL + Secrets Manager) | **`PENDING`** | Dev keeps Traccar `5015` & native `6015` separate until physical JT808 bench verification |

### Multi-Device Verdict
- **Software / Pre-Pilot Platform Readiness:** **`GO`**
- **Commercial Field Rollout / Naturelink Deployment:** **`NO-GO`** (blocked pending weak dev credential rotation, official Naturelink Protocol PDF / hex capture, physical bench tests, and AU cellular/RCM confirmation).

---

## Final Hardening Status Matrix (PR #5 — 2026-12-29)

Branch: `feat/final-hardening-pr5` (branched from merged PR #4 `4bf9be6`; PR #5 open, **not merged**). Full evidence in `docs/FINAL_HARDENING_REPORT.md`.

| Domain | Status | Evidence / Honest Caveat |
| --- | :---: | --- |
| **Software** | **`GO`** | All 6 hardening phases complete; `104/104` SaaS + `12/12` marketing routes; `32/32` `vitest` files (`115/115` tests); `oxlint` `0/0`; `nest build` `0`; `eslint` `0`; `gitleaks` `0` leaks (`4bf9be6..HEAD`); `15` migrations (`0` new); `957` benchmark exact (`144/22/611/173/7`). |
| **Role matrix** | **`GO`** | 5-rung ladder (`SUPER_ADMIN` / `RESELLER` / `OWNER` / `MANAGER` / `DRIVER`), default-deny guards, port-injection blocked. Verified live: `OWNER` and `DRIVER` return `HTTP 403` on all 6 admin/registry endpoints (`12/12`). |
| **Customer experience** | **`GO`** | 4-step setup tour (`OnboardingWizard.tsx`), friendly 5-step `/pair-device` wizard, `/ledger` → `/invoices` redirect, safe declarative print + real `pdfmake` PDF, `/help` domain/tour fixes, `useApiResource` + `ResourceStatusBanner` across 34+ routes, empty-state CTAs. |
| **Enterprise trust UI** | **`GO`** | Contextual colored icons, Topbar live system status pill, `PrivacyLockBadge` chips, explicit decoder-boundary honesty badge, `document.write` count = `0` across code. |
| **Marketing site** | **`GO`** | 4 audited routes (`/` `99/100/100/100`, `/features` `100/100/100/100`, `/pricing` `99/100/100/100`, `/hardware` `98/100/100/100` — Perf `98` measured honestly, `1` point below `99`); `7/7` marketing routes passed `axe-core` with `0` violations and `0` errors. |
| **Device integration** | **`GO`** | `15` protocols, `26` endpoints, `14` models, `/settings/device-integration` admin CRUD (`RESELLER` read-only), decoder-boundary amber badge, Teltonika 5-pin official wiring JSON, NL01 `26`-pin (`14+12`) grouped SVG, NL02 `13`-wire (`2× GND`) SVG, `docs/add-new-device.md`. |
| **Tunnel testing** | **`GO`** | `docs/LOCAL_DEVICE_TESTING.md`: `ngrok tcp 6015` (free TCP, ephemeral caveat) & `cloudflared` (`2026.12.2` verified locally, paid TCP caveat), exact NL02 NCT §5.6.2.1/2/3, §3.3, §3.4, §6.1, masked `[jt808] IMEI handshake identified: ••••1234` log line, `fleetdb` SQL query, honest data path. |
| **Accessibility (`axe-core`)** | **`PARTIAL`** | **`/tracking` Lighthouse A11y = `100`** (`CLS 0`), `7/7` marketing + `/share/[token]` + `72/100` SaaS routes = **`0` violations**; **`28` pre-existing SaaS routes** retain `color-contrast` / `select-name` / `label` / `button-name` / `scrollable-region-focusable` findings tracked in `docs/FINAL_HARDENING_REPORT.md` for a follow-up PR. |
| **Physical hardware** | **`UNVERIFIED`** | Waiting on physical Naturelink `NL02` / `FTM927-Q5AB0` + AU Band 28 IoT SIM order and raw hex capture. |
| **Cloud hosting** | **`READY`** | AWS Sydney Terraform validated (dual-stack NLB); awaiting explicit approval for `terraform apply` and live deployment. |
| **Vercel token** | **`REVOKED`** | Confirmed revoked by user (not independently probed via Vercel API). |
