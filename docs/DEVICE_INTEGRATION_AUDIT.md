# FleetPulse — Phase 0 Multi-Device Protocol Registry & Integration Audit

**Date:** 2026-12-27
**Repository Branch / HEAD:** `feat/enterprise-operations-and-backoffice` @ `72eff1c`
**Mode:** Audit only (no schema, migration, `.env`, Traccar, or application code changes made).

---

## 1. Baseline Verification (Untouched)

Verified live against local PostgreSQL (`fleetdb`), Docker, and Git:

- **Git working tree:** Clean except the 8 pre-existing untracked Firebase/agent items (`.agents/`, `.claude/`, `.firebaserc`, `firebase.json`, `functions/`, `package-lock.json`, `package.json`, `skills-lock.json`).
- **Migrations applied:** `14` (`_prisma_migrations WHERE finished_at IS NOT NULL`).
- **957-vehicle benchmark (EXACT):** `RUNNING=144`, `IDLE=22`, `STOPPED=611`, `INACTIVE=173`, `NO_DATA=7`, **Total = `957`**.
- **Existing `gps_device_models` rows (`8`):**
  `CalAmp LMU-3030 (calamp:5013)`, `Concox GT06 (concox:5023)`, `Concox JM-LL01 (concox:5023)`, `Queclink GV75 (queclink:5004)`, `Ruptela FM-Eco4 (ruptela:5046)`, `Teltonika FMB140 (teltonika:5027)`, `Teltonika FMB920 (teltonika:5027)`, `Teltonika FMC130 (teltonika:5027)`.
- **Active host listeners:** `3000` (Next.js, 102 routes), `3011` (NestJS), `6023` & `6027` (native gateway TCP), `5023`, `5027`, `5055`, `8082` (Traccar container).
- **Tracking workspace & `CUSTOMER_SIMPLE`:** Untouched (`72eff1c`, including standalone public `/share/[token]`).

---

## 2. (a) Current Native Protocols, Ports & Canonical Pipeline

> **Important Naming Clarification:** The codebase does **not** contain a class named `TelemetryIngestionService`. The canonical ingestion pipeline is **`GatewayService.persistNormalizedPacket()`** in `backend/src/gateway/gateway.module.ts`. Phases 2 and 3 MUST reuse it directly (no parallel pipeline).

| Protocol Adapter | Code Location | Transport | Catalog Port | Native Dev Port | CRC / Framing | Models Listed in Adapter |
|---|---|---|---|---|---|---|
| `TeltonikaCodec8Adapter` | `backend/src/gateway/teltonika-codec8.adapter.ts` | TCP | `5027` | `6027` (`GATEWAY_TELTONIKA_PORT`) | Codec 8 (`0x08`) / 8E (`0x8E`), CRC-16/IBM | `FMB920`, `FMB140`, `FMC130`, `FMB965`, `FMC650` |
| `ConcoxGt06Adapter` | `backend/src/gateway/concox-gt06.adapter.ts` | TCP | `5023` | `6023` (`GATEWAY_CONCOX_PORT`) | `0x7878` / `0x7979`, CRC-ITU (X.25), `0x01/0x12/0x13/0x22` | `GT06`, `JM-LL01`, `CRX1`, `JV200` |
| `parseOsmAndPayload` | `backend/src/gateway/osmand-http.adapter.ts` | HTTP | `5055` | `3011` (`POST /api/gateway/ingest/osmand`) | Query/JSON + `GATEWAY_OSMAND_TOKEN` (required in prod/`STRICT_AUTH`) | Smartphones, HTTP trackers, simulator |

### Current Pipeline Flow

