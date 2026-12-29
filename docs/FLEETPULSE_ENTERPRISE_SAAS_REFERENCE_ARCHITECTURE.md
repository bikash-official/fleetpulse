# FleetPulse — Enterprise SaaS Reference Architecture

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Scope:** Target pooled-default (with optional bridge/silo upgrade path) multi-tenant reference architecture benchmarked against AWS SaaS Lens, Azure Multitenant Architecture Center, Stripe, and PostgreSQL/TimescaleDB guidance.

---

## 1. Architectural Strategy: Default Pooled, Optional Bridge / Silo

**Recommendation:** Run **Pooled Multi-Tenant** as the default for SME & mid-market fleets (1–1,000+ companies on one shared deployment), with **Bridge** (dedicated DB/schema or dedicated GPS ingestion shard) reserved strictly for paying enterprise contracts with regulatory or noisy-neighbor SLAs, and **Silo** (dedicated deployment stamp / VPC-account) only for sovereign/government contracts whose ACV justifies dedicated ops overhead.

### Pool vs Bridge vs Silo Matrix Across Every Layer

| Layer | Pool (Default — 95%+ of Customers) | Bridge (Enterprise Tier Add-On) | Silo (Regulated / Sovereign Stamp) |
|---|---|---|---|
| **Compute (API / Frontend)** | Shared ECS/EKS/container fleet (stateless horizontal scaling) | Shared API, dedicated worker/GPS ingestion pool for high-rate fleets | Dedicated VPC/account deployment stamp |
| **Database (PostgreSQL)** | Shared RDS Multi-AZ + PgBouncer tx-mode + `FORCE RLS` (`fp_app_runtime`) | Dedicated logical DB or schema per enterprise tenant on shared cluster, or dedicated RDS instance routed by Control Plane catalog | Dedicated RDS Multi-AZ + dedicated KMS CMK |
| **Time-Series Telemetry** | Shared partitioned/TimescaleDB `positions` hypertable with `(tenantId, fixTime DESC)` + RLS | Dedicated hypertable/cluster shard for >10k-device tenants | Dedicated telemetry store |
| **Object Storage (S3)** | Shared bucket with strict `tenantId/` key prefix + presigned URLs + app/IAM session-tag policies | Dedicated prefix with per-tenant KMS key (envelope encryption) | Dedicated S3 bucket + CMK |
| **Messaging (Redis / BullMQ)** | Shared ElastiCache Multi-AZ; tenant-prefixed keys (`fleetpulse:{tid}:*`) & `tenantId`-verified jobs | Dedicated queue concurrency / rate-limiter partition per heavy tenant | Dedicated Redis cluster |
| **Networking / GPS NLB** | Shared dual-stack NLB (`5027/5023/5015/5055`) + shared custom-domain edge proxy | Dedicated Elastic IP/NLB port pool only if firewall allowlisting mandated | Dedicated NLB + PrivateLink / VPN |
| **Control Plane** | **Always shared** (central tenant catalog, onboarding, billing, observability, feature flags) | **Always shared** | **Always shared** (manages stamp registry) |
| **Estimated Cost Impact** | Lowest cost per vehicle (economies of scale) | 3–6x infra cost per tenant (justified only by enterprise ACV) | 10–25x infra cost + higher patching/DR burden |

> **Why NOT default to Silo?** Deploying one app/DB per company multiplies migration drift, patching work, idle DB RAM overhead, and TLS/monitoring complexity by N tenants. Per AWS SaaS Lens and Azure Deployment Stamps guidance, **cell/stamp-based pooling** scales cleanly to thousands of tenants while containing blast radius (e.g., 1 regional stamp = up to 500–1,000 companies or 50,000–100,000 devices).

---

## 2. Three-Plane Target Topology

