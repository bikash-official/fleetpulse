# FleetPulse — Telemetry Outbox Reliability Report (Phase 10)

## 1. End-to-End At-Least-Once Guarantee
`GPS Packet → Reliability Guard → prisma.$transaction([Position.create, TelemetryOutbox.upsert(dedupeKey)]) → OutboxWorkerService (Redis SET NX EX mutex) → GeofenceEvent → AlertsService (deterministic BullMQ jobId: outbox-<id>) → PositionsWsService (ephemeral live fan-out)`

- **Idempotency:** `telemetry_outbox.dedupeKey` unique index prevents duplicate outbox rows; deterministic BullMQ `jobId` prevents duplicate alert jobs during retries.
- **Recovery & Observability:**
  - `GET /api/gateway/outbox/stats` — returns `PENDING` / `PROCESSED` / `FAILED` counts per tenant.
  - `POST /api/gateway/outbox/replay-failed` (`@Roles('SUPER_ADMIN','OWNER','ADMIN')`) — resets dead-lettered rows cleanly to `PENDING` with `attempts=0`.
- **WebSocket Contract:** Treated explicitly as ephemeral delivery; reconnecting clients rehydrate from persisted latest `vehicles` + `positions` DB state.
- **Verified Failure-Injection Scenarios (`phase10-validation.spec.ts` + `phase9-auth-outbox.spec.ts`):**
  1. Redis lock contention across replicas (`skippedByLock: true`).
  2. Transient failure after BullMQ enqueue (WebSocket pub/sub down) leaves event `PENDING` with deterministic `jobId: "outbox-evt-100"`.
  3. 5-attempt exhaustion transitions row to `FAILED` dead-letter status.
  4. Manual `replayFailed` resets dead-letter rows cleanly.
  5. Note: Exactly-once side-effect delivery across external notifications is **not** claimed; consumers are at-least-once + idempotent.
