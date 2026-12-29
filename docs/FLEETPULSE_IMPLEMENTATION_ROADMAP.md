# FleetPulse — Dependency-Aware Implementation Roadmap

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Execution Principle:** Small, auditable, reversible batches. **Every database migration, Terraform apply, DNS change, or live Stripe integration requires separate explicit owner approval.**

---

## Phase Reordering Note (Dependency Justification)

The proposed sequence is largely sound, with **one explicit ordering refinement**:
- **Move the `RESELLER` RBAC remediation (`roles.ts`), `dashboard`, `fuel`, `settings`, `admin` pool separation, `seed`/`mock-data` prod locks, and `main.ts rawBody` + WS `disconnectSession()` into Phase 3C Batch 4 BEFORE Phase 3D RLS cutover** — because turning on `FORCE RLS` across `fleetdb` while `settings` (`dir=61`), `fuel` (`dir=53`), `dashboard` (`dir=21`), and `admin` (`dir=39`) remain unwrapped would break core workflows immediately!
- **Split Phase 5 Billing** so the **database schema expansion (`BillingAccount` tables)** lands inside or directly after **Phase 3D** (same migration review window alongside Phase 2 quota columns + `maxVehicles = 5000` backfill on `fleetdb`!), avoiding two overlapping `tenants` migrations.

```mermaid
flowchart LR
  B4["3C-B4: Critical App Fixes (RESELLER, dashboard, fuel, settings, admin, rawBody, WS/OTP)"] --> CON["3C-Consol: Remaining 23 P2 modules + dedupe tier2/routes"]
  CON --> P3D["3D: DB RLS Expansion + Quota Backfill + PgBouncer (disposable -> fleetdb)"]
  P3D --> P5["5: BillingAccount Dual-Model + Stripe Raw Webhooks + Reseller Commission"]
  P3D --> P4["4: Control Plane Console + Lifecycle + Domains/TLS Automation"]
  P4 --> P6["6: GPS Partitioning/Scaling + Physical AU Hardware Pilot + Downlinks"]
  P5 --> P7["7: Live Integrations (Xero/MYOB/Fuel Cards/Tolls/Carrier APIs)"]
  P6 --> P8["8: Multi-AZ HA, OTel, Alerts, Immutable Backups & DR Drills"]
  P7 --> P8
  P8 --> P9["9: External Pentest, Load Test, SOC2/AU Readiness & Controlled Rollout"]
```

---

## Phase-by-Phase Execution Plan

### Phase 3C Batch 4 — Critical Application Isolation & Security Fixes *(NEXT RECOMMENDED)*
- **Sub-batches:**
  - `B4a`: Strip `VIEW_FLEET`/`VIEW_REPORTS` from `RESELLER` in `roles.ts`; replace `contactEmail` lookup in `admin.module.ts`; migrate `admin.module.ts` (`dir=39`) onto `fp_platform_admin_login`; hard-disable `seed`/`mock-data` in prod.
  - `B4b`: Wrap `dashboard` (`dir=21`, unblocks `vehicles` `status-bar`/`tree`!), `charts` (`dir=15`), and `alerts` REST (`dir=12`).
  - `B4c`: Wrap `fuel` (`dir=53`) and `settings` (`dir=61`, explicit column allowlist — **never** `isActive`/`stripeCustomerId`/`maxVehicles`).
  - `B4d`: Wire `PositionsWsService.disconnectSession()` from `AuthService`/`SecurityController`, reject `sid`-less WS JWTs in strict mode, fix Redis-less OTP mismatch delete (`telemetry-engine.service.ts:752`) + `setJsonNx()` bool check, enable `rawBody: true` in `main.ts`, fix fail-open `planCode` defaults in `billing.service.ts`.
- **Reuse:** `withTenantContext()`, `PlatformAdminService`, `sanitizeCsvCell`, `secret-box`.
- **Files:** `roles.ts`, `admin.module.ts`, `dashboard/*`, `charts/*`, `alerts/*`, `fuel/*`, `settings/*`, `auth.service.ts`, `security.module.ts`, `positions-ws.service.ts`, `telemetry-engine.service.ts`, `main.ts`, `billing.service.ts`, `app.module.ts`.
- **DB Impact:** None (disposable grants only if needed; **0 `fleetdb` changes**).
- **Acceptance:** `nest build 0`, `oxlint 0/0`, `vitest ≥135`, disposable runtime suites green, `RESELLER` receives `403` on fleet/reports, `vehicles` reaches `Verified`.
- **Rollback:** Revert local branch diff; zero DB state altered.
- **Approval Needed:** Approve starting Batch 4 (and decide whether to commit Batches 1–3 as a checkpoint first!).

### Phase 3C Consolidation — Remaining P2 Modules & Duplicate Cleanup
- **Scope:** Wrap remaining ~23 P2 modules (`video-telematics`, `enterprise` `tier1-3`, `cargo-safety`, `work-orders`, `analytics-plus`, `tyres`, `elog`, `assets`, `operations`, `coaching`, `insights`, `yard`, `eld`, `esg`, `bms`, `troubleshooting`, `obd`, `temperature`, `rfid`, `predictive-maintenance`, `notifications`) + remove duplicate `tier2 /api/video` + redirect duplicate frontend routes (`/video`, `/sim`, `/sim-cards`, `/parts`, `/devices`).
- **Acceptance:** **`0` `Not wired` tenant modules**; live scan confirms `direct=0` (or documented global catalog reads only); `gitleaks 0`.
- **Approval Needed:** Confirm deprecation redirects for duplicate frontend routes.

