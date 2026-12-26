# FleetPulse — Traccar Integration Status (Phase 10)

- **Decision:** Keep Traccar `6.18.1` **modular and optional** (long-tail 200+ protocol bridge). Native FleetPulse `GatewayModule` operates independently for Teltonika Codec 8/8E, Concox GT06, and OsmAnd HTTP.
- **Observed Live State:**
  - `GET http://localhost:8082/api/server` → **`200 OK`**
  - `GET http://localhost:8082/api/devices` (Basic Auth from `backend/.env`) → **`HTTP 401 Unauthorized`** (`BROKEN` local credential drift; **no passwords logged or exposed**)
- **Root Cause Identified:** `backend/.env` carries duplicate key pairs (`TRACCAR_BASE_URL` / `TRACCAR_USERNAME` / `TRACCAR_PASSWORD` AND `TELEMETRY_ENGINE_URL` / `TELEMETRY_ENGINE_USER` / `TELEMETRY_ENGINE_PASSWORD`), and the H2 admin credentials inside `fleetpulse-telemetry-engine` do not match `TELEMETRY_ENGINE_*`.
- **Disabling Cleanly (Native-Only Mode):** Set `DISABLE_POLLER=true` in `backend/.env` (leaves all native gateway, dashboard, and API routes running without touching Traccar).
- **Retaining Traccar (Test B):** Align Traccar admin credentials or generate a Traccar API token inside `:8082` UI, store in `backend/.env` (`TELEMETRY_ENGINE_PASSWORD` — never commit), confirm `/api/devices` returns `200`, and verify `/api/socket` session-cookie auth if enabling live Traccar WS streaming.