1. **Native TCP / HTTP** → `GatewayService.persistNormalizedPacket()` (`backend/src/gateway/gateway.module.ts`):
   - Matches `gpsDevice.imei` (unknown IMEI increments `authFailures` and drops).
   - Always updates `lastCommunicationAt` & `isOnline = true` (even for heartbeat/no-fix frames).
   - Validates via `PacketReliabilityGuard` (duplicate/invalid/out-of-order checks).
   - Atomically runs `prisma.$transaction([position.create, telemetryOutbox.upsert])` using `dedupeKey = "${device.id}:${deviceTimestamp.getTime()}:${lat.toFixed(5)}:${lon.toFixed(5)}"`.
   - Updates `vehicle.last*` only when `!outcome.isOutOfOrder`.
2. **Async Fan-out** → `OutboxWorkerService` (`backend/src/gateway/outbox-worker.service.ts`):
   - Redis mutex (`fleetpulse:lock:outbox-worker`), 3s poll, `MAX_OUTBOX_ATTEMPTS = 5`, dead-letter replay endpoint (`POST /api/gateway/outbox/replay-failed`).
   - Evaluates geofence transitions → `geofenceEvent`, enqueues `AlertsService` (BullMQ), publishes WebSocket `/ws/positions` via `PositionsWsService`.
3. **CRITICAL GAP — Parallel Legacy Poller:**
   - `PositionPollerService` (`backend/src/realtime/position-poller.service.ts`) currently writes **directly** via `prisma.position.createMany()`, `prisma.vehicle.updateMany()`, `alertsService.enqueuePositionEvaluation()`, and `wsService.publishUpdate()`, **bypassing `GatewayService.persistNormalizedPacket()` and `telemetry_outbox`**.
   - As a result, Traccar-polled positions skip geofence transition evaluation and do not share the outbox `dedupeKey`. Phase 2 MUST route Traccar-sourced positions through `GatewayService.persistNormalizedPacket()` (or a shared ingestion method) so one IMEI always follows one canonical path.
4. **Canonical Envelope:** `backend/src/gateway/normalized-telemetry.ts` defines `CanonicalTelemetryEnvelope` with `MEASURED | DERIVED | UNAVAILABLE` provenance and `NATURELINK_INTEGRATION_CONTRACT` (`status: 'UNINTEGRATED'`).
5. **AppModule Wiring:** `GatewayModule`, `TelemetryModule`, `VehiclesModule`, `DeviceOnboardingModule`, and `DeviceCompatibilityModule` are all registered in `backend/src/app.module.ts`.

---

## 3. (b) Traccar `6.18.1` Broad-Protocol Engine & `HTTP 401` Diagnosis

### Live State (Verified Without Printing Secrets)

- Container: `fleetpulse-telemetry-engine` (`traccar/traccar:6.18.1`), ports `8082`, `5055`, `5000-5150` TCP/UDP mapped.
- `GET http://localhost:8082/api/server` → **`200 OK`**:
  - `version: "6.18.1"`, `newServer: true`, `registration: false`, `geocoderEnabled: true`.
- `GET http://localhost:8082/api/devices` (no auth) → **`HTTP 401`**.
- **Container config mount:** `/opt/traccar/conf/traccar.xml` is **not** mounted from host (408-byte stock file inside container containing only keys `database.driver`, `database.url`, `database.user`, `database.password`). Only `/opt/traccar/logs` is mounted as a Docker volume.
- **Database engine:** Local container uses embedded **H2** (`/opt/traccar/data/database.mv.db`), whereas `deploy/traccar.xml.example` targets PostgreSQL (`jdbc:postgresql://.../traccar`).
- **Environment key inspection (`backend/.env`, booleans only — zero values read/logged):**
  - Duplicate legacy and native key pairs exist and match (`TRACCAR_BASE_URL == TELEMETRY_ENGINE_URL`, `TRACCAR_USERNAME == TELEMETRY_ENGINE_USER`, `TRACCAR_PASSWORD == TELEMETRY_ENGINE_PASSWORD`).
  - `GATEWAY_ENABLED` is **not** set in `backend/.env` (only passed via runtime env when starting NestJS).
  - `PUBLIC_TELEMETRY_HOST` is **not** set in `backend/.env` (`ServerAddressService` defaults to `gps.fleetpulse.com.au`; `DeviceOnboardingService` & `DeviceCompatibilityService` fall back to `{{PUBLIC_URL}}` / `{{PUBLIC_HOST}}`).