### Phase 3D — Database Isolation Expansion, RLS, Quota Backfill & PgBouncer
- **Sub-batches:**
  - `3D-a`: Apply Phase 2 quota columns (`maxVehicles=5000` backfill) to staging/disposable mirror of `fleetdb` + verify `957 <= 5000`.
  - `3D-b`: Enable & `FORCE ROW LEVEL SECURITY` across **all** tenant-scoped tables (starting with the 16 Batch 3 tables + Batch 1–2 tables + `public.tenants`), replacing transitional 8-column `UPDATE` on `tenants` with narrow `SECURITY DEFINER` RPCs + `fp_scheduler` role (`SKIP LOCKED` outbox).
  - `3D-c`: Deploy PgBouncer (transaction mode `:6432`) and run pool-reuse + concurrent cross-tenant isolation stress suite under `fp_app_runtime`.
- **DB Impact:** **Major additive migration + RLS rollout** (plus `down.sql` tested on disposable DB first!).
- **Rollback:** `down.sql` + revert `DATABASE_URL` from `fp_app_runtime` in staging before cutover.
- **Approval Needed:** Explicit DB migration window + RDS snapshot approval.

### Phase 4 — Centralized SaaS Control Plane & Branded Domain Automation
- **Sub-batches:** `4a` Tenant lifecycle state machine + idempotent onboarding saga + global `plan_catalog` + feature flags; `4b` `tenant_domains` controller, DNS TXT verifier worker, Cloudflare for SaaS automated TLS, dynamic Redis host/WS-origin cache, `/admin/domains` UI; `4c` audited consent-based Support Access + full tenant export/offboarding + DR dashboard.
- **Approval Needed:** Platform domain choice + Cloudflare for SaaS vs ACM decision.

### Phase 5 — Dual-Model Stripe Billing & Reseller Commission
- **Sub-batches:** `5a` Apply approved [PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md) schema (`BillingAccount`, `BillingAccountMember`, `BillingAccountTenant`, `BillingSubscription`, `BillingSubscriptionAllocation`, `BillingInvoice`, `BillingInvoiceAllocation`, `BillingWebhookEvent`) + `fp_billing_worker` role + RLS; `5b` Backfill independent tenant(s) + raw-body Stripe webhook state machine + `B4-01`–`B4-13` disposable test suite; `5c` Consolidated reseller onboarding, self-pay takeover notice, referral commission ledger (`reseller_commission_entries`), daily reconciliation job, Stripe Tax / credit-note handling.
- **Approval Needed:** Explicit schema migration approval + Stripe live/test account sign-off + reseller grace policy (7d recommended).

### Phase 6 — GPS/IoT Scalability, Partitioning & Physical Hardware Pilot
- **Sub-batches:** `6a` Native PostgreSQL monthly range partitioning on `positions` (or managed TimescaleDB) + S3 Parquet archival job + Redis coalescing for `vehicles.lastPosition*`; `6b` Multi-AZ dual-stack NLB completion (`target_group_attachment`, device rate-limiting, unknown-IMEI shedding); `6c` Native downlink command queue (Teltonika/GT06/JT808) + physical AU bench certification (Telstra Band 28 / IPv6 + Naturelink NL01/NL02).
- **Approval Needed:** Hardware/SIM procurement + AWS NLB apply.

### Phase 7 — Live External Integrations
- **Scope:** Real OAuth2 Xero/MYOB accounting sync (encrypted tokens, token refresh), live fuel-card/toll API adapters, real Telstra/1NCE carrier APIs (replacing `MOCK` mode), SES/Twilio/MSG91 live credentials, real SAML/OIDC SSO (`tier3.module.ts` replacing `idp.example.com`).
- **Approval Needed:** Third-party commercial credentials & sandbox agreements.

### Phase 8 — Enterprise Reliability, Multi-AZ HA, Observability & DR
- **Scope:** Multi-AZ RDS + Multi-AZ ElastiCache + ECS/Fargate multi-task API/GW/worker split; fix `docker-compose.prod.yml` missing env vars; replace placeholder `@nestjs/observe` keys with OpenTelemetry + Prometheus/Grafana or CloudWatch + Sentry; Redis-backed `ThrottlerModule`; fix `backup-restore.sh` bucket + S3 Object Lock + cross-region Sydney→Melbourne replication; execute first real restore drill measuring RTO/RPO.
- **Approval Needed:** AWS monthly infrastructure budget sign-off.

### Phase 9 — Security Certification, Load Testing & Controlled Rollout
- **Scope:** Execute `100 → 1,000 → 10,000 → 50,000 → 100,000` device synthetic staging load tests (publish honest measured numbers only!); tighten Nginx CSP (remove `'unsafe-eval'`); automate Trivy/SBOM/Dependabot; external third-party penetration test; AU Privacy Act review; pilot 3–5 real customers before GA.
- **Approval Needed:** External pentest vendor + Go/No-Go launch committee.