```mermaid
flowchart TB
  subgraph Edge["Edge & Ingress Plane"]
    CF["CDN / WAF / TLS Edge (Cloudflare SaaS or AWS ALB+ACM)"]
    NLB["Dual-Stack L4 NLB (IPv4+IPv6 TCP/UDP 5027/5023/5015/5055)"]
  end

  subgraph CP["Control Plane (Shared Across All Stamps)"]
    CPA["Platform Admin Console (/admin/* -> admin.domain)"]
    TC["Tenant Catalog (tenants, stamps, domains, quotas, flags)"]
    BIL["Billing Engine (BillingAccount, Stripe raw-body webhooks)"]
    OBS["Observability (OTel, Metrics, Logs, Alerts, Audit)"]
  end

  subgraph AP["Application / Data Plane (Regional Stamp — ap-southeast-2)"]
    WEB["Next.js SaaS Portal (tracking.* + custom verified domains)"]
    API["NestJS API Fleet (stateless, JWT + sid, withTenantContext)"]
    WS["WebSocket Gateway (/ws/positions, Redis pub/sub + sid revoc.)"]
    GW["Native GPS Gateway Fleet (Teltonika/GT06/JT808/OsmAnd)"]
    WK["Workers (BullMQ, Outbox, Reports, Dunning, Status)"]
  end

  subgraph Data["Data & State Tier (Private Subnets, Multi-AZ)"]
    PGB["PgBouncer (Transaction Mode :6432)"]
    PG["RDS PostgreSQL Multi-AZ + PostGIS + Partitioned/TimescaleDB"]
    RD["ElastiCache Redis Multi-AZ (locks, pub/sub, OTP, queues)"]
    S3["S3 (docs, PDFs, exports, cold telemetry Parquet, backups)"]
  end

  CF --> WEB
  CF --> API
  CF --> WS
  CF --> CPA
  NLB --> GW
  CPA --> TC
  CPA --> BIL
  API --> PGB --> PG
  WK --> PGB
  GW --> PGB
  BIL --> PGB
  API --> RD
  WS --> RD
  WK --> RD
  API --> S3
  WK --> S3
  API -.-> OBS
  GW -.-> OBS
  WK -.-> OBS
```

---

## 3. Pattern-by-Pattern Evaluation (Standards vs FleetPulse)

### 3.1 Control Plane vs Application Plane Separation (AWS SaaS Lens / Azure)
- **What it solves:** Prevents admin/provisioning/billing failures from destabilizing live GPS tracking, and stops platform-level credentials from leaking into tenant runtime pods.
- **Why enterprises use it:** Enables centralized onboarding, metering, stamp routing, and strict least-privilege IAM/DB roles across thousands of tenants.
- **How it applies to FleetPulse:** Separate runtime DB pools (`fp_app_runtime`, `fp_billing_worker`, `fp_platform_admin_login`, `fp_scheduler`) and isolate `/api/admin/*` and control-plane UI onto `admin.*` with mandatory MFA + IP allowlisting.
- **Exists today:** `PlatformAdminService` isolated pool (`fp_platform_admin_login`), `proxy.ts` portal routing (`admin.*` → `/admin`).
- **Missing:** Dedicated `fp_billing_worker` & `fp_scheduler` roles; stamp/cell catalog table; admin module (`direct=39`) still uses default `PrismaService`.
- **Complexity / Risk / Cost:** Medium complexity; reduces blast-radius & privilege-escalation risk dramatically; near-zero extra infra cost initially (logical separation on shared compute before physically splitting services).

### 3.2 Transaction-Scoped PostgreSQL RLS + PgBouncer (Pool Isolation)
- **What it solves:** Eliminates cross-tenant data leaks even when an application query forgets `WHERE tenantId = ?`, while preventing connection exhaustion across thousands of devices/API clients.
- **Why enterprises use it:** Defense-in-depth at the storage engine boundary with predictable memory footprint.
- **How it applies to FleetPulse:** Every request/worker calls `PrismaService.withTenantContext(tenantId)` using `set_config('app.current_tenant_id', $1, true)` inside `BEGIN...COMMIT`, routed through PgBouncer **transaction mode** (`6432`) as `fp_app_runtime` (`NOSUPERUSER`, `NOBYPASSRLS`).
- **Exists today:** `PrismaService.withTenantContext()` (`is_local=true`), `fp_current_tenant_id()`, `FORCE RLS` on `7` tables (`19` policies) in `fleetpulse_phase2_disposable`, pool-reuse tests (`limit=1`).
- **Missing:** `0` RLS in `fleetdb`; ~90+ tables still lack `FORCE RLS` in disposable DB; **no PgBouncer** in `docker-compose.prod.yml` or `main.tf`.
- **Complexity / Risk / Cost:** High engineering effort (batch-by-batch migration + tests); mitigates the #1 SaaS breach vector; PgBouncer adds negligible compute cost (`~$15–30/mo` sidecar/container).

