# FleetPulse — Physical GPS Hardware Acceptance Report

> **Overall Hardware Acceptance Status: `UNVERIFIED` (Pending Physical Hardware & Activated AU IoT SIM)**  
> **Zero results in this document are fabricated.** Automated tests and `gps-simulator.mjs` validate protocol framing, CRC, reassembly, guards, and outbox logic in software only.

---

## TEST A — Native FleetPulse Gateway (Independent of Traccar)
`Physical Tracker → AU IoT SIM → APN → Static GPS DNS (:6027 / :6023) → Native GatewayModule → Canonical Telemetry → PostgreSQL (Position + TelemetryOutbox) → OutboxWorker (Geofence / Alerts / WS) → Live Map`

## TEST B — Traccar 6.18.1 Bridge (Independent of Native Gateway)
`Physical Tracker → AU IoT SIM → APN → Traccar (:5027 / :5023 / :5055) → Traccar REST (:8082) → PositionPollerService → PostgreSQL → Alerts → WS → Live Map`

*Current Pre-Test Blocker on Test B:* `GET http://localhost:8082/api/server` returns **`200 OK`**, while `GET /api/devices` with `backend/.env` Basic Auth returns **`HTTP 401 Unauthorized`**. Resolve container admin credentials in `backend/.env` before executing Test B.

---

## Acceptance Test Matrix (Complete During Bench & Field Runs)

| # | Test Case | Test A (Native) | Test B (Traccar) | Evidence Required |
|---|---|---|---|---|
| 1 | Initial TCP/UDP connection | `UNVERIFIED` | `UNVERIFIED` | Server socket log + timestamp |
| 2 | IMEI handshake & ACK | `UNVERIFIED` | `UNVERIFIED` | Hex log (`0x01` / login ACK) |
| 3 | Valid GPS position fix | `UNVERIFIED` | `UNVERIFIED` | Lat/lon/sat/HDOP matching sky location |
| 4 | No GPS fix (indoor) | `UNVERIFIED` | `UNVERIFIED` | `comm=ONLINE`, `gps=NO_FIX` |
| 5 | Multiple AVL records in frame | `UNVERIFIED` | `UNVERIFIED` | 4-byte record count ACK |
| 6 | Cellular disconnect & reconnect | `UNVERIFIED` | `UNVERIFIED` | `OFFLINE` → `ONLINE` transition |
| 7 | Buffered historical upload | `UNVERIFIED` | `UNVERIFIED` | `isOutOfOrder=true`, live pos preserved |
| 8 | Duplicate packet drop | `UNVERIFIED` | `UNVERIFIED` | `duplicatesDropped` incremented |
| 9 | Bad CRC / checksum rejection | `UNVERIFIED` | `UNVERIFIED` | `malformedFrames` incremented, socket alive |
| 10 | Server restart recovery | `UNVERIFIED` | `UNVERIFIED` | Outbox resumes `PENDING` rows |
| 11 | Transient DB outage recovery | `UNVERIFIED` | `UNVERIFIED` | Retries + dead-letter after 5 |
| 12 | WebSocket live map update | `UNVERIFIED` | `UNVERIFIED` | Browser screenshot + WS frame |
| 13 | Geofence ENTER/EXIT + dedupe | `UNVERIFIED` | `UNVERIFIED` | `geofence_events` rows |
| 14 | Overspeed alert + ignition | `UNVERIFIED` | `UNVERIFIED` | `alerts` row + IO `239` |
| 15 | Native IPv6 / IPv4v6 reachability | `UNVERIFIED` | `UNVERIFIED` | `AAAA` connection packet capture |

## Required Field Record Metadata (Per Tested Unit)
- Manufacturer / Exact Model / Order Code / Modem Variant / Firmware / Hardware Rev
- SIM Carrier / Plan / APN / Radio Tech / Band (`B28`?) / PDP Type (`IPv4`/`IPv6`/`IPv4v6`) / Server IP Family
- Protocol / Port / Config Snapshot / Raw Hex Packet Capture / DB Row ID / Map Screenshot
