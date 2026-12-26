# FleetPulse — Australia Production Readiness & Hardware Certification Report (2026)

> **Date:** 2026-12-26  
> **Branch:** `feat/gps-gateway-audit-hardening` (local only — NOT merged to `main`, NOT deployed to production)  
> **Honesty Guarantee:** Zero physical GPS hardware tests, zero live AU SIM tests, and zero live carrier M2M API executions were performed in this environment. No synthetic data or simulator output is represented as genuine customer telemetry or hardware certification.

---

## 1. Hardware Compatibility Matrix (Exact Australian Model Variants)

| Model / Variant | Modem Module | Cellular Tech | Frequency Bands | LTE B28 (700 MHz) | AU Network Viability | TLS / IPv6 / 464XLAT | Verification Stages Completed | Unverified Stages |
|---|---|---|---|---|---|---|---|---|
| **Teltonika FMC130-ME1** | MeiG SLM320-E1 | 4G LTE Cat-1 + 2G | FDD B1/3/5/7/8/20; TDD B38/40/41 | **NO** | **NO — Missing Band 28** | TLS v1.1/1.2; **NO native 464XLAT** | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` | `CONFIGURATION_VERIFIED`, `SIM_NETWORK_VERIFIED`, `PHYSICAL_BENCH_VERIFIED`, `FIELD_VERIFIED` |
| **Teltonika FMC130-ME3** | MeiG SLM320-E2 | 4G LTE Cat-1 + 2G | FDD B1/3/7/8/20/**B28**; TDD B38/40/41 | **YES** | **CONDITIONAL (Check IPv6 SS)** | TLS v1.1/1.2; **NO native 464XLAT** | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` | `CONFIGURATION_VERIFIED`, `SIM_NETWORK_VERIFIED`, `PHYSICAL_BENCH_VERIFIED`, `FIELD_VERIFIED` |
| **Teltonika FMC130-MCIB0** | MeiG SLM320-LA | 4G LTE Cat-1 + 2G | FDD B1/2/3/4/5/7/8/20/**B28**; TDD B40 | **YES** | **CONDITIONAL (Check IPv6 SS)** | TLS v1.1/1.2; **NO native 464XLAT** | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` | `CONFIGURATION_VERIFIED`, `SIM_NETWORK_VERIFIED`, `PHYSICAL_BENCH_VERIFIED`, `FIELD_VERIFIED` |
| **Teltonika FMB920** | Quad-band GSM | **2G ONLY** | GSM 850/900/1800/1900 | **NO** | **UNSUITABLE (2G shut down)** | N/A in AU | `SPECIFICATION_VERIFIED` | All AU stages (**Replace with `FMC920`/`FMM920`**) |
| **Jimi IoT JM-LL01** | Global Cat-M1/NB2 | Cat-M1 / NB2 (+2G) | B1/2/3/4/5/8/12/13/18/19/20/26/**B28**/B66 | **YES** | **CONDITIONAL (Verify SKU/FW & sleep)** | Verify vendor FW; GT06-based TCP `:5023`/`:6023` | `SPECIFICATION_VERIFIED` | `CONFIGURATION_VERIFIED`, `SIM_NETWORK_VERIFIED`, `SERVER_PROTOCOL_VERIFIED`, `PHYSICAL_BENCH_VERIFIED`, `FIELD_VERIFIED` |
| **Concox GT06** | SKU-dependent | 2G/4G variants | Must verify Band 28 per unit | Unknown | **Unverified — many 2G clones** | Plaintext TCP (VPN/APN required) | `SPECIFICATION_VERIFIED` | All bench/network/field stages |
| **Queclink GV75 / CalAmp LMU-3030 / Ruptela FM-Eco4** | SKU-dependent | 4G Cat-1 / Cat-M1 | Verify Band 28 SKU | Unknown | Via Traccar 6.18.1 bridge (`5004`/`5013`/`5046`) | Via VPN / APN | `SPECIFICATION_VERIFIED` | All bench/network/field stages |

