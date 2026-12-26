# Native Gateway Pilot Readiness (Phase 11)

## 1. Native-Only Startup Verification
Inspected `gateway.module.ts`, `position-poller.service.ts`, and `telemetry-engine.service.ts`:
- `DISABLE_POLLER=true` disables the 5-second Traccar polling interval completely in `PositionPollerService.onModuleInit()`.
- `GATEWAY_ENABLED=true` starts native TCP listeners (`:6027` Teltonika Codec 8/8E, `:6023` Concox GT06) inside `GatewayService.onModuleInit()`.
- **No startup HTTP request to Traccar blocks application boot.**
- All native telemetry writes directly to PostgreSQL (`Position` + `TelemetryOutbox` via `prisma.$transaction`) and flows through `OutboxWorkerService` → `GeofenceEvent` → `AlertsService` → `PositionsWsService` → Live Map.

## 2. Switching Modes Safely (No Device Loss)
| Mode | Env Vars | Use Case |
|---|---|---|
| **Native-Only Pilot** *(Recommended first)* | `DISABLE_POLLER=true`, `GATEWAY_ENABLED=true`, `GATEWAY_TELTONIKA_PORT=6027`, `GATEWAY_CONCOX_PORT=6023` | First physical `FTM927-Q5AB0` / `FMC130-ME3` bench & field test |
| **Hybrid (Native + Traccar Bridge)** | `DISABLE_POLLER=false`, `GATEWAY_ENABLED=true` | Legacy 200+ protocol devices via Traccar (`:5000–5150`) alongside native devices — **never point the same physical IMEI at both simultaneously** |
| **Dashboard/Dev Only** | `DISABLE_POLLER=true`, `GATEWAY_ENABLED=false` | Safe local web dev without binding TCP tracker ports |
