# FleetPulse — Multi-Device Integration Guide

**Updated:** 2026-12-27 | **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. Architecture Overview

FleetPulse supports multiple GPS hardware manufacturers without duplicating ingestion pipelines or writing hundreds of bespoke decoders:

1. **Protocol Registry (Single Source of Truth):**
   - `ProtocolFamily` (`protocol_families`) — 15 canonical protocol families (`teltonika`, `gt06`, `osmand`, `jt808`, `gl200`, `calamp`, `ruptela`, `meitrack`, `h02`, `gps103`, `suntech`, `galileo`, `t800x`, `eelink`, `watch`).
   - `IngestionEndpoint` (`ingestion_endpoints`) — 26 `PROD` / `DEV` endpoint rows holding `host`, `port`, `transport` (`TCP`/`UDP`/`HTTP`/`HTTPS`), and `tlsEnabled`.
   - `GpsDeviceModel` (`gps_device_models`) — 14 honest seeded models (12 verified + Naturelink `NL01`/`NL02` marked `UNVERIFIED_ON_BENCH`; no fabricated 311-row catalog).
2. **Dual-Engine Ingestion → One Canonical Pipeline:**
   - **Native TCP/HTTP Gateway (`GatewayModule`):** Directly terminates `teltonika` (`5027`/`6027`), `gt06` (`5023`/`6023`), `jt808` (`5015`/`6015`), and `osmand` (`5055`/`3011`).
   - **Traccar `6.18.1` Broad-Protocol Bridge (Apache 2.0):** Handles long-tail protocols (`gl200`, `calamp` UDP `5082`, `ruptela`, `meitrack`, `h02` `5013`, `gps103`, `suntech`, `galileo`, `t800x`, `eelink`, `watch`, plus `osmand` `5055` dev). `teltonika` (`5027`) and `gt06` (`5023`) are excluded from Traccar via `deploy/traccar.dev.xml`.
   - **Canonical Dedupe & Outbox:** Both native frames and `PositionPollerService` (`attributes.source = 'TRACCAR_BRIDGE'`) route exclusively through `GatewayService.persistNormalizedPacket()`. Inside `prisma.$transaction`, `telemetry_outbox.dedupeKey` (`deviceId:ts:lat:lon`) is checked atomically (`P2002` safe) before inserting `Position` or `TelemetryOutbox` rows — preventing duplicate positions, duplicate outbox events, or double geofence/alert/WS processing.

## 2. Public Host Configuration

Configure `PUBLIC_TELEMETRY_HOST` in `backend/.env` (default: `gps.fleetpulse.com.au`). Legacy `{{PUBLIC_URL}}`, `{{PUBLIC_HOST}}`, and `{{PUBLIC_IP}}` placeholders have been removed.

## 3. Onboarding & Install Cards

- **`/pair-device`:** Pulls live `/api/protocols` and `/api/device-models`, displays exact `PROD` & `DEV` endpoints, filters hardware models by selected protocol, warns honestly on `UNVERIFIED_ON_BENCH` / `SUPPLY_UNCONFIRMED` / `END_OF_LIFE`, and polls `POST /api/onboarding/verify-device` every 5 seconds for first-packet detection.
- **`/device-compatibility`:** Live registry explorer with dynamic manufacturer/protocol filters, `AU Band 28 only` toggle, `NATIVE`/`BRIDGE` badges, endpoint `host:port (TRANSPORT)`, SMS reference commands, and lifecycle warnings.
- **PDF & QR Install Cards:** `DeviceOnboardingService.generateConfigCardPdf()` and `VehiclesController.generateQr()` resolve `host`, `port`, `transport`, `wiringDiagram`, `smsTemplates`, and `verificationNote` dynamically from `ProtocolFamily` / `IngestionEndpoint` / `GpsDeviceModel` — never embedding raw APN passwords.