> **Critical Discovery — Telstra July 1, 2026 IPv6 Single-Stack Mandate:**  
> Telstra onboards new IoT services on dedicated M2M APNs (`telstra.m2m`) to **IPv6 Single-Stack (IPv6 SS)**. Because **Teltonika FMC130 lacks native 464XLAT (CLAT)**, you MUST either:
> 1. Expose a **native dual-stack IPv6 (`AAAA`) GPS ingestion listener** on AWS/cloud infrastructure, **OR**
> 2. Obtain an explicitly approved **Dual-Stack (`IPv4v6`) enterprise APN** (or use a pilot roaming SIM like `1NCE` `iot.1nce.net` after verifying AU latency/steering).  
> Never use `telstra.internet` for production IoT fleets.

---

## 2. Australian Carrier Compatibility & SIM Prerequisites

| Carrier | Default APN | Live API Status | Prerequisites for Live Carrier API (Optional for GPS!) |
|---|---|---|---|
| **Telstra IoT** | `telstra.m2m` | `MOCK` (`providerExecuted: false`) | Enterprise IoT contract, Cisco IoT Control Center / Jasper API credentials, Band 28 cert, IPv6 SS / IPv4v6 confirmation |
| **Optus IoT** | `yesinternet` | `MOCK` (`providerExecuted: false`) | Enterprise IoT account, M2M Management API creds, APN confirmation |
| **Vodafone / TPG IoT** | `live.vodafone.com` | `MOCK` (`providerExecuted: false`) | Business IoT account, connectivity API creds |
| **1NCE** | `iot.1nce.net` | `MOCK` (`providerExecuted: false`) | Business order (500MB/10yr roaming); optional OAuth API creds |

*Note: Ordinary GPS telemetry ingestion does NOT require live carrier APIs — only an active data SIM with the correct APN and reachability to the server.*

---

## 3. Database Integrity & Data Provenance Audit

Verified directly against local `fleetdb` (`tenant_fleetpulse_sydney`):

| Entity | Count | Provenance | Audit Explanation |
|---|---|---|---|
| `vehicles` | `957` | **`SEEDED_DEMO`** | Synthetic Sydney fleet (`NSW-001`..`NSW-957`, `"FleetPulse Logistics Pty Ltd"`). NOT customer production data. |
| `gps_devices` | `958` | **`SEEDED_DEMO`** | `957` assigned + **1 unassigned** device (`864210060000001`, `FP-PRO-4G`, `vehicleId=null`). Note: `NSW-001` has 14-digit IMEI `67665675645459` (`calamp`). |
| `device_heartbeats` | `958` | **`SEEDED_DEMO`** | **Latest state only** (`deviceId` is `@unique`; `958` distinct devices, zero duplicates). Matches `958` devices (1 unassigned). |
| `sim_cards` | `12` | **`SEEDED_DEMO`** | Test pool SIMs (`"MOCK carrier telemetry"`). `9` assigned, `3` unassigned. |
| `sim_data_usage` | `84` | **`SIMULATED_MOCK`** | 7-day synthetic curves × 12 SIMs. NOT live carrier bytes. |
| `sim_carriers` | `4` | Reference Spec | `Telstra IoT`, `Optus IoT`, `Vodafone IoT`, `1NCE` (`apiMode: 'MOCK'`). |

