# FleetPulse — Master Architecture, GPS Tracking, SIM Connectivity & Security Audit (2026)

> **Audit Date:** 2026-12-26  
> **Repository:** `https://github.com/bikash-official/fleetpulse.git`  
> **Audited Base Commit (`main`):** `e3d4f42` (NOT pushed to `main` during this hardening pass)  
> **Hardening Branch:** `feat/gps-gateway-audit-hardening` (local only — requires explicit approval before merge/push/deploy)  
> **Auditor Honesty Guarantee:** Every status below is based on inspected source code, executed builds/tests, or explicitly marked `UNVERIFIED` when physical hardware, carrier SIMs, or live vendor credentials were unavailable. **Passing the local GPS simulator does NOT prove physical tracker hardware compatibility.**

---

## 1. Executive Summary

FleetPulse is a multi-tenant fleet management and GPS telematics platform built as a NestJS 12 ESM backend (`backend/`, port `3011`), Next.js 16 / React 19 / Tailwind v4 PWA (`fleet-platform/frontend/`, port `3000`), PostgreSQL 15 + Redis 7 (`docker-compose.yml`), an external Apache 2.0 telemetry bridge (`traccar/traccar:6.18.1` on `:8082` / `:5055` / `:5000–5150`), customer portal (`fleet-platform/customer-portal/`), and Expo React Native mobile apps (`apps/driver`, `apps/manager`).

**Key Audit Totals (Verified from Disk):**
- **Prisma Models:** `101` models across `11` additive migrations (no destructive drops).
- **Frontend App Router Pages:** `79` `page.tsx` routes + new `/gateway` observability page (`80` total `page.tsx` files).
- **Benchmark Dataset:** `957` vehicles (Sydney AU) retained untouched.
- **Core Architectural Reality:** Previously, FleetPulse relied exclusively on the external `traccar` container polled every 5 seconds by `PositionPollerService` (`backend/src/realtime/position-poller.service.ts`), which suffered from `HTTP 401` credential drift, RAM-only deduplication, hardcoded `valid: true`, and no separation of `lastCommunicationAt` vs `lastValidPositionAt`.
- **Hardening Completed on `feat/gps-gateway-audit-hardening`:** Built a native modular TCP/HTTP GPS Gateway (`backend/src/gateway/`) with real binary Teltonika Codec 8/8E (`CRC-16/IBM`) and Concox GT06/JM-LL01 (`CRC-ITU`) adapters, OsmAnd HTTP normalization, `PacketReliabilityGuard`, 10-state `evaluateDeviceStatus` engine, pure geofence/trip evaluators, `PositionPollerService` hardening, HMAC secret fix in `video-telematics.module.ts`, optional constant-time `GATEWAY_OSMAND_TOKEN`, GPS dev simulator, `backend/.env.example`, unit + TCP integration tests, and `/gateway` UI.

---

## 2. Repository & Environment Baseline (Phase 0)

| Item | Inspected Reality |
|---|---|
| Default branch | `main` (`e3d4f42`) |
| Active hardening branch | `feat/gps-gateway-audit-hardening` |
| Uncommitted pre-existing root files | `.agents/`, `.claude/`, `.firebaserc`, `firebase.json`, `functions/`, `package.json`, `package-lock.json`, `skills-lock.json` (unrelated Firebase/tooling files; left untouched) |
| CI Workflows | `deploy/ci-cd.yml` exists; **`.github/workflows/` is MISSING** (CI does not execute automatically on GitHub push) |
| Env Template | **Was missing**; added `backend/.env.example` (template placeholders only) |
| Database / Cache | `postgres:15-alpine` (`:5432`, **no PostGIS**), `redis:7-alpine` (`:6379`) |
| External Telemetry Bridge | `traccar/traccar:6.18.1` (`:8082`, `:5055`, `:5000-5150` TCP+UDP) — isolated Apache 2.0 infrastructure container |
| Frontend Hosting | Vercel (`syd1`, root `fleet-platform/frontend`, `NEXT_PUBLIC_API_URL` pointed at temporary Cloudflare HTTP/2 tunnel; quick-tunnels expire/propagate inconsistently) |
| Backend Hosting | Local Node daemon (`:3011`) exposed via temporary `cloudflared` quick-tunnel — **NOT production hosting** |
| Local `ffmpeg` / native TF.js | **Not installed** on Windows host; video AI uses local heuristic/vendor webhook v1 |

