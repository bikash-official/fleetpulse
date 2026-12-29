# FleetPulse — Enterprise Architecture Assessment

**Repository:** `https://github.com/bikash-official/fleetpulse.git`  
**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d` (Phase 3C Batches 1–3 uncommitted; Batch 4 design doc untracked)  
**Assessment Mode:** Read-only code, database, infrastructure, and standards audit. **No source code, schema, migrations, `fleetdb`, or infrastructure modified.**

---

## 1. Executive Verdict

FleetPulse already has an impressive functional foundation (**58 NestJS backend modules**, **101 Next.js SaaS routes**, **7 marketing routes**, **113 tables in `fleetdb`**, native TCP/HTTP decoders for Teltonika, Concox GT06, JT/T 808, and OsmAnd, plus initial multi-tenant scaffolding from Phases 1–3C).

However, **FleetPulse is NOT yet production-ready as an enterprise multi-tenant SaaS.** Application-wide tenant isolation, billing separation, reseller privilege boundaries, automated custom-domain TLS, high-availability infrastructure, database RLS coverage, and observability remain incomplete.

### At-a-Glance Verified State (Measured Directly)

| Dimension | Verified Current State | Production Enterprise Target | Gap Severity |
|---|---|---|---|
| **Backend Modules (`backend/src`)** | `58` modules: `17` Verified (`direct=0`), `8` Partially verified, `27` Not wired (`ctx=0`), `6` Not applicable | `100%` of tenant modules wired through `withTenantContext` + RBAC + RLS | **CRITICAL** |
| **PostgreSQL RLS (`fleetdb`)** | `113` base tables, **`0` RLS tables**, **`0` `fp_*` grants**, `17` migration rows (`15` finished), `0/6` Phase 2 quota columns | `FORCE RLS` on all tenant & billing tables, `fp_app_runtime` (`NOBYPASSRLS`) | **CRITICAL** |
| **PostgreSQL RLS (`fleetpulse_phase2_disposable`)** | `117` base tables, **`7` `FORCE RLS` tables (`19` policies)**, `6/6` quota columns, `16` Batch 3 tables still `relrowsecurity=false` | Expand `FORCE RLS` across remaining ~90+ tenant-scoped tables | **CRITICAL** |
| **Baseline Fleet (`fleetdb`)** | `1` active tenant, `1` active reseller (`18%`), `957` vehicles, `959` GPS devices, `1,238` positions, `0` outbox, `6` `INV-AU-*` invoices, `0` Stripe customers/subs | Preserve exact `957` baseline; apply `maxVehicles=5000` backfill prior to quota enforcement | **HIGH** |
| **Identity & Sessions** | Phase 3B committed (`984da5d`): `UserMembership`, `UserInvitation`, session rotation, MFA, isolated `PlatformAdminService` pool | Extend to `BillingAccountMember`, wire WS `disconnectSession()`, reject `sid`-less JWTs | **MEDIUM** |
| **Reseller Isolation** | **`roles.ts:53-57` grants `RESELLER` `VIEW_FLEET` + `VIEW_REPORTS`**; `admin.module.ts:103-118` matches reseller by `contactEmail` | Strip operational permissions; separate `BillingAccount` / `BillingAccountMember` | **CRITICAL** |
| **Billing & Stripe** | Single-tenant `tenants.stripeCustomerId` / `stripeSubscriptionId`; `rawBody: true` missing (`main.ts:8`); fail-open plan defaults (`billing.service.ts:67,233,369`) | Dual-model `BillingAccount` (Independent + Consolidated Reseller) + raw-body HMAC + atomic webhook ledger | **HIGH** |
| **GPS / IoT Scaling** | Native TCP decoders (5027/5023/5015/5055) + `telemetry_outbox` + Redis lock; `positions` is unpartitioned heap; `dualstack-gps-nlb.tf` single-AZ & disabled | Partitioned/TimescaleDB hypertable, PgBouncer transaction mode, multi-AZ NLB, load-tested to target tier | **HIGH** |
| **Branded Domains & TLS** | `HostGuardMiddleware` + Next.js `proxy.ts` handle platform hosts (`tracking.*`, `admin.*`, `support.*`, `api.*`); static nginx certs | Dynamic verified custom-domain lookup + automated per-domain ACME/TLS lifecycle | **HIGH** |
| **HA & Operations** | `main.tf`: single-AZ EC2 `t4g.large`, single-AZ RDS `db.t4g.medium`, 1-node Redis `cache.t4g.small`; `@nestjs/observe` placeholder keys; daily `pg_dump` script | Multi-AZ RDS + Redis, PgBouncer, OTel + metrics + alerts, verified PITR/restore drills | **HIGH** |

---

## 2. Classification: What Exists, Incomplete, Insecure, Mocked, Missing

### 2.1 What FleetPulse Already Does (Reusable Foundation)
- **Rich Fleet Domain:** `101` Next.js App Router pages, `58` NestJS modules covering vehicles, live tracking workspace, trips, geofences, alerts, fuel (reference module), maintenance/work orders, tyres, ELD/eLog, DVIR, BMS, OBD, temperature, RFID, CRM, documents, expenses, reports, SIM management, and device onboarding.
- **Native GPS Gateway:** Pure-TypeScript adapters for Teltonika Codec 8/8E (`5027`), Concox GT06 (`5023`), JT/T 808-2013/2019 (`5015`), and OsmAnd HTTP (`5055`), with `telemetry_outbox` transactional persistence and `dedupeKey` uniqueness (`schema.prisma:2215`).
- **Multi-Company Auth Core (Phase 3B, `984da5d`):** `UserMembership`, `UserInvitation`, refresh-token rotation + replay revocation, MFA with AES-256-GCM secrets, `JwtAuthGuard` default-deny, `PlatformAdminService` isolated DB pool.
- **Partial Tenant Context Wiring (Phases 3A + 3C Batches 1–3):** `17` modules now have `direct=0` unwrapped calls (including `reports`, `security`, `telemetry`, `sim`, `sim-management`, `integrations`, `developer`, `crm`, `drivers`, `fuel-cards`, `trips`), and `vehicles` dropped from `direct=77` to `2` global catalog reads.
- **Host Hardening Basics:** `HostGuardMiddleware` (`host-guard.middleware.ts`), `proxy.ts` (`421` unknown hosts, `/traccar` block, open-redirect sanitizer), `nginx.conf` security headers.
- **Automated Verification:** `34/34` `vitest` files (`128/128` tests), `oxlint` `0/0`, `nest build` `0`, `gitleaks` `0` leaks on Batch 3 files, disposable PostgreSQL suites (`B3: 9/9`, `B2: 10/10`, `B1: 10/10`, `3B: 9/9`, `3A: 13/14` expected `T12` `42501`).

### 2.2 What Is Incomplete
- **27 `Not wired` modules** (`settings=61`, `fuel=53`, `enterprise=41`, `admin=39`, `video-telematics=26`, `dashboard=21`, `cargo-safety=18`, `work-orders=16`, `charts=15`, `analytics-plus=14`, plus 17 secondary modules).
- **8 `Partially verified` modules** (`alerts`, `auth`, `billing`, `device-onboarding`, `device-status`, `gateway`, `realtime`, `vehicles`).
- **RLS Coverage:** Only `7` of `117` tables in `fleetpulse_phase2_disposable` have `FORCE RLS`; `0` in `fleetdb`.
- **Billing Schema & Control Plane:** No `BillingAccount` tables exist in code/DB yet; Phase 2 quota columns (`6/6` in disposable) are missing (`0/6`) in `fleetdb`.
- **Infrastructure (`deploy/terraform`):** `dualstack-gps-nlb.tf` has no `aws_lb_target_group_attachment` resources, `enable_dualstack_nlb = false`, and `main.tf` is single-AZ. `docker-compose.prod.yml` omits `STRIPE_WEBHOOK_SECRET`, `PLATFORM_ADMIN_DATABASE_URL`, and Redis auth.
- **Duplicate/Overlapping Code & Routes:**
  - Backend: `tier2.module.ts:31` exposes `@Controller('api/video')` alongside `video-telematics.module.ts`; `tier3.module.ts` overlaps `settings`/`reports`/`device-onboarding`.
  - Frontend: `/video` vs `/video-telematics`, `/sim` vs `/sim-cards` vs `/sim-management`, `/parts` vs `/parts-inventory`, `/devices` vs `/device-health`.

### 2.3 What Is Insecure (Documented — Stop Affected Rollout Until Fixed)
1. **Unwrapped multi-tenant modules (`27` Not wired + `8` Partial) + `0` RLS in `fleetdb`:** A single missing `where: { tenantId }` exposes cross-tenant records.
2. **Reseller over-privilege (`roles.ts:53-57`) + email matching (`admin.module.ts:103-118`):** `RESELLER` holds `VIEW_FLEET` and `VIEW_REPORTS`; violates payment ≠ operational access.
3. **Transitional `tenants` 8-column `UPDATE` grant without `tenants` RLS** in disposable DB (security + billing entitlement columns exposed if any query runs unwrapped).
4. **Stripe webhook verification & defaults:** Missing `rawBody: true` (`main.ts:8`); `JSON.stringify(event)` signature check (`billing.service.ts:314`); fail-open `PLAN-ENTERPRISE`/`PLAN-BUSINESS` defaults (`:67,233,369`); missing billing RBAC on `billing.controller.ts`; non-atomic `invoice.payment_failed` dedupe (`audit_logs` TOCTOU).
5. **WS & OTP residuals:** `AuthService`/`SecurityController` do not call `PositionsWsService.disconnectSession()` yet (5s broadcast re-check delay); `sid`-less JWTs still accepted on WS handshake; Redis-less OTP fallback does not destroy key on wrong guess (`telemetry-engine.service.ts:752`).
6. **Nginx CSP (`deploy/nginx.conf:82`):** Permits `'unsafe-inline' 'unsafe-eval'` in `script-src`.

### 2.4 What Is Only Mocked
- **Carriers (`carrier-integration.module.ts` & `sim.module.ts`):** `17` mock markers; `createCarrier()` forces `apiMode: 'MOCK'`, `requestSimLocation()` returns simulated `~850m` cell-tower location.
- **Notifications (`notifications.service.ts`):** `25` mock markers (Twilio AU, MSG91 IN, Resend/SES email fall back to mock logging when env keys absent).
- **Payments (`payment-adapters.ts`):** `StripeAuProvider`, `EsewaNepalProvider`, `KhaltiNepalProvider`, `RazorpayIndiaProvider` fall back to mock sessions when provider secrets unset.
- **SSO (`enterprise/tier3.module.ts:59,69`):** Hardcoded `idp.example.com` redirect placeholder unless `SSO_LIVE_ENABLED=true`.
- **Cloud Downloads / Alerts / Telemetry Bridge:** `mock-data` module (`9` direct calls) & `seed` (`64` direct calls) remain wired inside `AppModule` (must be disabled or excluded in production builds).
- **Hardware certification:** Physical Australian GPS tracker pilot has **not** been executed in this session; Naturelink NL01/NL02 remain `UNVERIFIED_ON_BENCH`.

### 2.5 What Is Not Implemented
- `BillingAccount`, `BillingAccountMember`, `BillingAccountTenant`, `BillingSubscription`, `BillingSubscriptionAllocation`, `BillingInvoice`, `BillingInvoiceAllocation`, `BillingWebhookEvent` (design only in [PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md)).
- Automated per-customer custom-domain DNS verification + ACME/TLS provisioning & renewal.
- PgBouncer transaction-mode connection pooling.
- Time-series partitioning / TimescaleDB hypertables + S3 cold archival for `positions`.
- Distributed tracing/metrics/alerting stack (OpenTelemetry, Prometheus/Grafana or CloudWatch dashboards, Sentry).
- Automated tenant data export (GDPR/AU Privacy Act offboarding) and verified PITR restore drill.
- Dedicated enterprise silo/stamp automation.

### 2.6 What Must Be Redesigned vs Reused
- **Redesign:** `RESELLER` RBAC & `admin.module.ts` tenant lookup; billing ownership & Stripe webhook pipeline; `positions` storage engine for >10k devices; custom-domain TLS termination (away from static Nginx PEM); single-AZ Terraform topology; `OBSERVE_*` placeholder observability wiring.
- **Reuse:** `PrismaService.withTenantContext()` (`is_local=true`), Phase 3B `UserMembership`/`UserInvitation`/MFA/session-rotation framework, `PlatformAdminService` isolated pool pattern, native Teltonika/GT06/JT808/OsmAnd adapters + `telemetry_outbox`, `secret-box.ts` (`enc:v1:` AES-256-GCM + `sanitizeCsvCell`), `ssrf-guard.ts`, `HostGuardMiddleware` + `proxy.ts`, existing `Reseller` & `Invoice` (`tenantId NOT NULL`) tables, and `fleet-platform/frontend` UI shell.

---

## 3. Authoritative Standards Applied

- **AWS Well-Architected SaaS Lens** — Control Plane vs Application Plane separation; Pool / Bridge / Silo tenancy models; tenant-scoped identity & ABAC/DB isolation boundaries (`docs.aws.amazon.com`).
- **Microsoft Azure Architecture Center (Multitenant SaaS)** — Centralized tenant catalog, control-plane lifecycle orchestration, and **Deployment Stamps** scale-unit pattern for blast-radius containment (`learn.microsoft.com`).
- **Stripe Billing & Webhooks Documentation** — Raw-body HMAC verification, `event.id` unique-constraint idempotency, order-agnostic/out-of-order handling, fast `2xx` ack + async queue for heavy Connect/ledger work (`docs.stripe.com`).
- **PostgreSQL RLS + PgBouncer Transaction Pooling + TimescaleDB** — `ENABLE` + `FORCE ROW LEVEL SECURITY`, non-superuser `NOBYPASSRLS` runtime role, transaction-local `set_config(..., true)` inside explicit transactions to prevent cross-tenant GUC leaks across pooled connections, composite `(tenant_id, time DESC)` indexes.