### Root Cause of `HTTP 401`

Because `/api/server` reports **`newServer: true`** and **`registration: false`**, the embedded H2 database inside `fleetpulse-telemetry-engine` has **no admin user initialized yet**. Configured Basic Auth credentials therefore always fail with `401 Unauthorized`.

### Verified Protocol Capacity Inside `tracker-server.jar`

- **`269` `*Protocol.class` decoders** present inside `fleetpulse-telemetry-engine:/opt/traccar/tracker-server.jar`.
- **`247` TCP6 listeners + `58` UDP6 listeners** actively bound inside the container (dual-stack Java sockets).
- Notable protocols verified present in the JAR: `Teltonika`, `Gt06`, `Jt808`, `Jt1078`, `Jt600`, `Gl200`, `CalAmp`, `Ruptela`, `Meitrack`, `Meiligao`, `H02`, `Gps103`, `Watch`, `Suntech`, `Galileo`, `Eelink`, `Topflytech`, `JimiPhoto`, `OsmAnd`, `Castel`, `Totem`, `Atrack`, `Wondex`, `StarLink`, `T800x`, `AutoFon`, `Xexun`, `Tk103`.
- Live socket transport check on key ports: `5004` (TCP+UDP), `5013` (TCP+UDP), `5015` (TCP), `5023` (TCP), `5027` (TCP+UDP), `5046` (TCP), `5055` (TCP), **`5082` (UDP only — TCP=False)**.

### Phase 2 Remediation Plan (After Approval)

1. Initialize the single admin account inside local `fleetpulse-telemetry-engine` (`:8082`) matching `TELEMETRY_ENGINE_USER` / `TELEMETRY_ENGINE_PASSWORD` (or issue a Traccar API token) without committing secrets or printing them.
2. Verify `GET /api/devices` returns `200` and `TelemetryEngineService.checkHealth()` transitions from `AUTHENTICATION_REQUIRED` → `CONNECTED`.
3. Deprecate/document duplicate `TRACCAR_*` keys in `backend/.env.example` (keep only `TELEMETRY_ENGINE_*`).
4. Route `PositionPollerService` (and/or Traccar event forwarding) into **`GatewayService.persistNormalizedPacket()`** with protocol-aware routing (`NATIVE` vs `TRACCAR_BRIDGE` per `ProtocolFamily` / `GpsDevice`) so an IMEI is never persisted twice.
5. Note H2 persistence caveat: recreate/mount a persistent volume for `/opt/traccar/data` (or point local Traccar at a dedicated `traccar` DB on `fleetpulse-postgres`) only if approved — otherwise container recreation wipes the initialized admin account.

---

## 4. (c) `~311`-Device → `~15`-Protocol-Family Collapse Architecture

> **Honest Gap Flag:** No `311`-device CSV, JSON, or spreadsheet catalog exists anywhere in this repository or in `../reference-repos/` (`fleetbase`, `lago`, `metabase`, `traccar-client-*`, `traccar-docker`, `traccar-manager`, `twenty`). FleetPulse will **not** fabricate 311 synthetic model names. Please supply the source `311`-row list (CSV/JSON) before Phase 1 seeding — or approve seeding the `15` protocol families plus the verified catalog models (`12`+ models + Naturelink `NL01`/`NL02`) first, then importing the remaining rows idempotently.