---

## 3. Existing vs Recommended Hybrid Architecture

### A. Existing Architecture (Before Hardening)
```mermaid
flowchart LR
  DEV["Physical GPS Trackers"] -->|TCP/UDP 5000-5150| TR["Traccar 6.18.1 Container"]
  TR -->|REST HTTP 8082 - 401 drift| POLLER["PositionPollerService 5s"]
  POLLER -->|No coord/skew guard, RAM dedupe| PG[("PostgreSQL 15")]
  POLLER --> REDIS[("Redis 7 Pub/Sub")]
  REDIS --> WS["WS /ws/positions"]
  WS --> FE["Next.js 16 PWA (Vercel)"]
  FE --> API["NestJS 12 API :3011 (Tunnel)"]
  API --> PG
```

### B. Recommended Hybrid Architecture (Implemented Foundation)
```mermaid
flowchart LR
  subgraph Devices["Field Connectivity Layer"]
    TEL["Teltonika FMB/FMC (SIM + APN)"]
    CON["Concox GT06/JM-LL01 (SIM + APN)"]
    APP["Smartphone / HTTP Tracker"]
    LEG["200+ Legacy Protocols"]
  end

  subgraph Edge["Network Security Boundary"]
    VPN["Private APN / WireGuard VPN + Firewall Allowlist"]
  end

  subgraph Ingestion["FleetPulse Hybrid Ingestion"]
    GW["Native GatewayModule (:6027/:6023 + /api/gateway/ingest/osmand)"]
    TR2["Traccar 6.18.1 Bridge (Apache 2.0)"]
    GUARD["PacketReliabilityGuard (Bounds, Null-Island, Skew, LRU Dedupe, OOO)"]
    STATUS["10-State DeviceStatusEngine"]
  end

  subgraph Core["Core Platform"]
    PG2[("PostgreSQL 15 (Timescale/PostGIS Roadmap)")]
    R2[("Redis 7 + BullMQ")]
    API2["NestJS 12 Multi-Tenant API"]
    WS2["Authenticated WS /ws/positions"]
    GEO["Geofence & Trip Evaluators"]
  end

  TEL --> VPN --> GW
  CON --> VPN --> GW
  APP --> API2
  LEG --> VPN --> TR2 --> API2
  GW --> GUARD
  API2 --> GUARD
  GUARD --> STATUS
  GUARD --> GEO
  GUARD --> PG2
  GUARD --> R2 --> WS2
```

---

## 4. Feature-by-Feature Audit Matrix

