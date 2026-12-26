# FleetPulse Troubleshooting Guide

## 1. Device Shows `NEVER_CONNECTED`
- Verify SIM card status is `ACTIVE` in `/sim-management` and has data allowance remaining.
- Confirm APN matches the carrier (`telstra.m2m`, `yesinternet`, `live.vodafone.com`, `iot.1nce.net`).
- Confirm tracker points to a **static public IP/DNS** (not `localhost` and not an expired quick-tunnel).
- Verify TCP port (`5027` Teltonika, `5023` Concox, `5055` OsmAnd) is open in cloud firewall/security group.

## 2. Device Shows `STALE` or `GPS_UNAVAILABLE`
- Cellular heartbeat is arriving (`lastCommunicationAt` fresh), but GNSS fix is old or missing.
- Move the vehicle outdoors with clear sky view (metal roofs and underground garages block satellites).
- Inspect antenna orientation (skyward side up, away from dash steel frames).

## 3. `PositionPollerService` Returns HTTP 401
- Ensure `TELEMETRY_ENGINE_USER` and `TELEMETRY_ENGINE_PASSWORD` in `backend/.env` match the admin credentials inside `fleetpulse-telemetry-engine` (`:8082`).

## 4. SIM Management Actions Show `MOCK`
- Live carrier M2M APIs require provisioned enterprise keys (`TELSTRA_IOT_API_KEY`, `OPTUS_IOT_API_KEY`, `VODAFONE_IOT_API_KEY`, `ONCE_IOT_API_KEY`). Until then, actions safely update local DB state and return `mode: "MOCK"`.
