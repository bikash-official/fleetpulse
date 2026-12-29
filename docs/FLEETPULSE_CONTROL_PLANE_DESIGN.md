# FleetPulse — Control Plane Design (Super Admin Console)

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Audience:** Platform engineering & product owner. Reuses existing [admin.module.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/admin/admin.module.ts) and `/admin/*` frontend routes — **do not build a second admin app**.

---

## 1. Control-Plane Access Boundaries

- **Portal Host:** `admin.<base-domain>` (rewritten via [proxy.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/fleet-platform/frontend/proxy.ts#L59-L63) to `/admin`).
- **Authentication & Network:** Dedicated `SUPER_ADMIN` JWT + mandatory TOTP MFA + optional corporate IP allowlist + short session TTL (e.g., 1h idle / 8h max).
- **Database Role:** `fp_platform_admin_login` (`NOSUPERUSER`, `NOBYPASSRLS`) via `PlatformAdminService` isolated pool — calling explicit audited `SECURITY DEFINER` RPCs (`fp_platform_admin_*`) instead of unrestricted direct queries.
- **Audit Mandate:** Every cross-tenant read or mutation records `{ actorUserId, actorEmail, targetTenantId, action, reason, ip, requestId, timestamp }` in an append-only audit ledger (`admin_audit_logs`).
- **Critical Remediation Required:** Currently [admin.module.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/admin/admin.module.ts#L70) applies `@Roles('SUPER_ADMIN', 'RESELLER')` at the controller level, and `getAllowedTenantIds()` (`:103-118`) matches `reseller.contactEmail` to `user.email`. Resellers must move off `AdminController` operational endpoints (`vehicles`, `devices`, `tickets`, `logs`) onto dedicated **billing/partner** endpoints scoped strictly by `BillingAccountMember`!

---

## 2. Complete 30-Capability Control-Plane Audit Matrix

| # | Capability | Exists Today? | Current Location | Status & Required Work |
|---:|---|---|---|---|
| 1 | Global tenant directory | **Partial** | `admin.module.ts:614` (`GET /api/admin/customers`), `/admin/customers` | Migrate off `this.prisma` (`direct=39`) onto audited `fp_platform_admin_login` RPCs |
| 2 | Customer registration & onboarding | **Partial** | `admin.module.ts:787` (`POST /api/admin/tenants`), `auth.service.ts` signup | Add idempotent saga: create `Tenant` + `BillingAccount` + `BillingAccountMember` + `BillingSubscription` + default settings + invite |
| 3 | Tenant activation & suspension | **Partial** | `admin.module.ts:934` (`PATCH /api/admin/tenants/:id/status`) | Separate operational suspension (`SECURITY_LOCK`) vs billing dunning suspension (`BILLING_PAST_DUE`); add reason + auto-revoke active WS/JWT sessions |
| 4 | Tenant lifecycle management | **Missing** | — | Add explicit state machine: `PROVISIONING → TRIAL → ACTIVE → PAST_DUE → SUSPENDED → OFFBOARDING → ARCHIVED → PURGED` |
| 5 | Plan & pricing management | **Partial** | `billing.service.ts:39` hardcoded `PLAN_LIMITS`, `tariff_plans` per-tenant | Create global `plan_catalog` DB table + Stripe Price mapping (eliminate hardcoded prices & fail-open defaults) |
| 6 | Quota & feature management | **Partial** | Phase 2 cols on `tenants` (`6/6` disposable, **`0/6` `fleetdb`**), `featureFlagsJson` | Migrate quota columns + `maxVehicles=5000` backfill; move effective quotas to `BillingSubscriptionAllocation` + tenant override table |
| 7 | Branded domain management | **Partial** | `tenant_domains` schema + `fp_resolve_verified_domain()` | Build `/admin/domains` UI + CRUD API (create, verify, activate, deactivate, inspect collision/events) |
| 8 | Domain verification | **Partial** | `verificationTokenHash`, `challengeRef` columns exist | Implement DNS TXT poller worker + cooldown + takeover protection (see [FLEETPULSE_DOMAIN_AND_BRANDING_DESIGN.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/FLEETPULSE_DOMAIN_AND_BRANDING_DESIGN.md)) |
| 9 | TLS certificate lifecycle | **Missing** | Static `/etc/nginx/certs/*` in `nginx.conf` | Integrate Cloudflare for SaaS custom hostnames or ACME automation; track `tlsStatus` + `tlsExpiresAt` expiry alerts |
| 10 | Reseller management | **Partial** | `admin.module.ts:976,992,1034`, `resellers` table, `/admin/resellers` | Separate partner metadata from `BillingAccount` (`accountType='RESELLER'`); remove email-based auth lookup |
| 11 | Billing account management | **Missing** | Design only (`PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md`) | Build `/admin/billing-accounts` (view, link/transfer tenant, manage Stripe customer binding, audit) |
| 12 | Subscription management | **Partial** | `admin.module.ts:542` (`GET /api/admin/subscriptions`), `/admin/subscriptions` | Read from `billing_subscriptions` + `billing_subscription_allocations` instead of `tariff_plans` |
| 13 | Invoice management | **Partial** | `admin.module.ts:346,554`, `public.invoices` | Expose `billing_invoices` + reconciliation variance queue + credit-note/refund audit |
| 14 | Payment failure & recovery | **Partial** | `billing.service.ts:481` (`runDunningSweep`), `POST /api/billing/dunning/run` | Add grace-period dashboard, retry queue, manual override with reason, reseller-default self-pay takeover workflow |
| 15 | Customer support | **Partial** | `admin.module.ts:573,582`, `/admin/tickets` | Add **time-bound, ticket-linked, audited "Support Access"** (read-only impersonation ONLY after explicit customer consent — never silent admin browsing!) |
| 16 | User & membership management | **Partial** | `admin.module.ts:656`, `/admin/users`, Phase 3B `user_memberships` | Add global user search (masked PII), force password reset, MFA reset with identity verification, revoke all sessions |
| 17 | Security event monitoring | **Partial** | `audit_logs`, `user_access_logs`, `tenant_domain_events` | Add platform SIEM stream: failed MFA spikes, refresh-token replay events, webhook spoof `403`s, cross-tenant `42501` alerts |
| 18 | Audit log exploration | **Partial** | `admin.module.ts:709`, `/admin/logs` | Add cursor pagination, filter by tenant/actor/action/requestId, export CSV (`sanitizeCsvCell`), enforce append-only immutability |
| 19 | GPS device fleet overview | **Partial** | `admin.module.ts:406,482`, `/admin/devices`, `/admin/vehicles` | Aggregate device health (online/stale/offline/faulty) via privacy-safe RPCs without exposing live customer routes unnecessarily |
| 20 | GPS provider & protocol monitoring | **Partial** | `device-compatibility` (`admin-registry.controller.ts`), `/settings/device-integration` | Add live per-port frame rate, CRC/parse error rate, unknown-IMEI spike metrics, decoder version registry |
| 21 | API usage monitoring | **Missing** | `apiQuotaPerMin` column exists (not enforced) | Add Redis sliding-window metering per tenant + API key + endpoint, top-talker chart, 429 burst alerts |
| 22 | Storage & resource consumption | **Missing** | `storageQuotaMb` column exists (not enforced) | Track S3 bytes (docs/video/exports) + DB row counts per tenant (`positions`, `documents`, `fuel_records`) nightly |
| 23 | Background job monitoring | **Partial** | `OutboxWorkerService` logs, `admin.module.ts:135` health | Add BullMQ dashboard/API (queue depth, retries, dead-letter `telemetry_outbox` `FAILED` rows + replay button) |
| 24 | Integration health | **Partial** | `admin.module.ts:147,258`, `carrier-integration` | Display real vs `MOCK` provider mode prominently (never green-badge mocked SMS/Stripe/carriers!) |
| 25 | System health & observability | **Partial** | `GET /api/admin/health`, `GET /api/admin/system-health` | Add latency p50/p95/p99, DB pool wait, PgBouncer saturation, Redis memory, WS connection count, stamp status |
| 26 | Data retention controls | **Partial** | `tenants.auditRetentionDays` (`security.module.ts:242`) | Add per-plan policy for raw GPS (`positions`), video clips, audit logs (AU 7y tax/audit), and automated archival jobs |
| 27 | Tenant export & offboarding | **Missing** | `cloud-download` handles report exports only | Build async full-tenant export archive (JSON/CSV + S3 docs manifest) + 30-day soft-hold + cryptographic erasure/deletion proof (retaining GST tax records!) |
| 28 | Platform-wide configuration | **Missing** | Env vars only (`.env` / Secrets Manager) | Build audited runtime settings table (non-secret flags, maintenance banner, default trial days, protocol port metadata) |
| 29 | Feature rollout & maintenance controls | **Missing** | `featureFlagsJson` column (unused globally) | Implement typed feature flags (global kill-switch, % rollout, tenant override, read-only maintenance mode) |
| 30 | Disaster recovery status | **Missing** | `deploy/backup-restore.sh` (manual script) | Display last successful RDS snapshot, WAL lag, latest S3 backup checksum, and last verified restore drill date/RTO |

---

## 3. Recommended Control-Plane Extensions (Reuse, Don't Duplicate)

- **Extend [admin.module.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/admin/admin.module.ts):** Split into cohesive sub-controllers (`AdminTenantsController`, `AdminBillingAccountsController`, `AdminDomainsController`, `AdminObservabilityController`, `AdminOpsController`) under `backend/src/admin/`, keeping `/api/admin/*` route compatibility.
- **No duplicate back-office frontend:** Expand existing `/admin/*` pages (`9` routes exist today) inside the same Next.js app behind `admin.*` host rewriting.
- **Separation of Duties:** Add internal platform sub-roles later (`PLATFORM_OWNER`, `PLATFORM_SRE`, `PLATFORM_SUPPORT`, `PLATFORM_FINANCE`) instead of giving every internal employee unrestricted `SUPER_ADMIN`.
