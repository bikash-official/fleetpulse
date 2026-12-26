# Outbox Replay & BullMQ Certification (Phase 11)

## 1. Retained Custom `jobId` Hazard — Fixed
BullMQ silently ignores `queue.add('evaluate', job, { jobId: 'outbox-<id>' })` when a job with the same custom ID is retained in `failed` or `completed` state (`removeOnFail: 20` / `removeOnComplete: 50`).
- **Fix Applied (`backend/src/alerts/alerts.service.ts`):**
  - Before `queue.add`, checks `this.queue.getJob(job.jobId)`.
  - If `state === 'failed' || state === 'completed'`, removes the retained terminal job before re-enqueueing so explicit replays execute reliably.
  - If `state` is `active`/`waiting`/`delayed`, skips duplicate enqueue cleanly.

## 2. Hardened Replay Admin Endpoint (`POST /api/gateway/outbox/replay-failed`)
- **Role Scope:** `@Roles('SUPER_ADMIN', 'OWNER', 'ADMIN')` under global `JwtAuthGuard`.
- **Rate Limit:** `@Throttle({ default: { limit: 10, ttl: 60_000 } })`.
- **Bounded Batch:** `limit` clamped strictly to `1..100` (default `50`) — prevents accidental unlimited backlog replay.
- **Concurrency Safety:** Redis mutex `fleetpulse:lock:outbox-replay:<tenantId>` (`SET NX EX 15` + Lua release) blocks simultaneous replays.
- **Tenant Isolation:** Scoped strictly by `@TenantId()` on both `telemetryOutbox.findMany` and `updateMany`.
- **Auditability:** Records `AuditLog` (`OUTBOX_FAILED_REPLAYED`, `replayedCount`, `limit`, `userEmail`).

## 3. Automated Test Evidence (`phase11-replay-and-security.spec.ts`)
- Retained `failed` job `outbox-evt-99` removed & re-enqueued cleanly.
- Active job `outbox-evt-100` skipped without duplicate enqueue.
- `replayFailed(..., 99999)` clamped to `limit: 100`, concurrent lock returned `skippedByLock: true`, `AuditLog` written.
