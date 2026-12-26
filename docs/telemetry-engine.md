# FleetPulse Telemetry Engine (`TelemetryModule`)

FleetPulse implements a protocol-agnostic GPS ingestion architecture supporting **200+ hardware device protocols** alongside the native **FleetPulse Location Protocol (HTTP `:5055`)**.

## Internal Service Interfaces
- `TelemetryEngineService` — Authenticated REST adapter communicating with the internal telemetry engine core (never exposed publicly; internal network only).
- `TelemetryEngineController` — Tenant-scoped endpoints:
  - `GET /api/telemetry/health`
  - `GET /api/telemetry/devices`
  - `GET /api/telemetry/positions`
  - `GET /api/telemetry/routes?deviceId&from&to`
  - `POST /api/telemetry/commands` (`engineStop`, `engineResume`, `DOOR_LOCK`, `DOOR_UNLOCK`, `setInterval`, `positionSingle`)
  - `GET /api/telemetry/commands` & `GET /api/telemetry/device-health`
- `PositionPollerService` — Polls active engine positions every 5 seconds, updates PostgreSQL, evaluates alert rules, and broadcasts WebSocket frames.

## Hardware Provisioning Ports
| Protocol | Port | Transport | Notes |
|---|---|---|---|
| Teltonika FMB920 | `5027` | TCP | Primary AU fleet tracker (`iot.1nce.net` APN) |
| Concox / Jimi JM-LL01 | `5023` | TCP | Backup tracker |
| Queclink GV Series | `5004` | TCP | Heavy rigid & asset option |
| FleetPulse Location Protocol | `5055` | HTTP | Mobile apps & synthetic testing |
