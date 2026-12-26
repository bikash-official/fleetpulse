# FleetPulse — Phase 0 Backend API Mapping

**Server:** NestJS 12 ESM (`backend/src/`), `PORT=3011` (`backend/.env`).  
**API Base:** `/api/...` (note: **no `/api/v1/` versioning yet**).  
**Total Modules:** `29` directories (`84` TypeScript files).  
**Total Decorated HTTP Routes:** `210` + `1` WebSocket endpoint (`/ws/positions`).

---

## Global Request Pipeline (`main.ts` + `app.module.ts`)

1. `RequestIdMiddleware` — attaches `x-request-id` correlation header.
2. `JwtAuthMiddleware` — verifies HS256 JWT when `Authorization: Bearer <token>` is present. **Defects:**
   - Falls back to hardcoded dev secret literal if `JWT_SECRET` env var is missing or `<16` chars (`JWT_SECRET` is currently **absent** from `backend/.env`!).
   - Calls `next()` on requests **without** an `Authorization` header (leaving tenant resolution to `@TenantId()`, which defaults to `DEFAULT_TENANT_ID` outside `NODE_ENV=production`).
3. `ThrottlerGuard` (`APP_GUARD`) — global `120 req/min` rate limit (tighter overrides on auth/exports).
4. **Missing:** Global `ValidationPipe` (`class-validator`/`class-transformer`/`zod` not installed).
5. **Missing:** Global `RolesGuard` / `PermissionsGuard` and global `ApiKeyGuard` for scoped developer keys.
6. `HttpExceptionFilter` — normalized JSON errors without stack-trace leakage.
7. `@nestjs/observe` — observability instrumentation (`serviceId: 'fleetpulse-backend'`).

---

## Complete Controller & Route Inventory (210 Routes)