| Module / Capability | Status | Evidence (Actual File Path / Notes) |
|---|---|---|
| Executive Dashboard & Charts (16 endpoints, 957 benchmark) | `WORKING` | `backend/src/dashboard/`, `backend/src/charts/`, `fleet-platform/frontend/app/dashboard/page.tsx` |
| Live Tracking Map (MapLibre v6, clusters, Esri tiles) | `PARTIALLY WORKING` | `app/tracking/page.tsx`, `positions-ws.service.ts` — map/UI work on seeded DB; live upstream `PositionPollerService` had `HTTP 401` against local Traccar container |
| Native Teltonika Codec 8 / 8E TCP Adapter | `WORKING` (Unit/TCP Test) / `UNVERIFIED` (Hardware) | `backend/src/gateway/teltonika-codec8.adapter.ts` + `teltonika-codec8.spec.ts` + `gateway-tcp.integration.spec.ts` |
| Native Concox GT06 / JM-LL01 TCP Adapter | `WORKING` (Unit Test) / `UNVERIFIED` (Hardware) | `backend/src/gateway/concox-gt06.adapter.ts` + `concox-gt06.spec.ts` |
| OsmAnd HTTP Ingestion Endpoint | `WORKING` | `backend/src/gateway/osmand-http.adapter.ts`, `POST /api/gateway/ingest/osmand` (optional `GATEWAY_OSMAND_TOKEN`) |
| Packet Reliability Guard | `WORKING` | `backend/src/gateway/telemetry-reliability.guard.ts` (bounds, null-island, `gpsValid`, UTC, future skew, LRU dedupe, OOO) |
| 10-State Device Status Engine | `WORKING` | `backend/src/gateway/device-status.engine.ts` (`lastCommunicationAt` separated from `lastValidPositionAt`) |
| Geofence Evaluator & Trip Detector (Pure Engines) | `WORKING` | `backend/src/gateway/geofence-evaluator.ts`, `trip-detector.ts` (not yet auto-triggered inside gateway worker pipeline) |
| Gateway Observability UI (`/gateway`) | `WORKING` | `fleet-platform/frontend/app/gateway/page.tsx`, `lib/navigation.ts` |
| Device Onboarding Wizard, SIM Cards & QR PDF | `WORKING` (Software) / `UNVERIFIED` (Live Carrier) | `backend/src/device-onboarding/device-onboarding.module.ts`, `app/onboarding`, `app/devices`, `app/sim-cards` |
| Carrier SIM Provisioning / Live Data Usage API | `MOCKED` | Seeded `SimCard` table (`12` cards, `4` AU carriers); no live Telstra/Optus/1NCE carrier API webhook wired |
| Upstream Traccar Bridge (`:8082` auth sync) | `BROKEN` (Local Config Drift) | `backend/src/telemetry/telemetry-engine.service.ts` — container admin credentials mismatched with `backend/.env` (`HTTP 401`) |
| Auth (JWT HS256 + bcrypt + TOTP 2FA) | `PARTIALLY WORKING` | `backend/src/auth/jwt-auth.middleware.ts`, `security/security.module.ts` — missing global fail-closed auth guard when no `Bearer` header is sent in dev |
| Video Telematics (Dashcams, Events, Coaching, Signed Clips) | `PARTIALLY WORKING` / `MOCKED` (AI) | `backend/src/video-telematics/video-telematics.module.ts` — secret fallback hardened to `getJwtSecret()`; AI inference is `local-heuristic-v1` (no Jetson/TF.js/ffmpeg) |
| Billing & Invoicing (Stripe SDK, GST 10%, PDF) | `PARTIALLY WORKING` (Mock Mode) | `backend/src/billing/` — real `stripe` SDK installed; runs in mock mode without `STRIPE_SECRET_KEY` / webhook secret |
| Xero / MYOB Accounting Sync | `MOCKED` | Adapters behind mock/feature flag; no live OAuth keys configured |
| SMS / Email Notifications (SES/Twilio/Aakash/Sparrow/Msg91) | `MOCKED` | Provider adapters fall back to mock mode when keys absent |
| Road-Network Routing (OSRM) | `WORKING` (Public OSRM Demo) | `backend/src/routing/` — public OSRM returned live route; production needs self-hosted OSRM/Mapbox/Google |
| Fuel Cards (WEX / Fuelman) | `MOCKED` | Reconcile logic/seed works; live bank/card API integrations are stubs |
| Predictive Maintenance | `PARTIALLY WORKING` | `statistical-zscore-v1` statistical heuristic, NOT trained ML model |
| ELD/IFTA, NHVR E-Log, HVNL DVIR | `PARTIALLY WORKING` | Software rules/UI/seed implemented; legal/regulatory certification `UNVERIFIED` |
| Mobile Apps (`apps/driver`, `apps/manager`) | `PARTIALLY WORKING` / `UNVERIFIED` | Expo SDK 52 scaffolded with `eas.json`; latest web modules & offline sync not hardware-tested on iOS/Android |
| `battery-dist` / `voltage-dist` Charts | `BROKEN` (Empty Seed Data) | Pre-existing API returns all zeros until real/seeded telemetry attributes include voltages |
| `GET /api/telemetry/device-health` Pagination | `PARTIALLY WORKING` | Caps at `take: 250` (`summary.total=250` vs `957` vehicles) |
| Physical GPS Hardware & Cellular Reception | `UNVERIFIED` | Requires physical Teltonika/Concox device, activated IoT SIM, APN config, and public IP/VPN |

---

## 5. End-to-End 18-Step Flow Audit