| # | Protocol Family (`code`) | Engine | Transport | Default Port (Verification) | Typical Brands / Device Families | AU / FleetPulse Notes |
|---|---|---|---|---|---|---|
| 1 | `teltonika` | `NATIVE` | TCP/UDP | `5027` (`6027` dev) — **Verified** | Teltonika (`FMB*`, `FMC*`, `FMM*`, `FTM*`, `FTC*`, `GH*`, `TMT*`) | Exclude 2G `FMB920` & non-B28 `FMC130-ME1`; `FTM927-Q5AB0` = `SUPPLY_UNCONFIRMED`. |
| 2 | `gt06` (alias `concox`) | `NATIVE` | TCP | `5023` (`6023` dev) — **Verified** | Concox / Jimi IoT (`GT06`, `JM-LL01`, `VL*`, `CRX*`, `ET*`, `JV200`), WanWay, Seeworld clones | Plaintext TCP; many legacy 2G clones exist. `JM-LL01` needs `SLEEPING_ASSET` profile. |
| 3 | `osmand` | `NATIVE` | HTTP/HTTPS | `5055` (`3011` dev) — **Verified** | Smartphones, FleetPulse Mobile, HTTP JSON/query trackers, simulator | Requires `GATEWAY_OSMAND_TOKEN` in production / `STRICT_AUTH`. |
| 4 | `jt808` | `NATIVE` *(Phase 3 target)* + `TRACCAR_BRIDGE` | TCP | `5015` (`6015` dev) — **Socket TCP verified; port-to-protocol binding to verify in Phase 2** | JT/T 808 (`2013`/`2019`) ecosystem: Huabao, Kingwo, Jimi JT808 SKUs, dashcams (`JT1078` companion), candidate Naturelink* | *Verify NL01/NL02 via official Protocol PDF or hex capture before binding NL02 to `jt808`. |
| 5 | `gl200` (alias `queclink`) | `TRACCAR_BRIDGE` | TCP/UDP | `5004` — **Verified in `traccar.xml.example` & socket** | Queclink (`GL200/300/500`, `GV55/65/75/300/350/500`) | Needs Traccar `HTTP 401` fix. |
| 6 | `calamp` | `TRACCAR_BRIDGE` | UDP | `5082` — **UDP-only socket verified; fix `5013` bug!** | CalAmp (`LMU-3030`, `LMU-300/400/700/800/1200/2600/3640`) | Existing DB seed & docs erroneously list `5013` (see Section 6). |
| 7 | `ruptela` | `TRACCAR_BRIDGE` | TCP | `5046` — **Verified in `device-compatibility` & socket** | Ruptela (`FM-Eco4`, `FM-Pro4`, `FM-Tco4`, `Trace5`, `HCV5`, `LCV5`) | Confirm 4G Band 28 variant. |
| 8 | `meitrack` | `TRACCAR_BRIDGE` | TCP/UDP | `5020` — **Socket verified; confirm vs Traccar 6.18.1 map** | Meitrack (`MT90`, `MVT*`, `T1/T3/T333/T366/T399/T633/P99`) | Popular in AU/Asia heavy transport. |
| 9 | `h02` | `TRACCAR_BRIDGE` | TCP/UDP | `5013` — **Socket verified; confirm vs Traccar 6.18.1 map** | SinoTrack (`ST-901/906`), generic H02 clones, LK* | Low-cost aftermarket family. |
| 10 | `gps103` (`tk103`/Coban) | `TRACCAR_BRIDGE` | TCP/UDP | `5001` — **Socket verified; confirm vs Traccar 6.18.1 map** | Coban (`TK103/104/303/306/403`), GPS103 clones | Many legacy 2G units; verify 4G SKU. |
| 11 | `suntech` | `TRACCAR_BRIDGE` | TCP | `5011` — **Socket verified; confirm vs Traccar 6.18.1 map** | Suntech (`ST310U`, `ST340`, `ST4315`, `ST4340`, `ST4940`) | LATAM/global 4G fleet trackers. |
| 12 | `galileosky` | `TRACCAR_BRIDGE` | TCP | `5036` — **Socket verified; confirm vs Traccar 6.18.1 map** | Galileosky (`7x`, `Base Block`, `10x`) | CAN/heavy machinery/industrial. |
| 13 | `topflytech` | `TRACCAR_BRIDGE` | TCP | `5093` — **Socket verified; confirm vs Traccar 6.18.1 map** | Topflytech (`TLW1`, `TLD1`, `TLP1/2`, `SolarGuardX`) | Asset & solar trailer trackers. |
| 14 | `eelink` | `TRACCAR_BRIDGE` | TCP | `5064` — **Socket verified; confirm vs Traccar 6.18.1 map** | EElink (`TK115/116/119/319/419`, `GPT12/46`) | Cold-chain & asset tags. |
| 15 | `watch` / `meiligao` / `atrack` *(long-tail catch-all)* | `TRACCAR_BRIDGE` | TCP/UDP | `5002` / `5006` / `5040` / `5093` — **Confirm per family in Phase 2** | Kids/personal wearables, Meiligao (`VT300/600`), ATrack (`AK/AX/AL`), Xexun, Navtelecom, etc. | Traccar `6.18.1` covers `269` protocol classes total. |

