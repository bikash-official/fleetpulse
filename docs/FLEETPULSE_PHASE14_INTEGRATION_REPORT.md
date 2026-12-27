# FleetPulse — Phase 14 Integration Report

- **Date:** 2026-12-27

## 1. Upstream Telemetry Engine (Traccar `6.18.1`) — `BLOCKED` / `REQUIRES OWNER ACTION`
- **Live Probe (`GET /api/telemetry/health`):** `status=AUTHENTICATION_REQUIRED`, `version=6.18.1`, `newServer=true`, `registrationEnabled=false`, `configured=true`, `authReady=false`, `latencyMs=378.7`.
- **Database:** Embedded H2 (`jdbc:h2:./data/database`), isolated from PostgreSQL `fleetdb`.
- **Owner Initialization Steps (never auto-performed):**
  1. Open `http://localhost:8082` in a browser and register the initial admin account using the exact credentials stored locally in `TELEMETRY_ENGINE_USER` and `TELEMETRY_ENGINE_PASSWORD` in `backend/.env` (or choose new strong credentials and update both keys).
  2. Delete the 4 unused duplicate legacy `TRACCAR_BASE_URL`, `TRACCAR_OSMAND_URL`, `TRACCAR_USERNAME`, `TRACCAR_PASSWORD` lines from local `backend/.env` (zero code references remain).
  3. Re-check `GET /api/telemetry/health` → expected `status: "CONNECTED"`, `authReady: true` — and `/admin` System Health panel will transition automatically from `DEGRADED` to `HEALTHY`.

## 2. GPS Hardware & Protocols

| Manufacturer | Model(s) | Protocol / Port | Implementation | Status |
|---|---|---|---|---|
| **Teltonika** | `FTM927-Q5AB0`, `FMC130-ME3`, `FMC130-MCIB0` | Codec 8/8E TCP (`5027` prod / `6027` dev) | `NATIVE` (`teltonika-codec8.adapter.ts`) | **TESTED** (unit/TCP loopback/5,000-frame bench); physical HW **`UNVERIFIED`** (`FTM927-Q5AB0` `SUPPLY_UNCONFIRMED`; `FMB920` & `FMC130-ME1` excluded for AU) |
| **Concox / Jimi IoT** | `GT06`, `JM-LL01` | GT06 TCP (`5023` prod / `6023` dev) | `NATIVE` (`concox-gt06.adapter.ts`) | **TESTED** (unit/listener); physical HW **`UNVERIFIED`** |
| **Queclink / CalAmp / Ruptela** | `GV75`, `LMU-3030`, `FM-Eco4` | Bridge (`5004` / verify / `5046`) | `TRACCAR_BRIDGE` | **`BLOCKED`** by Traccar `AUTHENTICATION_REQUIRED` |
| **Naturelink** | `NL01`, `NL02` | Proprietary / TBD (`3899` example) | `NATURELINK_INTEGRATION_CONTRACT` stub | **`NOT IMPLEMENTED`** (`UNINTEGRATED` — requires official Communication Protocol PDF from `info@naturelinktech.com` or raw hex capture) |

## 3. External SaaS Providers

| Provider | Mode | Status | Blocker |
|---|---|---|---|
| **Telstra IoT / Optus IoT / Vodafone IoT / 1NCE** | `MOCK` (`liveConnected: false`) | **MOCKED** | Commercial M2M API agreement & credentials |
| **Stripe Australia** | Sandbox/Mock (webhook fail-closed) | **MOCKED** | Live `sk_...` & `whsec_...` + rawBody config + owner approval |
| **AWS SES / Twilio / Aakash / Sparrow / MSG91** | Mock adapters | **MOCKED** | Live provider credentials |
| **Xero / MYOB / QuickBooks** | Scaffold / Mock (`ACCOUNTING_ENC_KEY` enforced) | **MOCKED** | OAuth client ID/secret + sandbox tenant |
| **AWS Sydney (`ap-southeast-2`) Terraform** | Validate-only (`aws v6.75.0`) | **REQUIRES OWNER ACTION** | Explicit provisioning approval |