1. **User registration** → `WORKING` (`POST /api/auth/register` hashes password with `bcryptjs`).
2. **Authentication** → `PARTIALLY WORKING` (JWT HS256 issued; `JwtAuthMiddleware` passes anonymous requests to `next()`, relying on `@TenantId()` production check — should add global deny-by-default guard for private routes).
3. **Organization / Tenant creation** → `WORKING` (`Tenant` model + multi-tenant `tenantId` scoping).
4. **User and role management** → `WORKING` (`settings/general`, `security` module).
5. **Vehicle creation** → `WORKING` (`vehicles` module + bulk CSV import).
6. **Device registration** → `WORKING` (`POST /api/onboarding/devices`).
7. **Device-to-vehicle assignment** → `WORKING` (`GpsDevice.vehicleId` unique 1:1 binding).
8. **SIM registration & association** → `WORKING` (DB/UI) / `MOCKED` (no live carrier API activation).
9. **Device connection** → `PARTIALLY WORKING` (Native TCP listeners gated by `GATEWAY_ENABLED=true`; verified via `node:net` integration test; physical hardware `UNVERIFIED`).
10. **GPS packet reception** → `WORKING` (Native Teltonika/Concox/OsmAnd adapters; Traccar local container `401` drift).
11. **Packet processing** → `WORKING` (`PacketReliabilityGuard` validates coords, null-island, UTC, skew, duplicates, OOO).
12. **Database persistence** → `WORKING` (`Position`, `GpsDevice.lastCommunicationAt`, `Vehicle.lastPositionAt` updated independently).
13. **Live map updates** → `PARTIALLY WORKING` (`PositionsWsService` + Redis Pub/Sub implemented; WS auth enforced in prod; native gateway does not yet publish directly to `PositionsWsService` — P1 follow-up).
14. **Position history** → `WORKING` (`Position` table; `getHistoricalRoute` falls back to PostgreSQL).
15. **Alert generation** → `PARTIALLY WORKING` (`AlertsModule` + BullMQ wired in `PositionPollerService`; native gateway does not yet enqueue alert/geofence evaluation — P1 follow-up).
16. **Notification delivery** → `MOCKED` (VAPID Web Push implemented; SES/Twilio/SMS adapters run in mock mode without live keys).
17. **Reporting & exports** → `WORKING` (17 categories, CSV/XLSX/PDF exports verified).
18. **Device removal & reassignment** → `PARTIALLY WORKING` (`vehicleId` nullable unique; unassign/audit workflow needs dedicated UI confirm + history log).

---

## 6. Critical Security Findings & Hardening

| Severity | Finding | Status | Action / Remediation |
|---|---|---|---|
| **HIGH** | Plaintext Vercel access token was pasted in prior chat session | **Action Required (User)** | Rotate/revoke token immediately in Vercel Dashboard. Never stored in repo or logs. |
| **HIGH** | `video-telematics.module.ts` used `process.env.JWT_SECRET ?? 'dev-signing-key'` for clip HMAC signing | **FIXED on branch** | Replaced with shared `getJwtSecret()` (fails closed in production if `< 16` chars). |
| **HIGH** | Legacy TCP/UDP binary GPS protocols (Teltonika/Concox) have NO TLS; IMEI alone is NOT cryptographic auth | **Documented / P0 Infra** | Deploy behind private carrier APN / WireGuard VPN + IP allowlist + IMEI allowlist; never treat raw IMEI as strong auth. |
| **HIGH** | `JwtAuthMiddleware` passes requests without `Bearer` token to `next()` | **Open (P0)** | Production relies on `@TenantId()` rejecting missing JWTs, but routes omitting `@TenantId()` (e.g. `gateway/metrics`, `gateway/health`, `gateway/protocols`) are readable unauthenticated. Add explicit `@Public()` allowlist + global `AuthGuard`. |
| **MEDIUM** | `POST /api/gateway/ingest/osmand` accepts unauthenticated HTTP payloads if `GATEWAY_OSMAND_TOKEN` is unset | **MITIGATED on branch** | Added constant-time `timingSafeEqual` check against `GATEWAY_OSMAND_TOKEN` when configured; still recommend mTLS/VPN in prod. |
| **MEDIUM** | `PositionsWsService` allows unauthenticated tenant query param when `NODE_ENV !== 'production'` | **Open (P1)** | Enforce JWT in staging/QA environments as well. |
| **MEDIUM** | Transitive `npm audit` warnings in `backend/` (e.g., `exceljs@4.4.0` → `unzipper`/`uuid`) | **Open (P1)** | Schedule dependency upgrade/replacement audit. |
| **LOW** | Root `.playwright-mcp/` logs and temporary `cloudflared` quick-tunnel | **Open (P2)** | Keep `.playwright-mcp/` untracked and replace quick-tunnel with permanent AWS/Railway backend URL + HTTPS reverse proxy. |

---

## 7. Database, Scaling & PostGIS Assessment

