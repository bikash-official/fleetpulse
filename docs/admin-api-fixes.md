# FleetPulse — Back Office Admin API & HTTP 503 Fixes

**Updated:** 2026-12-28 | **Branch:** `feat/enterprise-operations-and-backoffice`

## 1. Root Causes of HTTP 503 Errors

1. **Service Worker Offline `503` Synthesis:** [sw.js](../fleet-platform/frontend/public/sw.js) intercepts every failed `GET /api/*` request (e.g. when the local backend `:3011`, Docker PostgreSQL/Redis, or tunnel URL is unreachable) and returns a synthetic **`HTTP 503`** JSON payload (`{ offline: true, message: ... }`). Admin pages previously threw bare `HTTP 503` strings without parsing the JSON reason.
2. **Missing Alias Routes in `AdminController`:** Frontend/operator checks expected `/api/admin/health`, `/api/admin/partners`, `/api/admin/support`, and `/api/admin/troubleshoot`, whereas [admin.module.ts](../backend/src/admin/admin.module.ts) only exposed `/system-health`, `/resellers`, and `/tickets`.
3. **Missing Guarded Error Handling & Request Logging:** Admin handlers lacked unified `try/catch` error formatting and request/latency logging.

## 2. Backend Fixes ([admin.module.ts](../backend/src/admin/admin.module.ts))

- Added **`AdminRequestLoggerMiddleware`** (`AdminAPI` NestJS logger) recording `method`, `path`, `statusCode`, `durationMs`, and `role` (never logs credentials or tokens; flags `>1000ms` queries as `WARN`).
- Added **`runSafe()`** wrapper preserving HTTP `400/401/403/404` while returning structured JSON `500` errors (`ADMIN_QUERY_FAILED`) instead of silent crashes or leaked SQL details.
- Added/verified all Back Office endpoints under `@Roles('SUPER_ADMIN', 'ADMIN', 'OWNER')`:
  - `GET /api/admin/health` *(NEW — backend status, PostgreSQL latency, Redis status + full dependency breakdown)*
  - `GET /api/admin/system-health` *(existing)*
  - `GET /api/admin/customers` *(tenants, portal customers, E-Log unlockers)*
  - `GET /api/admin/users` *(back-office users, customer users, installers, role catalog)*
  - `GET /api/admin/partners` *(NEW alias for `/api/admin/resellers`)*
  - `GET /api/admin/resellers` *(existing)*
  - `GET /api/admin/logs?type=audit|login|device|mobilizer|otp|system` *(existing, hardened)*
  - `GET /api/admin/subscriptions` *(tariff plans, subscriptions, invoices)*
  - `GET /api/admin/support` *(NEW alias for `/api/admin/tickets`)*
  - `GET /api/admin/tickets` *(existing)*
  - `GET /api/admin/troubleshoot` *(NEW read-only system health, faulty devices with masked IMEIs, offline count, recent `DeviceErrorLog`)*
  - `GET /api/admin/overview`, `GET /api/admin/vehicles`, `GET /api/admin/devices` *(existing, hardened)*
- Added unit tests in [admin.spec.ts](../backend/src/admin/admin.spec.ts).

## 3. Frontend Resilience Upgrades

- Created [admin-api.ts](../fleet-platform/frontend/lib/admin-api.ts) parsing JSON `{ message, error, offline }` into actionable `503`, `401`, and `403` messages.
- Created reusable [ErrorState.tsx](../fleet-platform/frontend/components/ErrorState.tsx) (icon, message, Retry button, Contact Support link), [LoadingSkeleton.tsx](../fleet-platform/frontend/components/LoadingSkeleton.tsx) (`aria-busy="true"` table skeleton), and [EmptyState.tsx](../fleet-platform/frontend/components/EmptyState.tsx) re-export.
- Updated [DataTable.tsx](../fleet-platform/frontend/components/ui/DataTable.tsx) and **all 9 `/admin/**` pages** to use `adminFetchJson`, `ErrorState`, `LoadingSkeleton`, and `EmptyState`.
- Bumped Service Worker cache to **`fleetpulse-pwa-v4`** in [sw.js](../fleet-platform/frontend/public/sw.js) with explicit `BACKEND_UNREACHABLE` messaging.

## 4. Scroll-Restoration Note (Next.js 16)

Next.js 16 App Router does **not** support an Angular-style `scrollPositionRestoration: 'disabled'` key in `next.config.ts`. Scroll stability on **Super Admin** navigation is achieved idiomatically using `scroll={false}` on `<Link>` components, preserving `navRef.scrollTop` in `sessionStorage`, and keeping the `70px` `IconSidebar` DOM stable across `/admin/**` transitions.