*Note: Exact port-to-protocol assignments for families #8–#15 and #4 (`jt808`) will be verified directly against Traccar `6.18.1`'s `Keys` / protocol classes or official Traccar documentation during Phase 2 before writing `IngestionEndpoint` seed values.*

---

## 5. (d) Extend-vs-New Architecture Decisions

| Component | Decision | Rationale |
|---|---|---|
| `GpsDeviceModel` (`backend/prisma/schema.prisma:2009`) | **EXTEND (do NOT create duplicate `DeviceModel` table)** | Already exists with `8` rows and FK `GpsDevice.modelId -> GpsDeviceModel.id`. Add optional nullable columns (`protocolFamilyId`, `sku`, `cellular`, `bands`, `band28`, `auCompatible`, `verificationStatus`, `hardwareStatus`, `capabilities`, `smsTemplates`, `wiringNotes`, `source`). |
| `ProtocolFamily` | **NEW Prisma model** (Phase 1 additive migration) | No table exists today. Holds `code` (unique, e.g. `teltonika`, `gt06`, `jt808`), `displayName`, `aliases[]`, `engine` (`NATIVE | TRACCAR_BRIDGE | PENDING`), `adapterKey`, `defaultTransport`, `capabilities` JSON, `status`, `framingNotes`. |
| `IngestionEndpoint` | **NEW Prisma model** (Phase 1 additive migration) | Single source of truth replacing 6 hardcoded port tables. Holds `protocolFamilyId`, `environment` (`PROD | DEV`), `host`, `port`, `transport` (`TCP | UDP | HTTP | HTTPS`), `tlsEnabled`, `isActive`, `publicDisplay`. |
| `backend/src/gateway/protocols/jt808/` | **NEW adapter inside existing `GatewayModule`** | Plugs directly into `GatewayService.adapters` + `startTcpListener()` on `GATEWAY_JT808_PORT` (`6015` dev / `5015` catalog). Persists through `GatewayService.persistNormalizedPacket()`. |
| `PositionPollerService` | **REFACTOR in Phase 2** | Stop direct `prisma.position.createMany()` bypass; forward Traccar-polled packets through `GatewayService.persistNormalizedPacket()` with IMEI + timestamp dedupe and `NATIVE` vs `TRACCAR_BRIDGE` arbitration (one IMEI = one canonical position). |
| `ServerAddressService` (`backend/src/vehicles/server-address.service.ts`) | **EXTEND** | Replace hardcoded `PROTOCOL_PORTS` map with DB lookup from `ProtocolFamily` + `IngestionEndpoint` (with safe cached fallback for unit tests/boot). |
| `DeviceCompatibilityModule` | **EXTEND** | Replace hardcoded `EXTRA_AU_CANDIDATES`, `COMPAT_META`, and `getMappings()` arrays with DB queries on `ProtocolFamily` + `GpsDeviceModel` + `IngestionEndpoint`. Add `/api/protocols` and `/api/device-models` endpoints cleanly. |
| `DeviceOnboardingService` | **EXTEND** | Replace hardcoded `concox ? 5023 : 5027` fallback and SMS command `if/else` in `generateConfigCardPdf()` with `IngestionEndpoint` + `GpsDeviceModel.smsTemplates` / `wiringNotes`. |
| `app/pair-device/page.tsx` | **EXTEND** | Replace hardcoded 5-option `<select>` & ternary port mapper with live `/api/protocols` + `/api/device-models` fetch. |
| `app/device-compatibility/page.tsx` | **EXTEND** | Replace hardcoded `"8 Models"` badge & static dropdowns with dynamic counts/filters from `/api/protocols` & `/api/device-models`. |
| `deploy/traccar.xml.example` | **EXTEND** | Add comments/entries for enabled bridge ports once verified in Phase 2. |