- **Current DB:** `postgres:15-alpine` (`101` models, `11` additive migrations). Standard B-tree indexes on `Position(tenantId, fixTime)`.
- **No PostGIS / TimescaleDB yet:** Fine for `< 1,000` vehicles (`957` benchmark). At `10,000+` vehicles sending 10s packets (`~86M rows/day`), implement:
  1. **Monthly Range Partitioning** (or TimescaleDB hypertables) on `positions(fix_time)`.
  2. **PostGIS** extension + `GIST` index for server-side polygon geofencing at scale.
  3. **Durable Redis Dedupe / Stream Consumer** (`XADD`/BullMQ) to replace per-process RAM LRU when horizontally scaling multiple gateway replicas.
  4. **Pagination fix** on `GET /api/telemetry/device-health` (remove `take: 250` hard cap).

---

## 8. GPS Protocol Compatibility & Strategy Comparison

| Approach | Pros | Cons | Verdict |
|---|---|---|---|
| **Traccar-Only** | 200+ device protocols out-of-the-box | Java JVM memory footprint, REST polling lag, auth drift (`401`), weak control over raw packet observability | Good bridge, weak core |
| **Native-Only** | Full TypeScript control, direct DB/Redis/WS integration, custom CRC/status metrics | High effort to implement 200+ obscure legacy protocols | Overkill for long tail |
| **Hybrid (Adopted)** | Native adapters for flagship protocols (**Teltonika Codec 8/8E**, **Concox GT06**, **OsmAnd HTTP**) + optional external Apache 2.0 bridge for long-tail devices | Two ingestion paths to maintain/observe | **Recommended** |

### GNSS vs SIM vs Cellular Connectivity Truth
- **GNSS (GPS/GLONASS/Galileo/BeiDou):** Passive satellite receiver inside the tracker computes lat/lon/speed/heading.
- **SIM Card (IMSI / ICCID / eSIM):** Subscriber identity authenticating on a cellular carrier network (Telstra/Optus/Vodafone/1NCE/Ncell/Jio).
- **Cellular Network + APN:** IP packet transport (`2G` sunset in AU/many regions; `3G` shut down in AU 2024; **`4G LTE Cat-1 / Cat-M1 / NB-IoT`** recommended for AU/global deployments). Note: NB-IoT/Cat-M1 devices require UDP/CoAP or power-saving timers tuned to NAT timeouts (`60–180s`).

---

## 9. P0 / P1 / P2 Engineering Roadmap

- **P0 (Before Any Real Device Pilot):**
  1. Fix Traccar container credentials (`backend/.env` ↔ `fleetpulse-telemetry-engine`) or run strictly native gateway.
  2. Replace temporary Cloudflare quick-tunnel with permanent TLS backend host (AWS Sydney ECS/EC2 or Railway) with static IP / DNS for tracker APN configuration.
  3. Add global fail-closed JWT `AuthGuard` with explicit `@Public()` allowlist.
  4. Provision `.github/workflows/ci.yml` running `nest build`, `oxlint`, `vitest`, `eslint`, `next build`.
  5. Wire private APN / WireGuard VPN + IMEI allowlist before exposing TCP `:6027` / `:6023`.
- **P1 (Production Telemetry Completeness):**
  1. Publish valid packets from `GatewayService` directly into `PositionsWsService` (Redis Pub/Sub), `GeofenceEvaluator`, `TripDetector`, and `AlertsService` (BullMQ).
  2. Replace in-memory `PacketReliabilityGuard` LRU with Redis-backed dedupe for multi-replica gateways.
  3. Fix `device-health` `take: 250` pagination cap and `battery-dist`/`voltage-dist` seed data.
  4. Upgrade `exceljs` transitive audit vulnerabilities.
- **P2 (Scale & Enterprise Polish):**
  1. Partition `positions` table by month (or TimescaleDB) + add PostGIS for spatial indexing.
  2. Integrate live carrier SIM APIs (Telstra IoT / 1NCE), live Stripe keys, Xero/MYOB OAuth, real Jetson/vendor AI dashcam pipeline.
  3. Add native offline-sync & hardware QA on iOS/Android Expo apps.

---

## 10. Real Hardware Bench-Testing Checklist (Required Before Marking `WORKING`)

