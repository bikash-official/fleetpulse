# FleetPulse — Traccar Integration Status (Phase 2)

- **Decision:** Keep Traccar `6.18.1` (`Apache 2.0`) as the **broad-protocol bridge** for the 12 approved bridge protocols (`jt808`, `h02`, `gl200`, `ruptela`, `meitrack`, `gps103`, `suntech`, `galileo`, `t800x`, `eelink`, `watch`, `calamp`) plus `osmand` (`5055`). Native FleetPulse `GatewayModule` exclusively owns `teltonika` (`5027`/`6027`) and `gt06` (`5023`/`6023`).
- **Observed Live State (2026-12-27):**
  - `GET http://localhost:8082/api/server` → **`200 OK`** (`version: "6.18.1"`, `newServer: false`, `registration: false`).
  - `POST http://localhost:8082/api/session` (credentials from `backend/.env`, **never logged**) → **`200 OK`** (session cookie issued).
  - `GET http://localhost:8082/api/devices` (Cookie & Basic Auth) → **`200 OK`** (`0` devices).
  - Local config mounted from [traccar.dev.xml](../deploy/traccar.dev.xml) (`protocols.enable` excludes `teltonika` `5027` and `gt06` `5023`).
  - Persistent H2 database volume mounted: `fleetpulse_telemetry_data:/opt/traccar/data`.
- **Canonical Ingestion Path (P0 Fixed):**
  - [position-poller.service.ts](../backend/src/realtime/position-poller.service.ts) now routes every bridged position through `GatewayService.persistNormalizedPacket()` with `attributes.source = 'TRACCAR_BRIDGE'`.
  - DB-level atomic dedupe via `telemetry_outbox.dedupeKey` (`deviceId:ts:lat:lon`) inside `prisma.$transaction` prevents duplicate `positions` and duplicate outbox/alert/WS processing across native gateway and Traccar bridge.
- **Security Note:** Replace the weak local default Traccar admin password in `backend/.env` and inside Traccar before exposing any non-local environment. Production AWS deploys switch to PostgreSQL via `traccar.xml` and AWS Secrets Manager.