**Protections Added (Phase 8):**
- Added `dataSource` column on `vehicles`, `positions`, `sim_cards`, `sim_data_usage`, `device_heartbeats`.
- Seed script `seed-sim-heartbeat.mjs` now **exits `1` in `NODE_ENV=production`** unless `ALLOW_DEMO_SEED=true`.
- Added **`telemetry_outbox`** transactional outbox table (`dedupeKey` unique) for durable event processing across restarts.
- Canonical 4-dimension status model (`communicationStatus`, `gpsStatus`, `powerStatus`, `cellularStatus`) with `deviceProfile` (`CONTINUOUS` / `SLEEPING_ASSET` / `BUFFERED`) + Redis distributed mutex (`SET NX EX` + Lua release) preventing multi-replica duplicate status transitions.
- **Migrations Tested on Existing DB (`fleetdb`):** **`13/13` PASSED** (`20261230_phase8_provenance_security_status` applied cleanly, `0 DROP`, provenance tagged: `vehicles=957`, `simCards=12`, `simDataUsage=84`, `heartbeats=958`, `positions=1094`).
- **Migrations Tested on Fresh Disposable DB (`fleetdb_mig_check`):** **FAILED (`P3018` / `42P01`) — REAL P0 BLOCKER FOUND!**
  - Root cause: `20261226170000_customer_journey_all_phases/migration.sql:395` runs `ALTER INDEX "maintenance_predictions_tenantId_confidence_predictedFailureDat" RENAME TO ...`, sorting alphabetically **before** `20261228_fleetpulse_enterprise_suite` (which creates `maintenance_predictions`).
  - Impact: A brand-new AWS RDS Postgres instance **cannot** bootstrap via `prisma migrate deploy` as-is.
  - Safe remediation (requires explicit approval before altering migration history): create a clean baseline squash migration for fresh DBs (or guard line 395 / fix historical migration ordering via a fresh baseline + `prisma migrate resolve --applied` on existing DBs). Never silently mutate applied migration checksums.
- **Redis Mutex Verified Live:** `SET fleetpulse:test:lock EX 10 NX` → `{ firstAcquire: 'OK', secondBlocked: true }` (`fleetpulse-redis` healthy).

---

## 4. Security Findings & Mitigations

| Item | Status | Detail |
|---|---|---|
| Plaintext Vercel token pasted earlier in chat | **OPEN — User Action Required** | Rotate/revoke immediately in Vercel Dashboard. Never stored in git. |
| APN password encryption at rest | **FIXED** | AES-256-GCM (`enc:v1:...`) via `DATA_ENCRYPTION_KEY` in `backend/src/common/secret-box.ts`. |
| APN password exposure in API / PDF / QR | **FIXED** | Ordinary APIs return `apnPassword: null` + `hasApnPassword`; downloadable PDF & QR mask password; audited `POST /api/sim/cards/:id/reveal-apn-password` enforces admin/manager role in prod. |
| CSV formula injection & duplicate phone/ICCID | **FIXED** | Export cells neutralized via `sanitizeCsvCell()` (`CWE-1236`); import validates ICCID, IMSI, carrier whitelist, duplicate phone, and formula prefixes (preserving valid E.164 `+61...`). |
| Carrier adapter truthfulness | **FIXED** | Mock adapters return `executionMode: 'MOCK'`, `providerExecuted: false`, `carrierReportedStatus: null`, `usedMb: null` (never invent live bytes or fake suspension). |
| `video-telematics.module.ts` signing secret | **FIXED (`d112e8a`)** | Uses `getJwtSecret()` (fails closed in production). |
| Global fail-closed JWT `AuthGuard` + `.github/workflows/ci.yml` | **OPEN (P0)** | Routes without `@TenantId()` remain readable anonymously unless wrapped with global deny-by-default guard + `@Public()`. |
| Legacy binary TCP protocols lack TLS | **OPEN (P0 Infra)** | Deploy behind private APN / WireGuard VPN + security-group allowlist + IMEI allowlist; enable TLS v1.2 on `FMC130` where supported. |

---

## 5. Two Independent Physical Hardware Acceptance Test Plans

> **Both tests are currently `PENDING — NOT EXECUTED` (no physical tracker/SIM attached to this workspace). Never treat Test B as proof of Test A.**

### TEST A — Native FleetPulse Gateway (`:6027` Teltonika / `:6023` Concox)
`Physical FMC130-ME3/MCIB0 → Activated AU 4G SIM (IPv4v6 or native IPv6) → Static DNS (gps.fleetpulse.com.au:6027) → Native GatewayModule → TeltonikaCodec8Adapter (CRC-16/IBM) → PacketReliabilityGuard → PostgreSQL (Position + TelemetryOutbox) → Canonical Status → WS /ws/positions → Live Map`
- **Pass criteria:** IMEI ACK `0x01`, AVL ACK `0x00000001`, `malformedFrames=0`, `lastCommunicationAt` & `lastValidPositionAt` advance independently, reconnect after 2-min RF dropout, accurate 2 km road trace, alert triggered once.

