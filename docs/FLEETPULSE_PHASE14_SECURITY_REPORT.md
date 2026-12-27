# FleetPulse — Phase 14 Security Report

- **Date:** 2026-12-27
- **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. New Security Defects Found & Fixed in Phase 14

| Finding | Severity | Root Cause | Fix | Live Verification |
|---|---|---|---|---|
| **P14-S1** | **CRITICAL** | `POST /api/billing/webhook` had no `@Roles`/signature verification and defaulted `tenantId` to `'tenant_fleetpulse_sydney'`. | Added `@Public()` for Stripe delivery + strict fail-closed `STRIPE_WEBHOOK_SECRET` check (`503` in strict/prod, `401` otherwise), required `stripe-signature` + `stripe.webhooks.constructEvent`, required explicit `tenantId`. | Live: unconfigured webhook → **`HTTP 503`**; Vitest `phase14-hardening.spec.ts` |
| **P14-S2** | **HIGH** | `POST /api/billing/dunning/run` lacked `@Roles(...)`. | Restricted to `@Roles('SUPER_ADMIN','OWNER','ADMIN')`. | Live: `DRIVER` → **`HTTP 403`** |
| **P14-S3** | **HIGH** | `PositionsWsService` only rejected anonymous WS connections when `NODE_ENV === 'production'`, allowing anonymous WS under `STRICT_AUTH=true`. | Enforced `4401` close under `NODE_ENV === 'production' \|\| STRICT_AUTH === 'true' \|\| ALLOW_HEADER_TENANT === 'false'`; masked `DeviceStatusBroadcast.imei`. | Live: anon WS → **`closeCode=4401`**, JWT WS → **`auth=true`** |
| **P14-S4** | **HIGH** | `POST /api/integrations/zapier/subscriptions` accepted loopback/private/metadata HTTPS URLs (SSRF risk). | Blocked `localhost`, `127.0.0.1`, `::1`, `169.254.*`, `10.*`, `192.168.*`, `172.16-31.*`, `.local`, `.internal`. | Live: `169.254.169.254` → **`HTTP 400`**; Vitest |
| **P14-S5** | **MEDIUM** | `fuel-cards/import` persisted full `cardNumber`. | Masked to `****-XXXX` on import. | `oxlint=0`, `nest build=0` |
| **P14-S6** | **MEDIUM** | `tier1.module.ts` `encryptToken()` fell back to hardcoded `'fleetpulse-local-enc-key'` even in production. | Throws `BadRequestException` in `production` / `STRICT_AUTH=true` if `ACCOUNTING_ENC_KEY` is missing. | `oxlint=0`, `nest build=0` |
| **P14-S7** | **MEDIUM** | `billing.service.ts` hardcoded `vercel.app` redirect URLs. | Replaced with `process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000'`. | `oxlint=0`, `nest build=0` |

## 2. Retained Controls (Phases 12–13)
- Default-deny `JwtAuthGuard`, unconditional `assertAdmin()`, `@Roles` on `POST /api/telemetry/commands`, no optimistic `isImmobilized` mutation, `bcrypt` cost 12 in `settings.service.ts`, 512 KB CSV guard + formula-injection neutralization, consistent `••••XXXX` IMEI/SIM masking (`rawLeaks=0`, `nestedLeak=false`), zero `passwordHash` leaks, zero `dangerouslySetInnerHTML`/`innerHTML`.
- **Dependency Audit:** Frontend **`0` vulns**; Backend **`0` critical / `2` unreachable high (`exceljs`/`unzipper`, review due `2027-03-31`) / `1` moderate / `2` low (`total: 5`)**.
- **Gitleaks:** Run post-commit on `origin/main..HEAD` (expected `0` leaks).

## 3. Remaining External Security Items
- **Traccar `:8082` (`F-10`):** First admin not initialized (`AUTHENTICATION_REQUIRED`).
- **Billing webhook raw body:** In production Stripe deployment, enable Express `rawBody: true` so `stripe.webhooks.constructEvent` validates the exact wire payload bytes.
- **Previously disclosed Vercel access token:** Revocation in Vercel Dashboard remains **`UNCONFIRMED`**.
- **Production `.env` checklist:** Set `NODE_ENV=production`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`, `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, `ACCOUNTING_ENC_KEY`, `GATEWAY_OSMAND_TOKEN`, and `STRIPE_WEBHOOK_SECRET`.