### 3.3 Deployment Stamps Pattern (Azure Architecture Center)
- **What it solves:** Regional data residency (AU/NZ/NP/IN), blast-radius containment, noisy-neighbor caps, and linear horizontal growth beyond a single RDS primary.
- **Why enterprises use it:** Lets you expand by stamping repeatable cells rather than re-architecting the database for sharding.
- **How it applies to FleetPulse:** Stamp 1 = `ap-southeast-2` (Sydney, default for AU). Future stamps (`ap-south-1` Mumbai, `ap-southeast-1`, or dedicated enterprise cell) registered in a lightweight `platform_stamps` control-plane table (`tenant.stampId`).
- **Exists today:** Region column (`ap-southeast-2`, `ap-south-np`, `ap-south-1`) on `tenants` and `regionDefaults` in `settings.service.ts:847`.
- **Missing:** `platform_stamps` table, stamp-aware routing/DNS, multi-stamp deployment pipeline.
- **Complexity / Risk / Cost:** Low to add metadata now; defer spinning up Stamp 2 until >1 region or >50k devices demands it (avoids premature multi-region RDS spend).

### 3.4 Decoupled Billing-Account Plane (Stripe Best Practices)
- **What it solves:** Supports **both** independent direct billing and consolidated reseller/parent billing without leaking operational telemetry or colliding on `tenants.stripeCustomerId`.
- **Exists today:** Single-tenant Stripe columns + partial webhook logic + Batch 4 blueprint ([PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md)).
- **Missing:** All 8 billing tables, `rawBody` signature check, independent billing RBAC, atomic `billing_webhook_events` ledger, Connect assessment (see [FLEETPULSE_BILLING_AND_RESELLER_DESIGN.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/FLEETPULSE_BILLING_AND_RESELLER_DESIGN.md)).
- **Complexity / Risk / Cost:** Medium-high; eliminates payment-bypass & reseller-data-leak risks; zero extra AWS infra cost.

### 3.5 Transactional Outbox + Idempotent Event Ingestion (GPS / IoT)
- **What it solves:** Guarantees zero lost geofence/alert/WS events when Redis/BullMQ blips, and prevents duplicate telemetry writes across retries.
- **Exists today:** `telemetry_outbox` with `@unique dedupeKey`, `OutboxWorkerService` with Redis distributed lock & `MAX_OUTBOX_ATTEMPTS` dead-lettering (`outbox-worker.service.ts`).
- **Missing:** `FOR UPDATE SKIP LOCKED` multi-worker claiming (`fp_scheduler` RPC), Kafka/SQS or Redis Streams buffering before PostgreSQL when scaling >10k devices, TimescaleDB/partitioned `positions`, S3 cold archival.
- **Complexity / Risk / Cost:** Low-medium up to 10k devices; high when migrating to partitioned/time-series storage + streaming ingestion.

### 3.6 Custom-Domain SaaS Ingress (Edge-Terminated Automated TLS)
- **What it solves:** Enables `tracking.customer-domain.com` across hundreds/thousands of tenants without manual Certbot/PEM ops or Host-header takeover risks.
- **Exists today:** `tenant_domains` + `tenant_domain_events` (Phase 2), `HostGuardMiddleware`, `proxy.ts`, `fp_resolve_verified_domain()`.
- **Missing:** Dynamic edge TLS (Cloudflare for SaaS Custom Hostnames or Caddy/ALB+ACM automation), live DB-backed hostname allowlist cache, domain-to-branding lookup (non-auth UI theme only).
- **Complexity / Risk / Cost:** Medium; Cloudflare for SaaS covers 100 free custom hostnames (~`$0.10/hostname/mo` after) — far cheaper and simpler than maintaining custom ACME on Nginx EC2.