1. Insert activated **4G LTE Cat-1 / Cat-M1** IoT SIM into tracker (verify AU carrier supports band + data plan active; SMS/voice optional).
2. Configure APN (`telstra.iph`, `telstra.extranet`, `yesinternet`, `iot.1nce.net`, etc. per carrier).
3. Configure server static IP/DNS and TCP port (`6027` native Teltonika or `5027` bridge; `6023` native Concox or `5023` bridge).
4. Set tracker reporting interval (`30s` moving / `300s` stationary / `120s` heartbeat) and UTC timezone.
5. Register exact 15-digit IMEI in `/onboarding` or `/devices` under the target tenant.
6. Verify outdoor sky view (wait for cold-start GNSS fix: `satellites >= 4`, valid HDOP).
7. Confirm in `/gateway`: `packetsReceived` increments, `malformedFrames == 0`, `authFailures == 0`, `lastCommunicationAt` updates, `lastValidPositionAt` updates, state == `ONLINE`.
8. Disconnect antenna/move indoors → verify state shifts to `STALE_POSITION` / `GPS_UNAVAILABLE` while cellular heartbeat stays alive.
9. Cut external 12V power → verify `POWER_DISCONNECTED` warning + backup battery voltage drop.
10. Drive a known 2 km loop through a test geofence → verify accurate coordinates, speed, heading, ENTER/EXIT dedupe, and trip distance.

---

## 11. Local Deployment & Rollback Plan

### Local Run (Safe, Non-Production)
```powershell
# 1. Infrastructure
docker compose up -d

# 2. Backend with native gateway enabled on non-conflicting dev ports (:6027, :6023)
Copy-Item backend/.env.example backend/.env # if not already present; edit secrets locally
$env:GATEWAY_ENABLED="true"
cd backend; npm run build; node --env-file=.env dist/main.js

# 3. Synthetic dev simulator (NOT hardware proof)
node backend/scripts/gps-simulator.mjs --mode=teltonika --imei=864210060000001 --host=127.0.0.1 --port=6027 --points=3
node backend/scripts/gps-simulator.mjs --mode=osmand --imei=864210060000001 --api=http://127.0.0.1:3011 --points=3
```

### Rollback Plan
- **Zero DB schema migration was applied on this branch** — `positions`, `vehicles`, and `gps_devices` are untouched.
- To disable native TCP listeners immediately without reverting code: set `GATEWAY_ENABLED=false` and restart backend.
- To revert all branch code cleanly: `git checkout main` (branch `feat/gps-gateway-audit-hardening` is local and unmerged).

---

## 12. Remaining Blockers & Unverified Items
- Physical GPS trackers (Teltonika FMB920/FMC130, Concox GT06/JM-LL01) and live carrier IoT SIM cards are unavailable in this workspace → real hardware remains `UNVERIFIED`.
- Live Stripe keys, Xero/MYOB OAuth credentials, AWS SES/Twilio keys, and Firebase Admin credentials are not configured.
- Permanent HTTPS cloud backend URL (AWS Sydney / Railway) is not yet provisioned (current Vercel env points at an ephemeral Cloudflare quick-tunnel).
- Merging `feat/gps-gateway-audit-hardening` into `main` and deploying to Vercel/prod are intentionally held pending explicit user approval.


---

## Phase 8 Update (2026-12-26)
- Added `dataSource` provenance across `vehicles`, `positions`, `sim_cards`, `sim_data_usage`, `device_heartbeats` (`SEEDED_DEMO` / `SIMULATED_MOCK` vs `LIVE`).
- Added `telemetry_outbox` transactional outbox table and canonical 4-dimension device status (`communicationStatus`, `gpsStatus`, `powerStatus`, `cellularStatus`) with `deviceProfile` (`CONTINUOUS` / `SLEEPING_ASSET` / `BUFFERED`) and Redis mutex (`SET NX EX`).
- Encrypted `apnPassword` at rest with AES-256-GCM (`backend/src/common/secret-box.ts`), masked PDF/QR secrets, neutralized CSV formula injection (`CWE-1236`), enforced truthful `MOCK` carrier responses (`providerExecuted: false`, `usedMb: null`).
- Verified exact Australian variant rules (`FMC130-ME1` lacks Band 28; `FMC130-ME3`/`MCIB0` have B28 but lack native 464XLAT; `FMB920` is 2G-only; Telstra July 2026 IPv6 SS mandate).
- Full report: [AUSTRALIA_PRODUCTION_READINESS_2026.md](./AUSTRALIA_PRODUCTION_READINESS_2026.md).