---

## 6. (e) Naturelink `NL01` / `NL02` Verified Manual Facts

Directly verified from uploaded **`Naturelink_NL02_GNSS_Tracker_User_Manual.pdf`** (Version `1.01`, March 12, 2025 — relay wiring update):

- **Hardware:** `IP67`, `10–90V DC / 1A`, `80×44×14 mm`, `133g`, `3.7V 200mAh` backup battery, Nano SIM, `64 MBit` flash buffer, 3-axis accelerometer, `BLE 5.0`, GPS/GLONASS/BeiDou (`<2.5m` CEP).
- **Cellular SKUs (all three list LTE Band 28 — RCM & Telstra IPv6 SS remain `UNVERIFIED`):**
  - **EU Version (Cat-1):** LTE-FDD `B1, B3, B5, B7, B8, B20, B28` + GSM `B2, B3, B5, B8`.
  - **LA Version (Cat-1):** LTE-FDD `B2, B3, B4, B5, B7, B8, B28, B66` + GSM `B2, B3, B5, B8`.
  - **Global Version (Cat-M1 / Cat-NB2):** LTE-FDD `B1, B2, B3, B4, B5, B8, B12, B13, B14, B18, B19, B20, B25, B26, B27 (Cat-M1), B28, B66, B71 (Cat-NB2), B85` + EGPRS.
- **Transport & Reporting:** `UDP/TCP/SMS/MQTT/FTP`; supports **2 dual servers**; default GPRS interval `10s` (ACC ON) / `600s` (ACC OFF); `No Sleep` / `Smart Sleep` (<11.4V) / `Deep Sleep`.
- **I/O & Accessories:**
  - `DIN1–3` (default `DIN2` = ACC, configurable up to `6` DIN), `DOUT1` (relay/buzzer/LED, up to `2` DOUT, `0.1–0.5A`), `AIN1–2` (`0–30V` fuel/door, up to `4`), `1-Wire` (up to `8` temperature sensors `-128°C..+128°C` or iButton), `RS232` (RFID reader or ultrasonic fuel sensor), `5V <500mA` aux output, `Micro-USB` config/FW.
  - Supports up to **`128` circular/polygon geofences**, eco/safe-driving events (overspeed, harsh accel/decel/turn, idling, crash `4000mg`, rollover, fatigue `240m/20m`).
  - **Camera note:** `NL02` has **no camera** (snapshot only on `NL01`).
- **CRITICAL PROTOCOL HONESTY FLAG:**
  - The NL02 User Manual v1.01 says *"SMS Configuration (please refer to Naturelink Protocol)"* — it does **NOT** document JT/T 808 framing, checksum, or TCP port (`3899` appeared only in an earlier internal note).
  - Therefore, Phase 3 should build a standard **JT/T 808 (`0x7e…0x7e`)** native adapter bound to the `jt808` protocol family (`5015` / `6015`), while keeping **Naturelink `NL01`/`NL02`** marked **`UNVERIFIED` / `PENDING_PROTOCOL_CONFIRMATION`** until an official Naturelink Protocol PDF or physical unit TCP hex capture confirms whether NL02 emits standard JT/T 808 or proprietary framing.