| Module / File | Prefix | Count | Routes |
|---|---|---:|---|
| `app.controller.ts` | `/api` | 1 | `GET /health` |
| `admin/admin.module.ts` | `/api/admin` | 2 | `GET /overview`, `PATCH /tenants/:id/status` |
| `alerts/alerts.controller.ts` | `/api/alerts` | 9 | `GET /`, `GET /counts`, `POST /:id/ack`, `GET /rules`, `POST /rules`, `PATCH /rules/:id`, `DELETE /rules/:id`, `POST /rules/:id/test-send`, `GET /email-logs` |
| `auth/auth.controller.ts` | `/api/auth` | 5 | `POST /register`, `POST /login`, `POST /refresh`, `POST /change-password`, `GET /me` |
| `enterprise/tier3.module.ts` (`SsoController`) | `/api/auth/sso` | 4 | `GET /config`, `PATCH /config`, `GET /:provider`, `POST /callback` *(mock)* |
| `billing/billing.controller.ts` | `/api/billing` | 6 | `GET /entitlements`, `GET /invoices`, `POST /checkout` *(mock)*, `POST /change-plan`, `POST /webhook`, `POST /dunning/run` |
| `bms/bms.module.ts` | `/api/bms` | 4 | `GET /vehicles`, `GET /latest`, `GET /history/:vehicleId`, `POST /` |
| `cargo-safety/cargo-safety.module.ts` | `/api` | 8 | `GET /load`, `GET /load/chart`, `POST /load`, `GET /sos/active`, `POST /sos`, `GET /attendance`, `POST /attendance/check-in`, `POST /attendance/check-out` |
| `charts/charts.controller.ts` | `/api/charts` | 16 | `fleet-status`, `availability`, `data-frequency`, `brand-model`, `object-group`, `application-usage`, `tickets-status`, `inactive-buckets`, `faulty-error-codes`, `devices-vs-project`, `email-log`, `web-vs-mobile`, `speed-time/:vehicleId`, `battery-dist`, `voltage-dist`, `work-hours` |
| `cloud-download/cloud-download.controller.ts` | `/api/cloud-downloads` | 4 | `GET /`, `POST /`, `GET /:id/file`, `DELETE /:id` *(local disk)* |
| `crm/crm.controller.ts` | `/api/crm` | 5 | `GET /stats`, `GET /tickets`, `POST /tickets`, `PATCH /tickets/:id`, `DELETE /tickets/:id` |
| `dashboard/dashboard.controller.ts` | `/api/dashboard` | 4 | `GET /metrics`, `GET /summary`, `GET /vehicles`, `GET /charts` |
| `dashboard/layouts.controller.ts` | `/api/dashboard/layouts` | 4 | `GET /`, `POST /`, `PATCH /:id`, `DELETE /:id` |
| `developer/developer.module.ts` | `/api/developer` | 8 | `GET /openapi.json` (`3.1.0`), `GET /scopes`, `POST /api-keys/verify`, `GET /webhooks`, `POST /webhooks`, `DELETE /webhooks/:id`, `POST /webhooks/:id/test`, `GET /webhooks/deliveries` |
| `documents/documents.module.ts` | `/api/documents` | 3 | `GET /`, `POST /`, `DELETE /:id` |
| `elog/elog.controller.ts` | `/api/elog` | 7 | `GET /entries`, `POST /entries`, `GET /violations`, `GET /unlock-requests`, `POST /unlock-requests`, `PATCH /unlock-requests/:id`, `GET /cycles` |
| `enterprise/tier1.module.ts` (`DvirController`) | `/api/dvir` | 7 | `GET /components`, `GET /`, `GET /vehicle/:id/history`, `GET /defects/summary`, `POST /`, `POST /:id/submit`, `POST /:id/review` |
| `enterprise/tier1.module.ts` (`AccountingController`) | `/api/accounting` | 4 | `GET /status`, `POST /connect` *(mock)*, `PATCH /mapping`, `POST /sync-invoice/:id` *(mock)* |
| `enterprise/tier2.module.ts` (`VideoController`) | `/api/video` | 5 | `GET /devices`, `GET /events`, `POST /upload` *(local disk)*, `POST /webhook` *(simulated AI)*, `POST /events/:id/review` |
| `enterprise/tier2.module.ts` (`ShipmentsController`) | `/api/shipments` | 4 | `GET /customers`, `GET /`, `GET /:id`, `POST /:id/pod` |
| `enterprise/tier2.module.ts` (`RoutesController`) | `/api/routes` | 3 | `GET /`, `POST /optimize` *(Haversine)*, `POST /:id/dispatch` |
| `enterprise/tier3.module.ts` (`MaintenanceController`) | `/api/maintenance` | 3 | `GET /predictions`, `POST /predictions/recompute` *(returns count)*, `POST /predictions/:id/schedule` |
| `enterprise/tier3.module.ts` (`CustomReportsController`) | `/api/custom-reports` | 3 | `GET /`, `POST /`, `DELETE /:id` |
| `enterprise/tier3.module.ts` (`OnboardingController`) | `/api/onboarding` | 2 | `GET /status`, `PATCH /progress` |
| `fuel/fuel.module.ts` | `/api/fuel` | 5 | `GET /`, `GET /latest/:vehicleId`, `GET /history/:vehicleId`, `POST /`, `PATCH /:id` |
| `insights/insights.module.ts` | `/api/insights` | 1 | `GET /health-score` |
| `mock-data/mock-data.controller.ts` | `/api/mock-data` | 2 | `POST /seed`, `POST /tick` *(no env/auth guard!)* |
| `notifications/web-push.controller.ts` | `/api/notifications` | 5 | `GET /vapid-public-key`, `GET /subscriptions`, `POST /subscribe`, `DELETE /subscribe`, `POST /test-push` *(real VAPID)* |
| `obd/obd.module.ts` | `/api/obd` | 4 | `GET /`, `GET /latest/:vehicleId`, `GET /history/:vehicleId`, `POST /` |
| `reports/reports.controller.ts` | `/api/reports` | 11 | `GET /categories`, `GET /filters/options`, `GET /saved-filters`, `POST /save-filter`, `DELETE /saved-filters/:id`, `GET /schedules`, `POST /schedule`, `POST /schedules/:id/run`, `DELETE /schedules/:id`, `GET /:category/:type/export`, `GET /:category/:type` |
| `rfid/rfid.module.ts` | `/api/rfid` | 2 | `GET /`, `POST /` |
| `seed/seed.controller.ts` | `/api/seed` | 1 | `POST /full-fleet` *(no env/auth guard!)* |
| `settings/settings.controller.ts` | `/api/settings` | 46 | Users, objects, alert-rules, drivers/assign, announcements, reminders, expense-categories, geofences, technicians/tasks/leaves, tariff-plans, parts, vendors, api-keys, addresses, audit-logs, invoices, customisation, region-config, terms/accept, sub-users, `devices/provision` |
| `settings/vehicles-bulk.controller.ts` | `/api/vehicles` | 2 | `POST /bulk`, `POST /bulk/upload` |
| `telemetry/telemetry-engine.controller.ts` | `/api/telemetry` | 7 | `GET /health`, `GET /devices`, `GET /positions`, `GET /routes`, `POST /commands`, `GET /commands`, `GET /device-health` |
| `temperature/temperature.module.ts` | `/api/temperature` | 3 | `GET /`, `GET /latest/:vehicleId`, `POST /` |
| `realtime/positions-ws.service.ts` | `/ws/positions` | WS | **Unauthenticated** query-param `?tenantId=` subscription! |

---

## Missing API Surfaces Needed for Target Spec (`A`–`AF`)

- **Fuel (Phase 6):** Extend `FuelModule` (controller + dedicated `FuelService` + DTOs) with pagination, filtering, `DELETE`/void, receipt upload, duplicate detection, consumption analytics, sensor reading/calibration CRUD, `FuelAdjustment` request/approve/reject workflow (preserving raw records), trend/economy endpoints, and fuel anomaly alerts.
- **SIM & Carrier APIs (Phase 3):** `/api/sim/*`, `/api/carriers/*`, consent tracking, location request audit logs, provider usage/error logs.
- **Vehicles, Expenses, Trips, Parts/Vendors, Technicians (Phases 3, 8, 9):** Dedicated REST endpoints with validation, pagination, approvals, and audit trails rather than overloading `SettingsController`.
- **Resellers & RBAC (Phases 2, 16):** `/api/resellers/*`, `/api/roles/*`, `/api/branches/*`, `/api/sessions/*`.
- **Alert Escalation & Resolution (Phase 5):** Wire `AlertsService` → `NotificationsService`, add cooldown/dedup, recipients, escalation policies, resolve endpoint, and full 16-event rule evaluation.