### TEST B — Traccar 6.18.1 Integration (`:5027` / `:5023` / `:5055` → `:8082`)
`Physical Tracker → Activated AU 4G SIM → Static DNS → Traccar 6.18.1 container → REST API (:8082) → PositionPollerService (batched) → PacketReliabilityGuard → PostgreSQL → Alerts → WS /ws/positions → Live Map`
- **Current Blocker Found Live:** `GET http://localhost:8082/api/server` returns **`200 OK`**, while `GET /api/devices` with `backend/.env` Basic Auth returns **`HTTP 401 Unauthorized`**. Resolve container admin credentials in `backend/.env` (without resetting DB or using weak defaults) before running Test B.
- **Anti-duplication rule:** Never send the same physical device simultaneously to both Test A and Test B listeners without intentional deduplication.

---

## 6. Permanent Deployment & Network Readiness (AWS Sydney `ap-southeast-2`)

- **Do NOT use Vercel/serverless or HTTP-only Cloudflare quick-tunnels** for GPS tracker TCP/UDP listeners.
- **Target Hosting:** AWS `ap-southeast-2` EC2/ECS (or Railway TCP proxy / Fly.io dedicated IPv4+IPv6) with:
  - Static Elastic IPv4 **AND IPv6 (`AAAA`)** DNS `gps.fleetpulse.com.au` (critical for Telstra July 2026 IPv6 SS!).
  - Public HTTPS (`api.fleetpulse.com.au` → ALB/Nginx TLS 1.3 → NestJS `:3011`).
  - Restricted TCP/UDP security group (`5027`/`6027` Teltonika, `5023`/`6023` Concox, `5055` OsmAnd) + WireGuard/private APN preferred.
  - Managed PostgreSQL (RDS Multi-AZ, automated snapshots + PITR), ElastiCache Redis 7, CloudWatch alarms (`HTTP 5xx`, `PositionPoller` lag, `telemetry_outbox` failed rows, disk/CPU).
- **Safe Rollback:** All migrations (`20261229`, `20261230`) are 100% additive; revert code via `git checkout main` or disable listeners via `GATEWAY_ENABLED=false` with zero data loss.

---

## 7. Launch Dependency Classification Matrix

| Tier | Capabilities | Current Status |
|---|---|---|
| **Mandatory (Core AU GPS Launch)** | Auth/JWT fail-closed guard, tenant isolation, physical `FMC130-ME3/MCIB0` + AU SIM test, IPv6/IPv4v6 APN, static DNS/AWS Sydney hosting, TLS, DB backups/monitoring, Traccar 401 fix | **NO-GO** (software ready; infra, auth guard & hardware pending) |
| **Conditional** | Live carrier APIs (Telstra/Optus/Vodafone/1NCE), Stripe live billing, Traccar (if kept alongside native gateway), automated SMS alerts | **MOCK / SANDBOX** |
| **Deferrable** | Xero, MYOB, Jetson/TF.js Video AI, full native iOS/Android Expo apps | **DEFER** (do not market as live) |

---

## 8. Final GO / NO-GO Decision

**VERDICT: `NO-GO` for paid Australian commercial launch.**  
**VERDICT: `GO` for internal QA, simulator testing, and controlled software demonstrations** (with explicit `MOCK` and `SEEDED_DEMO` labeling).

To flip to **`GO` for controlled AU pilot (1–5 vehicles):**
1. Rotate the Vercel token pasted earlier in chat.
2. Provision AWS Sydney (`ap-southeast-2`) backend with static IPv4 + **native IPv6 (`AAAA`)** (or confirm IPv4v6 APN), RDS backups, and global fail-closed JWT `AuthGuard`.
3. Resolve local/staging Traccar `HTTP 401` credentials (if retaining Traccar bridge).
4. Complete **Test A** and/or **Test B** end-to-end with a physical **Teltonika `FMC130-ME3` or `FMC130-MCIB0`** (NOT `ME1`, NOT `FMB920`!) and activated AU Band 28 IoT SIM.
