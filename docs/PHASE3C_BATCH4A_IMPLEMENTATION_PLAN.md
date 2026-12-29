# FleetPulse — Phase 3C Batch 4A Implementation Plan

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d` (Phase 3C Batches 1–3 remain uncommitted and preserved)  
**Mode:** **PREPARATION ONLY — implementation is NOT authorized yet.**  
**Database Scope:** Zero schema changes, zero migrations, zero `fleetdb` modifications. Testing after approval uses `fleetpulse_phase2_disposable` only.

---

## 1. Objective & Scope Boundary

Phase 3C **Batch 4A** is a focused, **zero-migration**, high-priority security hardening batch that closes the **6 immediate P0/P1 defects** flagged during the Enterprise SaaS Audit before wiring the remaining `Not wired` modules (`dashboard`, `charts`, `alerts`, `fuel`, `settings` in `B4b`/`B4c`) or expanding PostgreSQL RLS (`Phase 3D`):

1. **Strip `RESELLER` operational tenant privileges** (`roles.ts` + `@Roles(...)` allowlists + `admin.module.ts` `contactEmail` reseller bypass).
2. **Isolate `SeedModule` & `MockDataModule` from production** (exclude module registration in prod + add `@Roles('SUPER_ADMIN')` + fail closed even if `ALLOW_DEMO_SEED` is misconfigured).
3. **Stripe webhook raw-body HMAC verification** (`NestFactory.create(..., { rawBody: true })` + `req.rawBody` Buffer verification).
4. **Eliminate fail-open unknown `planCode` defaults** in `BillingService` (fail closed instead of granting `PLAN-ENTERPRISE` / `PLAN-BUSINESS`).
5. **Immediate WebSocket session revocation & strict `sid` enforcement** (call `PositionsWsService.disconnectSession()` from `AuthService` & `SecurityController`; reject `sid`-less JWTs in strict mode).
6. **Close Redis-less OTP mismatch brute-force & unchecked `setJsonNx()` return** in `TelemetryEngineService`.
7. *(Minor test-harness hygiene)* Update `verify-phase3a-runtime.mjs` `T12` to assert `42501` for `fp_app_runtime` (expected since Phase 3B moved the RPC to `fp_platform_admin_login`).

---

## 2. Exact Source Files to Modify (Complete List)

### 2.1 Production Source Files (16 files — plus 3 flagged optional pending product-owner decision)

| # | Exact File Path | Purpose in B4a | Preserves Batches 1–3? |
|---:|---|---|---|
| 1 | `backend/src/auth/roles.ts` | Remove `VIEW_FLEET`, `VIEW_REPORTS` from `ROLE_PERMISSIONS.RESELLER` | Yes (no B1–B3 edits here) |
| 2 | `backend/src/admin/admin.module.ts` | Lock operational `AdminController` routes to `@Roles('SUPER_ADMIN')`; remove `contactEmail` reseller tenant scoping (`getAllowedTenantIds` & `listResellers`) | Yes |
| 3 | `backend/src/developer/developer.module.ts` | Remove `'RESELLER'` from operational `@Roles(...)` (`:250,263,287,300,311`) | Yes (keeps B1 `enc:v1:`) |
| 4 | `backend/src/enterprise/tier1.module.ts` | Remove `'RESELLER'` from `AccountingController` `@Roles(...)` (`:264,299,321,343`) | Yes |
| 5 | `backend/src/fuel-cards/fuel-cards.module.ts` | Remove `'RESELLER'` from `@Roles(...)` (`:7,32`) | Yes (keeps B1 masking) |
| 6 | `backend/src/integrations/integrations.module.ts` | Remove `'RESELLER'` from `@Roles(...)` (`:44,167,285,331,459,488`) | Yes (keeps B1 dedupe) |
| 7 | `backend/src/sim/sim.module.ts` | Remove `'RESELLER'` from `SIM_READ_ROLES`, `SIM_ADMIN_WRITE_ROLES`, `SIM_OPS_WRITE_ROLES` (`:18-20`) | Yes (keeps B3 RBAC) |
| 8 | `backend/src/sim-management/sim-management.module.ts` | Remove `'RESELLER'` from `allowedRoles` (`:380`) & `@Roles(...)` (`:672`) | Yes (keeps B2 checks) |
| 9 | `backend/src/vehicles/vehicles.module.ts` | Remove `'RESELLER'` from `pairDevice` `@Roles` (`:917`) & restrict port override (`:959`) to `isPlatformOwner()` *(confirm if partner-installer role needed later)* | Yes (keeps B3 wrapping) |
| 10 | `backend/src/vehicles/view-mode.service.ts` | Remove `'RESELLER'` from `setTenantMode` `@Roles` (`:114`) & error copy (`:109`) | Yes (keeps B3 wrapping) |
| 11 | `backend/src/app.module.ts` | Conditionally register `MockDataModule` & `SeedModule` only when `NODE_ENV !== 'production'` | Yes |
| 12 | `backend/src/seed/seed.controller.ts` | Add `@Roles('SUPER_ADMIN')` + unconditionally block when `NODE_ENV === 'production'` (drop `ALLOW_DEMO_SEED` bypass) | Yes |
| 13 | `backend/src/mock-data/mock-data.controller.ts` | Add `@Roles('SUPER_ADMIN')` + unconditionally block when `NODE_ENV === 'production'` (drop `ALLOW_DEMO_SEED` bypass) | Yes |
| 14 | `backend/src/main.ts` | Enable `NestFactory.create(AppModule, { instrument: ObserveInstrument, rawBody: true })` | Yes |
| 15 | `backend/src/billing/billing.controller.ts` & `backend/src/billing/billing.service.ts` | Pass `req.rawBody` `Buffer` into `handleWebhook()` → `constructEvent(rawBody, sig, secret)`; remove fail-open `PLAN-ENTERPRISE` / `PLAN-BUSINESS` defaults | Yes (keeps B1/B2/B3 webhook checks) |
| 16 | `backend/src/auth/auth.module.ts`, `backend/src/auth/auth.service.ts`, `backend/src/security/security.module.ts`, `backend/src/realtime/positions-ws.service.ts`, `backend/src/telemetry/telemetry-engine.service.ts` | Wire `disconnectSession(tenantId, sid)` on logout / logoutAll / switchTenant / suspend-revoke membership / changePassword / refresh replay / `SecurityController.revokeSession`; reject `sid`-less WS JWTs in strict mode; delete OTP key on wrong code in Redis-less Map + check `setJsonNx()` return | Yes (extends B3 WS/OTP) |

### 2.2 Optional Files (Hold Pending Product-Owner Decision #2 Below)
- `backend/src/device-compatibility/device-compatibility.module.ts:541,567,583` — global non-tenant protocol/device catalog (NOT customer data).
- `backend/src/gateway/gateway.module.ts:380,386,403,409` — gateway metrics/health (check whether partner ops read-only is desired).
- `backend/src/device-onboarding/device-onboarding.controller.ts:11,17` — onboarding routes (contains tenant-scoped device provisioning; recommend stripping `'RESELLER'` alongside #3–#10).
- `backend/src/troubleshooting/troubleshooting.module.ts:437` — device diagnostics (recommend stripping `'RESELLER'` unless explicitly scoped to non-PII catalog).

### 2.3 Test Files to Update / Add
- Update: `backend/src/auth/role-matrix.spec.ts` (invert `RESELLER` assertions on `AdminController` → expect `403`).
- Update: `backend/src/integrations/integrations.spec.ts` (`:183-188` expected `@Roles` arrays without `'RESELLER'`).
- Update: `backend/src/admin/admin.spec.ts` (add `RESELLER` denial tests across `listCustomers`, `listVehicles`, `listDevices`, `listTickets`, `listLogs`, `listPartners`).
- Update: `backend/scripts/verify-phase3a-runtime.mjs` (`T12` asserts `42501` for `fp_app_runtime`, passes via `fp_platform_admin_login`).
- Add unit tests: `backend/src/common/b4a-security.spec.ts` (or extend `billing`, `positions-ws`, `telemetry-engine`, `seed`/`mock-data` specs) covering raw-body sig, unknown `planCode`, prod seed isolation, WS `sid` enforcement + `disconnectSession()`, and OTP Redis-less mismatch consumption.

*(Note: **zero** frontend files edited in B4a. `fleet-platform/frontend/lib/api.ts:340,356,369` calls `/api/seed/*` and `/api/mock-data/*` only from dev UI actions — they will cleanly receive `404`/`403` in production.)*

---

## 3. Issue-by-Issue Security Mapping (Exact Locations, Current Behavior → Proposed Fix)

| # | Issue & Exact Location | Existing Behavior | Proposed Correction |
|---:|---|---|---|
| 1 | `RESELLER` operational perms (`auth/roles.ts:53-57`) | `ROLE_PERMISSIONS.RESELLER` includes `Permission.VIEW_FLEET`, `Permission.VIEW_REPORTS` | Remove `VIEW_FLEET` & `VIEW_REPORTS` (keep empty/domain-only until `BillingAccountMember` lands in Phase 5; do NOT add `MANAGE_BILLING` globally here) |
| 2 | `AdminController` reseller access (`admin/admin.module.ts:70,85,102-118,984`) | `@Roles('SUPER_ADMIN','RESELLER')` at controller level; `getAllowedTenantIds()` & `listResellers()` match `reseller.contactEmail` to `user.email` | Change controller decorator to `@Roles('SUPER_ADMIN')`; default `assertAdmin(user, allowReseller = false)`; fail closed on non-`SUPER_ADMIN` (removes fragile `contactEmail` tenant resolution completely from operational admin routes) |
| 3 | Operational `@Roles` including `'RESELLER'` (`developer`, `tier1`, `fuel-cards`, `integrations`, `sim`, `sim-management`, `vehicles`, `view-mode`) | `'RESELLER'` explicitly allowed on tenant-scoped operational/write routes | Remove `'RESELLER'` from operational `@Roles(...)` and change `pairDevice` port override (`vehicles.module.ts:959`) to `isPlatformOwner(user?.role)` |
| 4 | Unconditional `SeedModule`/`MockDataModule` (`app.module.ts:94,97`, `seed.controller.ts:8-13`, `mock-data.controller.ts:9-25`) | Both modules register in prod; controllers have **no `@Roles`** and bypass block if `ALLOW_DEMO_SEED === 'true'` | Conditionally omit both modules when `process.env.NODE_ENV === 'production'`; add `@Roles('SUPER_ADMIN')` and remove the `ALLOW_DEMO_SEED` bypass inside both controllers |
| 5 | Stripe webhook serialized JSON check (`main.ts:8`, `billing.controller.ts:52`, `billing.service.ts:314`) | `rawBody: true` is off; `handleWebhook()` calls `constructEvent(JSON.stringify(event), signature, webhookSecret)` — fails real Stripe HMAC on whitespace/key-order differences | Enable `rawBody: true` in `main.ts`; pass `@Req() req: RawBodyRequest<Request>` `req.rawBody` `Buffer` into `handleWebhook(event, signature, rawBody)`; in strict/production mode **reject** missing `rawBody` (`400`/`401`), never fall back to `JSON.stringify(event)` |
| 6 | Fail-open `planCode` defaults (`billing.service.ts:67,233,369`) | Unknown `planCode` falls back to `PLAN-ENTERPRISE` (`getEntitlements`, `changePlan`) or `PLAN-BUSINESS` (`handleWebhook`) | Look up `PLAN_LIMITS[code]` strictly via `Object.hasOwn(PLAN_LIMITS, code)`: `changePlan` & `handleWebhook` throw `BadRequestException` on unknown/missing `planCode` (preventing free upgrades / prototype keys like `__proto__`); `getEntitlements` fails closed with zero premium features & `planStatus: 'UNKNOWN_PLAN'` (never `PLAN-ENTERPRISE`!) |
| 7 | Missing WS revocation callers (`auth/auth.service.ts:575,596,638,1018,1049,515`, `security/security.module.ts:294`) & `sid`-less JWTs (`realtime/positions-ws.service.ts:169`) | `AuthService` and `SecurityController.revokeSession()` only update `user_sessions.revokedAt` in PG; `PositionsWsService` waits up to `5s` until next broadcast, and accepts JWTs without `sid` | Inject `@Optional() PositionsWsService` (via `RealtimeModule` import in `AuthModule` & `SecurityModule`, verifying zero circular DI — or `RedisService.publish` fallback + local registry) and invoke `disconnectSession(tenantId, sid)` on **all 7** revocation sites (`logout`, `logoutAll`, `switchTenant`, `updateMembership`, `changePassword`, refresh replay, `revokeSession`). In `positions-ws.service.ts:169`, close with `4401` when `sid` is absent and `STRICT_AUTH=true` or `NODE_ENV=production` |
| 8 | Redis-less OTP mismatch & `setJsonNx` (`telemetry/telemetry-engine.service.ts:636,749-755`) | On Redis-less fallback Map, wrong 6-digit OTP throws *before* deleting `mapKey` (unlimited guesses); `setJsonNx()` boolean return is ignored | On wrong OTP code, **always** `this.otpChallenges.delete(mapKey)` before throwing (mirrors Redis atomic `GET+DEL`); check `await this.redis.setJsonNx(...)` and retry once with a fresh `randomBytes(12)` `challengeId` (throwing `ServiceUnavailableException` if both fail) |

---

## 4. Dependencies & Possible Regressions

| Dependency / Risk Area | Detail | Mitigation Before / During B4a |
|---|---|---|
| **NestJS DI Graph (`AuthModule`/`SecurityModule` → `RealtimeModule`)** | `RealtimeModule` imports `TelemetryModule`, `AlertsModule`, `forwardRef(() => GatewayModule)`. Neither imports `AuthModule` or `SecurityModule` today (verified via grep), so **zero circular dependency** is expected — *however*, importing `RealtimeModule` pulls gateway/poller providers into any module test importing `AuthModule`. | Keep `@Optional() private readonly positionsWs?: PositionsWsService` in constructors (`AuthService`, `SecurityController`) so existing unit tests instantiate cleanly without mocking WS. Run `nest build` + full `vitest` to confirm zero circular DI errors at runtime. |
| **Existing Unit Tests Expecting `RESELLER`** | `role-matrix.spec.ts:58-87` expects `RESELLER` allowed on `AdminController`, `ProtocolsController`, `DeviceModelsController`, `DeviceCompatibilityController`, `TroubleshootingController`. `integrations.spec.ts:183-188` asserts exact `@Roles` arrays containing `'RESELLER'`. | Update `role-matrix.spec.ts` and `integrations.spec.ts` **explicitly** to assert the approved security model (never weaken security to keep stale assertions green!). |
| **Partner / Demo Login Accounts** | Any existing local `RESELLER` demo user will lose access to `/api/admin/*` and tenant operational endpoints immediately after B4a. | Expected per approved policy (*payment ≠ operational access*). Verify `SUPER_ADMIN` (`super@fleetpulse.com.au`) retains full `/api/admin/*` access and tenant `OWNER` retains full own-tenant access. |
| **Billing Test Calls Without `rawBody`** | Existing runtime scripts (`verify-phase3c-runtime.mjs`, `verify-phase3c-batch2-runtime.mjs`, `verify-phase3c-batch3-runtime.mjs`) call `billingSvc.handleWebhook(evt, sig)` directly (2 args, no HTTP `req.rawBody`). | Pass optional 3rd param `rawBody?: Buffer` (when omitted in `NODE_ENV=test` non-strict unit call, require explicit test opt-in or update the 3 test scripts to pass `Buffer.from(JSON.stringify(evt))` — **preferred**: keep strict `rawBody` required in prod/strict mode AND pass `rawBody` Buffer in every test script!). |
| **Billing Tests Without `planCode` in `invoice.payment_succeeded`** | Check `B2-07` & `B3-09`: both pass `metadata: { planCode: 'PLAN-GROWTH' }` (or check `B2-07` line payloads before editing!) — if any test omits `planCode`, explicitly supply `planCode` or ensure test expects `BadRequestException`. | Verify every existing test event includes valid `planCode`. |
| **WS Tests Signing JWT Without `sid`** | `verify-phase3a-runtime.mjs` `T15-WS` may sign JWTs without `sid` (with `NODE_ENV=test` / non-strict). | Strict `sid` rejection activates on `NODE_ENV === 'production' || STRICT_AUTH === 'true' || ALLOW_HEADER_TENANT === 'false'` — keeps non-strict dev test compatibility while failing closed in prod/strict mode; add explicit strict-mode `sid`-less rejection test in B4a! |
| **Frontend `/api/seed` & `/api/mock-data` buttons** | `fleet-platform/frontend/lib/api.ts:340,356,369` exposes buttons targeting those endpoints. | In dev (`NODE_ENV !== 'production'`), `SUPER_ADMIN` still works; in prod, buttons return `404`/`403` cleanly (no backend data corruption). |
| **`admin.module.ts` `direct=39` Not Yet Migrated** | B4a locks down `AdminController` RBAC and removes `contactEmail` resolution; it does **NOT** rewrite all 19 admin routes onto `fp_platform_admin_login` RPCs yet (that remains Phase 3C-B4b / Phase 4 to keep B4a minimal and auditable). | Document clearly in B4a report — do not claim `admin` is `Verified` (`direct=0`) until migrated! |

---

## 5. Required Test Matrix (After Implementation Approval)

| Test Category | Concrete Verification Cases | Target Environment |
|---|---|---|
| **Cross-Tenant Access** | Re-run full regression suites (`B3`, `B2`, `B1`, `3B`, `3A` updated `T12`), proving zero regression across vehicles, reports, SIM, telemetry, CRM, security, integrations, and billing (`pool=1`, `fp_app_runtime`) | `fleetpulse_phase2_disposable` |
| **Reseller Authorization** | Assert `RESELLER` gets **`403`** on `AdminController` (`overview`, `customers`, `vehicles`, `devices`, `tickets`, `logs`, `resellers`), `DeveloperController`, `AccountingController`, `FuelCardsController`, `IntegrationsController`, `SimController`, `SimManagementController`, `VehiclesController.pairDevice` (incl. port override), `ViewModeController.setTenantMode`; assert `hasPermission('RESELLER', Permission.VIEW_FLEET) === false` & `VIEW_REPORTS === false`; assert `SUPER_ADMIN` still succeeds on `/api/admin/*` and `OWNER` succeeds on own tenant | `vitest` + disposable runtime |
| **Production Seed Isolation** | Instantiate with `NODE_ENV=production` **AND** `ALLOW_DEMO_SEED=true`: assert `SeedModule` & `MockDataModule` are NOT registered in `AppModule` metadata AND direct controller calls throw `ForbiddenException`; assert non-`SUPER_ADMIN` (`DRIVER`/`OWNER`) throws `403` even in dev | `vitest` |
| **Stripe Raw-Body Verification** | Test via real Express/Supertest (or raw Buffer): (1) valid HMAC over exact raw bytes with non-canonical whitespace (`{  "id": "evt_1" ... }`) **PASSES**; (2) same event re-serialized with `JSON.stringify()` **FAILS `401`** if HMAC was over raw whitespace; (3) missing `rawBody` in strict mode **FAILS `401`/`400`**; (4) tampered byte / wrong secret / missing header **FAILS `401`**, `0` DB writes | `vitest` + disposable runtime |
| **Unknown Plan Rejection** | `changePlan(tenant, 'PLAN-NONEXISTENT')` & `'__proto__'` → `BadRequestException`; `handleWebhook` with valid raw sig + unknown/missing `planCode` → `BadRequestException`, `0` invoice/tenant updates; `getEntitlements()` on tenant row holding corrupted `planCode` → returns **no** enterprise features (`bms: false, elog: false, api: false, cloudVideo: false`) | `vitest` + disposable runtime |
| **WebSocket Revocation** | (1) `AuthService.logout()`, `logoutAll()`, `switchTenant()`, `updateMembership(SUSPENDED/REVOKED)`, `changePassword()`, refresh replay, and `SecurityController.revokeSession()` each immediately trigger `disconnectSession()` closing open sockets with `4401` (`0` further broadcasts, NOT waiting `5s`); (2) strict-mode handshake with valid HS256 JWT **missing `sid`** closes with `4401` | `vitest` + disposable runtime |
| **OTP Replay & Brute Force** | (1) Redis path: cross-tenant probe fails without deleting ABC key; valid consume succeeds once; replay fails; wrong code deletes key immediately; (2) **Redis-less Map fallback**: wrong 6-digit code deletes `mapKey` so retry with the *correct* code fails (`invalid, expired, or already used`); (3) `setJsonNx()` returning `false` retries once with fresh ID, and throws `ServiceUnavailableException` if collision persists | `vitest` + disposable runtime |
| **Gates & Hygiene** | `npx nest build` (`0`), `npx oxlint --type-aware src` (`0/0`), `npx vitest run` (all pass), `gitleaks` (`0` leaks), `git diff --check` (`0`), read-only `fleetdb` unchanged (`fleetdb\|17\|15\|957\|0\|0\|113`) | Local + disposable |

---

## 6. Rollback Procedure

Because B4a makes **zero database schema changes, zero migrations, and zero commits** until reviewed:
1. Capture a pre-B4a patch backup of Phase 3C Batches 1–3 (`git diff > scratch/pre-b4a-batches1-3.patch` — **without** touching untracked files or committing).
2. If any B4a change needs backing out: restore only the B4a-touched files individually from the pre-B4a patch (`never` run `git reset --hard`, `git checkout .`, or `git clean`!).
3. Better option (recommended before starting B4a): create a **local checkpoint commit** of Phase 3C Batches 1–3 first (requires your explicit approval) so `git diff` isolates B4a cleanly and rolling back B4a is a single surgical revert without risking Batches 1–3.
4. No database rollback SQL is required because **no tables, indexes, grants, or rows are modified**.

---

## 7. Preservation & Untracked-File Guarantees

- **Phase 3C Batches 1–3 preserved:** Every B1 (`enc:v1:` webhook secrets, SSRF guard, `dedupeKey`, `FuelCards`/`Drivers`/`Addresses`/`Documents`/`Expenses`/`CRM` wrapping), B2 (GPS/gateway spoof checks, `SimManagement` RBAC, billing webhook ownership checks, per-tenant schedulers), and B3 (`vehicles` `direct=77→2`, `shiftGroupId` fix, `reports` `direct=0` + `driverId` fail-closed + `sanitizeCsvCell`, `SimController` RBAC, discovery helpers, WS `sid` checks, Redis OTP helpers) fix stays completely intact.
- **No untracked files overwritten or deleted:** All 8 pre-existing Firebase/agent items (`.agents/`, `.claude/`, `.firebaserc`, `firebase.json`, `functions/`, `package-lock.json`, `package.json`, `skills-lock.json`) plus all existing Phase 3C grant SQLs, verification scripts, and docs remain untouched.
- **Preserved branch:** `chore/two-persona-pair-device-local` (`179cd47`) untouched.

---

## 8. Database Permission & Migration Dependencies

- **Schema migrations required for B4a:** **NONE (`0`).**
- **New PostgreSQL grants required for B4a:** **NONE (`0`).** Existing disposable grants (`phase3c_runtime_grants.sql`, `phase3c_batch2_runtime_grants.sql`, `phase3c_batch3_runtime_grants.sql`) already cover all tables touched by B4a tests.
- **`tenants` 8-column `UPDATE` grant:** Unchanged (no widening).
- **Production `fleetdb` dependency:** **NONE** — `fleetdb` remains strictly read-only (`fleetdb|17|15|957|0|0|113`).

---

## 9. Precise B4a Acceptance Checklist

- [ ] **Decision #1 (optional before edit):** Confirm whether to commit Batches 1–3 locally as a checkpoint first, OR save a patch backup and apply B4a uncommitted on top.
- [ ] **Decision #2:** Confirm whether `'RESELLER'` should also be removed from `device-onboarding.controller.ts:11,17`, `troubleshooting.module.ts:437`, `gateway.module.ts:380-409`, and `device-compatibility.module.ts:541-583` (recommended: remove from tenant-scoped `device-onboarding` & `troubleshooting`; clarify global read-only catalog policy for `device-compatibility` & `gateway`).
- [ ] All 16 approved B4a source files updated cleanly with zero unrelated refactors.
- [ ] `npx nest build` exits `0`; `npx oxlint --type-aware src` reports `0` warnings / `0` errors.
- [ ] `npx vitest run` passes `100%` (including updated `role-matrix.spec.ts`, `integrations.spec.ts`, `admin.spec.ts`, and new B4a tests).
- [ ] All 5 disposable runtime suites pass (`B3`, `B2`, `B1`, `3B`, `3A` incl. updated `T12` check) on `fleetpulse_phase2_disposable` only.
- [ ] `gitleaks` reports `0` leaks across all modified/new files; `git diff --check` exits `0`.
- [ ] `fleetdb` read-only baseline verified identical: `fleetdb|17|15|957|0|0|113`.
- [ ] All 8 pre-existing untracked Firebase/agent items verified untouched.
- [ ] Stopped **without** committing, pushing, merging, or deploying, awaiting final B4a review.
