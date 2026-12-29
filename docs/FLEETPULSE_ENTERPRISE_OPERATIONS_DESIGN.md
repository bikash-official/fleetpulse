# FleetPulse — Enterprise Operations, Observability & DR Design

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Honesty Rule:** All SLOs, RTO/RPO targets, and drill schedules below are **proposed production targets** — **NOT** currently achieved metrics. Zero production readiness is claimed without executed drills and live telemetry evidence.

---

## 1. Current Operational State Audit (Verified in Source)

| Operational Pillar | Current State (Verified) | Gap / Risk |
|---|---|---|
| **Centralized Logs** | NestJS `Logger` stdout + `RequestIdMiddleware` (`requestId` header); basic `HttpExceptionFilter` | No structured JSON log shipper (CloudWatch Logs / Loki / Datadog) configured in `main.tf` / `docker-compose.prod.yml`; ensure IMEIs/emails/tokens stay masked in logs |
| **Metrics & Tracing** | `@nestjs/observe` wired with placeholder `'YOUR_APP_KEY'` / `'YOUR_APP_SECRET'` ([app.module.ts:75-78](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/app.module.ts#L75-L78)); **no** OTel SDK / Prometheus endpoint in `backend/package.json` | Zero live latency histograms, DB pool saturation, gateway frame metrics, or distributed trace propagation across API → outbox → BullMQ → WS |
| **Error Monitoring** | None wired (no Sentry/Bugsnag/CloudWatch error metric filter) | Unhandled crashes/spikes invisible until users report them |
| **HA Infrastructure** | `main.tf`: **single-AZ** EC2 `t4g.large`, **single-AZ** RDS `db.t4g.medium`, **1-node** ElastiCache `cache.t4g.small` | Single AZ outage or instance crash = full downtime! |
| **Database Backups** | RDS `backup_retention_period = 7` (`main.tf:215`) + manual [backup-restore.sh](file:///c:/Users/yadav/Downloads/TrackingSoftware/deploy/backup-restore.sh) (`pg_dump | gzip | aws s3 cp --sse AES256`) | Script defaults to bucket without `account_id` suffix (drift vs `main.tf:242`!); **no** automated checksum validation, **no** Object Lock immutability, **no** scheduled restore drill |
| **Deploy & Prod Env** | [docker-compose.prod.yml](file:///c:/Users/yadav/Downloads/TrackingSoftware/deploy/docker-compose.prod.yml) | Missing `STRIPE_WEBHOOK_SECRET`, `PLATFORM_ADMIN_DATABASE_URL`, `REDIS_AUTH_TOKEN`, `AWS_S3_BUCKET`, SMTP vars, and PgBouncer sidecar |
| **CI/CD & Scanning** | `.github/workflows/ci.yml` + `gitleaks` run locally (`0` leaks on Batch 3) | Add automated Trivy/container scan, `npm audit`/Dependabot gate, SBOM, Prisma migration dry-run against fresh PG, and staging smoke tests |
| **Data Retention & Offboarding** | `tenants.auditRetentionDays` (default `2555d` = 7y AU compliance) | No automated archival/purge job for `positions`, `device_error_logs`, `email_logs`, or full-tenant export/erasure workflow |

---

## 2. Target Observability Stack & Tenant Metering

1. **Structured Logging:** Replace plain NestJS text output in prod with JSON logs carrying `{ ts, level, service, stampId, requestId, tenantId, billingAccountId, userId, sidHash, route, status, durationMs }` — redacting `Authorization`, `cookie`, `password`, `otpCode`, `apnPassword`, raw `IMEI` (tail 4 only), and `stripe-signature`. Ship to CloudWatch Logs / OpenSearch / Grafana Loki with 90-day hot / 1-year S3 archive.
2. **Metrics (OpenTelemetry → Prometheus/Grafana or CloudWatch):**
   - **API / Auth:** RPS, error rate (4xx/5xx/421/429), p50/p95/p99 latency, failed logins, MFA failures, refresh-token replay revocations.
   - **GPS Gateway:** Active TCP sockets per protocol (`5027/5023/5015/5055`), packets/sec, parse/CRC error rate, unknown-IMEI drops, ack latency p99, `telemetry_outbox` `PENDING` age & `FAILED` dead-letter count.
   - **Database / Redis:** PgBouncer wait time & active/idle pool utilization, RDS CPU/IOPS/free storage/replication lag, PostgreSQL `42501` RLS denial counter (zero unexpected spikes!), Redis memory/evictions/lock contention.
   - **Billing:** Webhook lag, `PROCESSING` stuck >60s, `FAILED` event count, `IGNORED` out-of-order count, daily Stripe reconciliation variance.
   - **WS:** Connected clients, unique tenants, broadcast drop/backpressure count, `4401` revocation disconnects.
3. **Distributed Tracing:** Add `@opentelemetry/sdk-node` + W3C `traceparent` propagation from HTTP/WS/GPS ingress → `telemetry_outbox` → BullMQ worker (`10%` normal sampling, `100%` on errors/`>=1s` slow requests/webhooks).
4. **Error Monitoring:** Wire Sentry (or CloudWatch + Slack/PagerDuty) with `tenantId` tag and strict PII scrubbing (`beforeSend`).
5. **Tenant-Level Usage Metering (Non-Blocking):** Track nightly + streaming counters per `tenantId`: active vehicles, active GPS devices, active users, API requests/min, S3 bytes, positions ingested, SMS/email sent — powering quota warnings, billing reconciliation, and noisy-neighbor detection.

---

## 3. Proposed Service Level Objectives (SLOs — Targets, Not Achieved Claims)

| Surface | Availability Target | Latency / Freshness Target | Error Budget (30d) |
|---|---|---|---|
| **Core SaaS API (`/api/*`)** | `99.9%` (pilot) → `99.95%` (enterprise) | p95 `< 300 ms`, p99 `< 800 ms` | `43.2 min` (`99.9%`) |
| **GPS Ingestion (TCP/UDP NLB)** | `99.95%` | ACK p99 `< 250 ms` | `21.6 min` |
| **Live Tracking Broadcast (`/ws/positions`)** | `99.9%` | Ingest-to-socket p99 `< 2 s` | `43.2 min` |
| **Billing Webhook Processing** | `99.9%` (Stripe retries 3d) | Ack p99 `< 1 s`, commit `< 10 s` | `43.2 min` |

---

## 4. Backup, Restore, DR, Migration Safety & Incident Management

- **Target RPO / RTO (Multi-AZ Production):**
  - **RPO:** **`≤ 5 minutes`** (RDS Automated Backups + continuous WAL archiving / Point-in-Time Recovery across Multi-AZ).
  - **RTO:** **`≤ 30 minutes`** (RDS Multi-AZ automatic failover ~1–2 min for AZ loss; full snapshot/PITR restore to new instance + DNS/pool cutover ≤ 30 min; regional DR standby optional for sovereign enterprise add-on!).
- **Immutable Backups:** Fix `backup-restore.sh` bucket name mismatch (`account_id` suffix), add SHA-256 manifest + S3 Object Lock (Governance/Compliance mode, 35-day daily / 1-year monthly), **cross-region S3 replication** (`ap-southeast-2` → `ap-southeast-4` Melbourne for AU residency!).
- **Mandatory Quarterly Restore Drill:** Spin up an isolated temporary RDS/container, restore latest snapshot/dump, run `SELECT count(*)`, RLS policy check, and smoke API query; log drill duration (`RTO`), timestamp, and operator sign-off into the Control Plane DR status screen.
- **Database Migration Safety (Expand-and-Contract):**
  1. Never run destructive `DROP`/`RENAME` in the same deploy as code that reads old columns.
  2. Test every migration + `down.sql` on a fresh disposable copy of anonymized prod schema first.
  3. Set `lock_timeout = '5s'` and `statement_timeout = '60s'`; build indexes with `CREATE INDEX CONCURRENTLY`.
  4. Take an explicit RDS snapshot before every production migration; pair every release with a rollback image tag.
- **Secrets Rotation:** Store all runtime secrets in AWS Secrets Manager (`DATABASE_URL`, `PLATFORM_ADMIN_DATABASE_URL`, `BILLING_WORKER_DATABASE_URL`, `JWT_SECRET` w/ dual-`kid` grace window, `DATA_ENCRYPTION_KEY` w/ versioned `enc:v1:`/`enc:v2:` envelope re-encryption job, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GATEWAY_OSMAND_TOKEN`). Rotate on 90-day schedule (immediately upon suspected exposure).
- **Security Scanning & Audit Trails:** Automate `gitleaks` (PR blocker), `npm audit` / Dependabot, container image scanning (Trivy), SAST (`oxlint` + Semgrep/CodeQL), and annual external penetration test before enterprise SLA commitments.
- **Customer Export & Offboarding (AU Privacy Act / GDPR):** Async export bundle (`JSON`/`CSV` + S3 docs manifest) → 30-day reversible soft-deactivation → hard purge of operational/PII tables while preserving legally mandated 7-year AU GST tax invoices and anonymized audit hashes; issue written deletion certificate.
- **Incident Response:** Defined `SEV-1` (`<15m` ack, status page update, post-mortem within 48h), `SEV-2` (`<1h` ack), kill-switch runbooks (freeze tenant, rotate JWT keys, pause Stripe webhooks, shed unknown-IMEI flood, flip `bridge` vs `native`).
