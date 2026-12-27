# FleetPulse — Hardware & External Integration Readiness Matrix

**Date:** 2026-12-27

## 1. GPS Hardware Devices

| Device | Protocol | Decoder | Port (Catalog / Native) | Server Protocol | Physical Bench | Field / Cellular | Status |
|---|---|---|---|---|---|---|---|
| **Teltonika FTM927-Q5AB0** | Codec 8 / 8E | `NATIVE` | `5027` / `6027` | PASS (unit + TCP loopback) | `UNVERIFIED` | `UNVERIFIED` | `SUPPLY_UNCONFIRMED` |
| **Teltonika FMC130-ME3 / MCIB0** | Codec 8 / 8E | `NATIVE` | `5027` / `6027` | PASS (unit + TCP loopback) | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` *(no native 464XLAT; ME1 lacks B28)* |
| **Teltonika FMB920** | Codec 8 | `NATIVE` | `5027` / `6027` | PASS | N/A | Excluded | **2G-only — unsuitable for AU** |
| **Concox / Jimi JM-LL01** | GT06 | `NATIVE` | `5023` / `6023` | PASS (unit specs) | `UNVERIFIED` | `UNVERIFIED` | `UNVERIFIED` *(use `SLEEPING_ASSET` profile)* |
| **Naturelink NL01** | Proprietary / TBD | `UNINTEGRATED` | `3899` (manual example) | `MISSING` | `UNVERIFIED` | `UNVERIFIED` | **Needs official Protocol PDF / raw hex** |
| **Naturelink NL02** | Proprietary / TBD | `UNINTEGRATED` | `3899` (manual example) | `MISSING` | `UNVERIFIED` | `UNVERIFIED` | **Needs official Protocol PDF / raw hex** |
| **Queclink GV75 / CalAmp LMU-3030 / Ruptela FM-Eco4** | Bridge | `TRACCAR_BRIDGE` | `5004` / verify / `5046` | Spec only | `UNVERIFIED` | `UNVERIFIED` | Blocked by Traccar `:8082` `HTTP 401` |

### Naturelink NL01 / NL02 Prerequisites
1. Official **Communication Protocol PDF** from `info@naturelinktech.com` (packet framing, checksum/CRC, login, heartbeat, position, alarm, ACK, I/O bytes, SMS/TCP commands).
2. Raw TCP hex packet capture from one physical unit (confirms whether firmware uses `7E` JT808 or proprietary Naturelink framing).
3. Hardware/firmware SKU confirmation (EU/LA Cat-1 vs Global Cat-M1/NB2; RCM approval for AU).

## 2. External Providers

| Provider | Code Exists | Credentials Present | Mode / Sandbox | Runtime Status | Physical / Live |
|---|---|---|---|---|---|
| **Stripe Australia** | Yes (`billing`) | Optional | Sandbox / Mock | `MOCKED` | `UNVERIFIED` |
| **AWS SES / Twilio / Aakash / Sparrow / MSG91** | Yes (`notifications`) | Optional | Mock adapters | `MOCKED` | `UNVERIFIED` |
| **Carrier APIs (Telstra / Optus / Vodafone / 1NCE)** | Yes (`carrier-integration`) | None | `MOCK` (`providerExecuted: false`) | `MOCKED` | `UNVERIFIED` |
| **Xero / MYOB** | Yes (`enterprise/tier1`) | None | Scaffold / Mock | `MOCKED` | `UNVERIFIED` |
| **Traccar 6.18.1 (`:8082`)** | Yes (`telemetry`) | Matching dup keys (`TRACCAR_*` = `TELEMETRY_ENGINE_*`) | Local container Up (`newServer: true`, H2 DB, `registration: false`) | **`BLOCKED` (`HTTP 401`, `authReady: false`)** | `UNVERIFIED` (first admin init required via `:8082` setup) |
| **AWS Sydney (`ap-southeast-2`) Terraform** | Yes (`aws v6.75.0` locked) | None | Validate-only in CI | `NOT PERFORMED` | `UNVERIFIED` |

## 3. Australian Field Readiness Checklist
- **Band 28 / Cellular coverage:** `UNVERIFIED` (must confirm per SKU; exclude `FMC130-ME1` and `FMB920`).
- **IPv6 Single-Stack (`telstra.m2m` from Jul 2026) vs `telstra.iot`:** `UNVERIFIED` (`dualstack-gps-nlb.tf` stays `enable_dualstack_nlb = false`).
- **Public DNS / TCP/UDP Firewall / Reconnection:** `UNVERIFIED` (raw TCP requires NLB/VPS port opening — HTTP tunnels like Cloudflare Quick Tunnel do not carry raw TCP tracker traffic).
