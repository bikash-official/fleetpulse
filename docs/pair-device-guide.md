# Pair Device Wizard Guide

The **Pair Device** flow (`/pair-device`) connects a physical GPS tracker and optional IoT SIM card to a vehicle in one atomic transaction, then polls FleetPulse for the first live heartbeat.

## 5-Step Flow

1. **Select Vehicle** — Choose an existing tenant vehicle from the fleet list.
2. **Enter Tracker Details** — Supply the 15-digit **IMEI**, select **protocol** (`teltonika`, `concox`, `gt06`, `osmand`, `queclink`, `calamp`, `ruptela`), optional port override, and hardware model.
3. **Optional SIM Binding** — Attach an inventory SIM ICCID (activated automatically when bound).
4. **Atomic Pair & Server Endpoint** — Calls `POST /api/vehicles/:id/pair-device`, which:
   - Rejects malformed IMEIs with `400 Bad Request`.
   - Rejects IMEIs already paired to another vehicle in the same tenant with `409 Conflict`.
   - Unlinks any previous device on the target vehicle, upserts the `GpsDevice`, binds the `SimCard`, sets `installationDate` if missing, and writes `DEVICE_PAIRED` to `audit_logs`.
   - Returns the installer **Server Address**, **TCP/UDP port**, and a **masked QR code** (never raw IMEI or credentials).
5. **Live Verification Ping** — Polls `/api/onboarding/verify` every 5 seconds with an animated status radar until telemetry arrives (or shows honest waiting guidance if no physical device is connected).

## Protocol Port Reference (`ServerAddressService`)

| Protocol | Production TCP/UDP Port | Local Native Dev Port | Mode |
|---|---|---|---|
| `teltonika` | `5027` | `6027` | Native FleetPulse gateway |
| `concox` / `gt06` | `5023` | `6023` | Native FleetPulse gateway |
| `osmand` | `5055` | `3011` | Native HTTP ingest |
| `queclink` | `5004` | — | Legacy bridge (verify listener) |
| `calamp` | `5082` | — | Legacy bridge (verify listener) |
| `ruptela` | `5046` | — | Legacy bridge (verify listener) |

The public host defaults to `gps.fleetpulse.com.au` and is configurable via `PUBLIC_TELEMETRY_HOST` and optional `PUBLIC_TELEMETRY_IPV6`.

> **Hardware Honesty Notice:** Physical GPS tracker pairing over Australian LTE-M/NB2 cellular networks and IPv6 endpoints remains **UNVERIFIED** until field commissioning tests are executed with physical hardware and an active AU IoT SIM.
