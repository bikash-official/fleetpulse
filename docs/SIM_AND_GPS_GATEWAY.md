# FleetPulse — Modular GPS Protocol Adapter Gateway & Architecture Spec

## Why Hybrid Architecture?
FleetPulse runs a **hybrid GPS ingestion architecture**:
1. **External Telemetry Engine (`traccar/traccar:6.18.1`, Apache 2.0)** stays available as an isolated Docker service covering 200+ legacy hardware protocols.
2. **FleetPulse Native Protocol Gateway (`backend/src/gateway/`)** provides an independent, strongly typed, unit-tested NestJS ingestion layer for priority trackers and HTTP/smartphone devices:
   - **Teltonika Codec 8 & Codec 8E (TCP)** — IMEI length-prefixed handshake (`0x01`/`0x00`), binary frame parsing, lat/lon ÷ `1e7`, altitude, angle, satellites, speed, UTC timestamp, IO event extraction (ignition, external voltage, internal battery, GSM signal), **CRC-16/IBM** verification, 4-byte record count ACK.
   - **Concox GT06 / JM-LL01 (TCP)** — `0x78 0x78` / `0x79 0x79` framing, protocol `0x01` login, `0x12`/`0x22` GPS location, `0x13` heartbeat, **CRC-ITU (X.25)** verification, protocol ACK builder.
   - **OsmAnd HTTP/JSON Adapter** — query-param or JSON payload ingestion for smartphones and modern HTTP trackers.

## Crucial Distinction: GNSS vs SIM vs Cellular
- **GNSS Receiver (inside tracker):** computes latitude/longitude/speed/heading from satellites.
- **SIM Card (Telstra / Optus / Vodafone / 1NCE):** provides cellular packet data connectivity via carrier **APN** — a SIM does **NOT** emit GPS coordinates by itself.
- **Cellular Network (4G LTE / Cat-1 / Cat-M1 / NB-IoT):** transports TCP/UDP/HTTP packets from the tracker modem to FleetPulse's public listener IP & port.
- **Security Note:** Legacy TCP/UDP binary tracker protocols lack TLS. **IMEI alone is NOT cryptographic proof of device authenticity.** In production, deploy behind a **private APN / WireGuard VPN** + source-IP allowlisting + tenant device registration.

## Reliability Guarantees (`PacketReliabilityGuard`)
- Rejects non-finite or out-of-range coordinates (`lat ∈ [-90, 90]`, `lon ∈ [-180, 180]`), flags `(0, 0)` null-island and `valid=false` packets.
- Normalizes all timestamps to **UTC**, rejects ancient (<2015) or far-future (>+5 min) timestamps.
- **Duplicate suppression** via bounded LRU key `(tenantId, deviceId, fixTimeMs, lat5, lon5)`.
- **Out-of-order protection:** historical packets never overwrite newer `Vehicle.lastPositionAt` live state.
- **Partial TCP reassembly:** per-socket ring buffer with `MAX_FRAME_BYTES` (64 KB) guard so truncated or hostile frames cannot OOM or crash the gateway.
- **Separate timestamps:** tracks `lastCommunicationAt` (heartbeat/any valid frame) separately from `lastValidPositionAt` (valid GNSS fix) inside `DeviceStatusEngine`.

## Rollback Plan (Zero Destructive Changes)
All additions live under `backend/src/gateway/`, `backend/scripts/gps-simulator.mjs`, and `fleet-platform/frontend/app/gateway/`. Zero tables or columns are modified or dropped. To roll back, set `GATEWAY_ENABLED=false` (default) or switch off branch `feat/gps-gateway-audit-hardening`.


## Phase 8 Canonical Status & Outbox Notes
- `evaluateDeviceStatus()` now delegates to canonical `evaluateCanonicalDeviceStatus()` (`backend/src/device-status/canonical-device-status.ts`) so Gateway and DeviceStatusService cannot disagree.
- Valid `POSITION` packets write to `telemetry_outbox` atomically via `prisma.$transaction`.
- Both physical acceptance test plans (Test A Native Gateway vs Test B Traccar Bridge) are documented in [AUSTRALIA_PRODUCTION_READINESS_2026.md](./AUSTRALIA_PRODUCTION_READINESS_2026.md).
