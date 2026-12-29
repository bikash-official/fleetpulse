# FleetPulse — Security & Multi-Tenant Isolation Audit

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d` (Phase 3C Batches 1–3 uncommitted)  
**Audit Standard:** Zero-trust SaaS defense-in-depth — **clearly separating Database-Enforced (RLS), Application-Enforced (`withTenantContext` + RBAC), and Infrastructure-Enforced controls**. Never report app-layer scoping as database-enforced RLS!

---

## 1. Honest Three-Layer Isolation Scoreboard

| Isolation Layer | `fleetdb` (Prod Baseline) | `fleetpulse_phase2_disposable` | Gap / Status |
|---|---|---|---|
| **Database-Enforced (PostgreSQL `FORCE RLS`)** | **`0` / `113` tables** (`0` `fp_*` role grants) | **`7` / `117` tables** (`19` policies): `gps_devices`, `invoices`, `tenant_domains`, `trips`, `user_invitations`, `user_memberships`, `vehicles` | **CRITICAL:** `16` newly granted Batch 3 tables (`relrowsecurity=false`), `public.tenants` (`relrowsecurity=false`!), and ~90+ remaining tables lack DB-level RLS |
| **Application-Enforced (`withTenantContext` + explicit `where: { tenantId }` + RBAC)** | Same code base (uncommitted 3C) | `17` Verified (`direct=0`), `8` Partially verified, **`27` Not wired (`ctx=0`)**, `6` N/A | **CRITICAL:** `27` modules (`settings=61`, `fuel=53`, `enterprise=41`, `admin=39`, etc.) bypass `withTenantContext` completely |
| **Infrastructure-Enforced (SG, VPC, TLS, Secrets, WAF)** | Local Docker only | Terraform `main.tf` / `dualstack-gps-nlb.tf` drafted (single-AZ, NLB disabled) | **HIGH:** No Multi-AZ, no WAF, no PgBouncer, no automated custom-domain TLS, missing env vars in `docker-compose.prod.yml` |

---

## 2. Domain-by-Domain Security Audit (All 25 Checklist Areas)

| # | Area | Status | Evidence & Exact Finding |
|---:|---|---|---|
| 1 | Tenant context propagation | **Partial** | `PrismaService.withTenantContext()` uses `set_config('app.current_tenant_id', $1, true)` inside tx (blocks nested cross-tenant switch, SQLi validated); `27` modules don't call it yet |
| 2 | Prisma transaction boundaries | **Partial** | Wired modules isolate DB reads/writes inside single tx and push WS/email/PDF/QR post-commit; verify `saveWorkspace` & `ReportsService` never trigger external HTTP inside tx |
| 3 | RLS coverage & `FORCE RLS` | **Critical Gap** | `0` in `fleetdb`; `7` in disposable (`FORCE RLS = true`, `19` policies). Batch 1/2/3 tables granted DML in disposable still lack `ENABLE/FORCE RLS` |
| 4 | Runtime DB grants | **Partial** | `fp_app_runtime` & `fp_platform_admin_login` verified `super=false`, `bypass=false`, `createrole=false`, `createdb=false`. **Transitional risk:** 8-column `UPDATE` on `tenants` without `tenants` RLS |
| 5 | Privileged operations | **Partial** | `fp_platform_admin_tenant_counts()` revoked from `fp_app_runtime` (`42501` verified); `admin.module.ts` (`direct=39`) still uses default Prisma client instead of `PlatformAdminService` |
| 6 | Platform-admin access | **Medium Risk** | `admin.module.ts:70` puts `@Roles('SUPER_ADMIN', 'RESELLER')` on entire controller; split reseller/partner routes away from platform-owner console |
| 7 | Reseller access | **CRITICAL** | **`roles.ts:53-57` grants `RESELLER` `VIEW_FLEET` & `VIEW_REPORTS`!** `admin.module.ts:103-118` uses `contactEmail` match instead of membership ID |
| 8 | Authentication | **Strong (Core)** | Global `JwtAuthGuard` default-deny + `@Public()` explicit allowlist; `ALLOW_HEADER_TENANT=false` in prod; suspended/revoked tenant/membership rejected |
| 9 | MFA | **Strong** | TOTP with `enc:v1:` AES-256-GCM secrets, backup-code single-use, invite MFA bypass closed (`3B R8-R10` PASS); make MFA mandatory for `SUPER_ADMIN` & `BILLING_OWNER` |
| 10 | Session rotation | **Strong** | Rotating refresh tokens with replay/race revocation (`3B R6-R7` PASS); old access JWT returns `401` immediately after `switchTenant` & `logout` (`3B R4` PASS) |
| 11 | JWT validation | **Medium Gap** | HS256 validated; consider asymmetric RS256/ES256 + `kid` rotation in multi-service deployment; reject `sid`-less legacy JWTs in strict mode |
| 12 | WebSocket auth | **Good (Partial)** | HS256 JWT + `Origin` check (`isAllowedWsOrigin`) + `sid` DB check on handshake (`4401`) + masked IMEI on status broadcasts (`B3-06` PASS) |
| 13 | WebSocket revocation | **Medium Gap** | `disconnectSession()` + Redis `fleetpulse:session-revoked` implemented & tested (`B3-06`), **but NOT yet called** from `AuthService` / `SecurityController` (currently up to `5s` DB re-check lag on active broadcasts; silent idle sockets drop on next send) |
| 14 | Redis isolation | **Good (Partial)** | OTP keys tenant-namespaced (`fleetpulse:otp:${tenantId}:${challengeId}`) with atomic Lua `GET+DEL` (`B3-07`). **Residual:** Redis-less fallback Map throws before deleting key (`telemetry-engine.service.ts:752`); `setJsonNx` return ignored; prod Redis auth/TLS missing in `main.tf` |
| 15 | Background workers | **Partial** | `OutboxWorkerService`, `DeviceStatusService`, `PositionPollerService`, `BillingService.runDunningSweep` isolate per-tenant errors (`B2-08`, `B3-05`); still execute 1 cross-tenant discovery query each under `fp_app_runtime` (move to `fp_scheduler` / RPC in Phase 3D) |
| 16 | Scheduled jobs | **Partial** | `ScheduledReportsService` wired (`3A T11`, `B2-08`); no global cron lock audit across secondary modules |
| 17 | GPS gateway processing | **Good** | Spoofed packet `tenantId` ignored, unknown IMEI rejected, duplicate `dedupeKey` dropped (`B2-04`, `B2-05`); raw TCP has no per-device mTLS (inherent to IMEI protocols — harden via private APN, socket caps, rate limiting) |
| 18 | Webhook security | **HIGH (Stripe)** | Outbound developer webhooks encrypted (`enc:v1:`) & SSRF-guarded. **Inbound Stripe webhook** uses `JSON.stringify(event)` (`billing.service.ts:314`) instead of `req.rawBody`, lacks `billing_webhook_events` table, and defaults unknown `planCode` |
| 19 | File access & object storage | **Medium Gap** | `cloud-download` verified (`B1 C2`); verify S3 presigned URL TTL, MIME validation, antivirus scanning, and strict `tenantId/` key prefixes across documents/video/logos |
| 20 | API credentials | **Good** | `developer` module hashed API keys verified (`B1 C6`); `apiQuotaPerMin` column not yet enforced in middleware |
| 21 | Secret encryption | **Good (Legacy Gap)** | `secret-box.ts` AES-256-GCM (`enc:v1:`), corrupt ciphertext fails closed; pre-3C plaintext `WebhookEndpoint.secret` rows in `fleetdb` need backfill; rotation runbook for `DATA_ENCRYPTION_KEY` needed |
| 22 | Audit logging | **Partial** | Key auth/admin/security/billing actions logged; add append-only DB trigger blocking `UPDATE`/`DELETE` on `audit_logs` from `fp_app_runtime` + SIEM forwarding |
| 23 | Rate limiting | **Partial** | Global `ThrottlerModule` (`120 req/60s` per IP in `app.module.ts:80-86`) + Nginx `auth_limit 10r/m`; **in-memory throttler** won't share state across multi-replica pods (move to Redis store + per-tenant quota!) |
| 24 | SSRF / CSRF / XSS / SQLi / IDOR | **Mixed** | SSRF guard (`ssrf-guard.ts`), CSV `CWE-1236` (`sanitizeCsvCell` in `reports` + `sim-management`), safe print (0 `document.write`), parameterized Prisma (`$queryRaw` tagged), `shiftGroupId` + CRM comment + Expense `vehicleId` IDORs fixed. **Gaps:** `27` unwired modules may hide untested IDORs; Nginx CSP allows `'unsafe-inline' 'unsafe-eval'` (`nginx.conf:82`); verify `SameSite`/`Origin` CSRF defense if switching to cookie auth |
| 25 | Sensitive-data exposure | **Good (Audit Ongoing)** | IMEI masked on QR/WS status; `apnPassword` stripped on list; `WebhookEndpoint.secret` omitted on list; `gitleaks` `0` leaks on Batch 3 files. Audit `billing.service.ts` / `admin.module.ts` responses for unintended PII & wholesale price leakage |

---

## 3. Critical Immediate Actions (Do Not Skip)
1. **Do NOT deploy `fp_app_runtime` against `fleetdb` yet** (`27` unwired modules + `0` RLS tables in `fleetdb` would either break endpoints with `42501` or leave gaps!).
2. **Remediate `roles.ts` `RESELLER` permissions & `admin.module.ts` email lookup** before granting any reseller account login.
3. **Remediate Stripe webhook `rawBody` + fail-open plan defaults + `billing_webhook_events`** before turning on live Stripe keys.
4. **Ensure `seed` & `mock-data` controllers are hard-disabled in production** (`NODE_ENV=production` / excluded module registration, not merely env flag!).