---

## 7. Bugs & Drift Found During Phase 0 Audit

1. **CalAmp Port Conflict (`5013` vs `5082`):**
   - `gps_device_models` DB row, `COMPAT_META['LMU-3030']`, and `docs/supported-devices.md` list **`5013`** (which is actually `H02` on TCP+UDP).
   - `device-compatibility.module.ts` `getMappings()` and `ServerAddressService` list **`5082`** (verified **UDP-only** inside Traccar `6.18.1`!).
2. **Protocol Naming Drift:**
   - DB + `ConcoxGt06Adapter` use `'concox'`; `getMappings()` uses `'gt06'`.
   - DB + `pair-device/page.tsx` use `'queclink'`; `getMappings()` + `deploy/traccar.xml.example` use `'gl200'`.
   - Phase 1 `ProtocolFamily.code` + `aliases[]` will unify both cleanly without breaking existing `gps_devices.protocol` rows.
3. **Hardcoded Lists in 6 Locations:** `gateway.module.ts`, `server-address.service.ts`, `device-compatibility.module.ts`, `device-onboarding.service.ts`, `app/pair-device/page.tsx`, `app/device-compatibility/page.tsx` (hardcoded `"8 Models"` badge & 5-option `<select>`).
4. **Missing Env Keys in Local `backend/.env`:** `GATEWAY_ENABLED` and `PUBLIC_TELEMETRY_HOST` are absent; duplicate `TRACCAR_*` keys match `TELEMETRY_ENGINE_*`.
5. **Dual Fallback Host Placeholders:** `gps.fleetpulse.com.au` (`ServerAddressService`) vs `{{PUBLIC_URL}}` (`DeviceOnboardingService`) vs `{{PUBLIC_HOST}}` (`DeviceCompatibilityService`).
6. **Parallel Ingestion Path:** `PositionPollerService` bypasses `GatewayService.persistNormalizedPacket()` and `telemetry_outbox`.

---

## 8. Risks & Open Questions Before Phase 1 Approval

1. **Missing `311`-device source list:** Should I seed the `15` protocol families + verified models (`12` existing + Naturelink `NL01`/`NL02` marked `UNVERIFIED`) now, OR will you paste/upload the exact `311`-device CSV/JSON so Phase 1 imports all `311` accurately?
2. **Extending `GpsDeviceModel` vs new `DeviceModel` table:** Recommend **extending `GpsDeviceModel`** additively (avoids duplicating the existing table linked to `GpsDevice.modelId`). Confirm?
3. **Traccar Local DB Persistence (Phase 2):** Keep embedded H2 (initialize admin user matching `TELEMETRY_ENGINE_USER/PASSWORD` + mount `/opt/traccar/data` volume), OR configure local Traccar against a separate `traccar` DB on `fleetpulse-postgres`?
4. **Naturelink NL02 protocol confirmation:** Approve implementing `JT808` (`0x7e…0x7e`, `0x0100`/`0x0002`/`0x0200`/`0x0212`/`0x8001`/`0x0001`) as a standard `jt808` native adapter proof while keeping Naturelink `NL01`/`NL02` labeled `UNVERIFIED` until official Protocol PDF / raw hex capture is confirmed?
5. **Duplicate IMEI arbitration rule:** Recommend routing **all** positions (native TCP, native HTTP, and Traccar poller) through `GatewayService.persistNormalizedPacket()` using `telemetry_outbox.dedupeKey`, plus checking `GpsDevice.protocolFamily` / `ingestionSource` so an active `NATIVE` IMEI ignores duplicate `TRACCAR_BRIDGE` packets. Confirm?
