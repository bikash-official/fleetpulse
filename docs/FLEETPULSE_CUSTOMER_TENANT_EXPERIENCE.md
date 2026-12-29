# FleetPulse — Customer Tenant Experience

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Core Guarantee:** Every customer company operates in an independent, branded workspace scoped strictly by verified JWT + `UserMembership` + database RLS. No tenant can ever observe another tenant, and no `COMPANY_ADMIN` or `COMPANY_OWNER` can escalate to FleetPulse platform-owner or unrelated billing-account privileges.

---

## 1. Customer Persona & Role Boundary Matrix

| Role | Operational Tenant Scope | Billing Scope (Target Separate RBAC) | Hard Denials |
|---|---|---|---|
| `COMPANY_OWNER` | Full own-tenant management, ownership transfer, security, users, fleet | `BILLING_OWNER` **only if independent** (not auto-granted on reseller-sponsored accounts!) | No `/api/admin/*`, no protocol/port registry writes, no sibling tenants |
| `COMPANY_ADMIN` | Users, memberships (≤ own rank), security, fleet, reports | None unless explicitly added to `BillingAccountMember` | Cannot modify `COMPANY_OWNER`, cannot manage billing/ownership |
| `MANAGER` (Dispatcher/Ops) | Fleet ops, tracking, alerts, trips, reports, SIM locate/consent | None | Cannot invite admins, change security settings, or create SIM carriers/resources |
| `STAFF` / `DRIVER` | Assigned vehicle views, DVIR, eLog, SOS, limited reports | None | Denied SIM endpoints (`B3-08`), security settings, billing, admin |
| `RESELLER` (Billing Partner) | **NONE by default** (unless invited via explicit tenant `UserMembership`!) | `BillingAccountMember` on own reseller `BillingAccount` | **Denied GPS, vehicles, drivers, telemetry, reports, documents** |

---

## 2. Complete 26-Capability Customer Workspace Evaluation

| # | Capability | Exists Today? | Frontend Route(s) | Backend Module / Status | Tenant-Isolation & UX Notes |
|---:|---|---|---|---|---|
| 1 | Company profile | **Yes** | `/settings/general`, `/settings/profile` | `settings` (`Not wired`, `dir=61`) | Must wrap in `withTenantContext` + explicit column allowlist RPC |
| 2 | Branding & logo | **Yes** | `/settings/general` | `settings` (`Not wired`) | Logo upload must validate MIME/size + store under `tenantId/` S3 prefix; sanitize CSS/color hex |
| 3 | Custom tracking domain | **Partial** | Not exposed as self-serve UI yet | `tenant_domains` schema (`FORCE RLS` in disp.) | Add self-serve DNS TXT verification wizard showing pending/verified/TLS status; **never** authorize via hostname |
| 4 | Company administrators | **Partial** | `/settings/general`, `/security` | `auth` (`Partial`), `security` (`Verified`) | Prevent removing/demoting last active `COMPANY_OWNER` |
| 5 | User invitations | **Yes** | `/settings/general` | `auth/invitations.controller.ts` (3B `R5` PASS) | Single-use hashed token, email match enforced, MFA bypass blocked |
| 6 | Roles & permissions | **Yes** | `/settings/general`, `/security` | `auth/roles.ts` | Enforce strict `COMPANY_OWNER` > `COMPANY_ADMIN` > `MANAGER` > `STAFF`/`DRIVER`; fix `RESELLER` leakage |
| 7 | Branches & locations | **Partial** | `/addresses`, `/settings/master` | `addresses` (`Verified`), `settings` (`Not wired`) | `Branch` model exists; unify branch scoping on vehicle/driver/user filters |
| 8 | Vehicles | **Yes** | `/vehicles`, `/vehicles/[id]`, `/vehicle-groups` | `vehicles` (`Partial`, `dir=2` catalog) | `B3-01/02` PASS; hide raw IMEI/port fields from customer `OWNER`/`MANAGER` Add Vehicle flow |
| 9 | GPS devices | **Yes** | `/devices`, `/device-health`, `/pair-device`, `/installations` | `device-onboarding` (`Partial`), `device-status` (`Partial`) | Consolidate duplicate `/devices` vs `/device-health` nav; restrict raw ports/protocols to `SUPER_ADMIN` |
| 10 | Drivers | **Yes** | `/drivers`, `/drivers-and-safety`, `/coaching`, `/dvir`, `/eld-logs`, `/elog` | `drivers` (`Verified`); `coaching`/`eld`/`elog` (`Not wired`) | Drivers scoped by `assignedVehicleId`; cross-tenant `driverId` fail-closed fixed (`B3-03`) |
| 11 | Trips & playback | **Yes** | `/trips`, `/playback`, `/routes` | `trips` (`Verified`), `routing` (N/A) | `FORCE RLS` on `trips` in disp.; ensure `positions` playback always checks vehicle ownership |
| 12 | Live tracking | **Yes** | `/tracking`, `/share/[token]` | `vehicles/tracking-workspace` (`Partial`), `realtime` (`Partial`) | `status-bar`/`tree` delegate to `DashboardService` (`Not wired` — next priority!). Public share link is HMAC-signed, opted-in fields only, no WS |
| 13 | Alerts | **Yes** | `/alerts` | `alerts` (`Partial`, `dir=12`) | BullMQ worker wired (3A); REST CRUD must be wrapped in Batch 4 |
| 14 | Geofences | **Yes** | `/geofences`, `/settings/geofences` | `gateway` evaluator + `settings` (`Not wired`) | PostGIS spatial queries must filter `tenantId` before geometry predicates |
| 15 | Reports | **Yes** | `/reports`, `/custom-reports` | `reports` (**Verified**, `dir=0`); `tier3` (`Not wired`) | `B3-03/04` PASS (`sanitizeCsvCell` `CWE-1236`); consolidate duplicate `custom-reports` in `tier3` |
| 16 | Maintenance | **Yes** | `/maintenance`, `/work-orders`, `/parts`, `/parts-inventory`, `/tyres`, `/technicians` | `work-orders`, `tyres`, `predictive-maintenance`, `tier3` (`Not wired`) | Consolidate `/parts` vs `/parts-inventory`; wrap all tables in `withTenantContext` |
| 17 | Fuel | **Yes** | `/fuel/*` (10 pages!), `/fuel-cards` | `fuel` (`Not wired`, `dir=53`), `fuel-cards` (`Verified`) | High-priority P0 monolith to wrap in Batch 4/Consolidation |
| 18 | Expenses | **Yes** | `/expenses`, `/finance` | `expenses` (`Verified`) | `vehicleId` cross-tenant check verified (`B1 C9`) |
| 19 | Integrations | **Yes** | `/integrations` | `integrations` (`Verified`) | Show honest connection status (`CONNECTED` vs `DISCONNECTED` / `NOT_CONFIGURED`) — never fabricate Xero/MYOB sync |
| 20 | API credentials | **Yes** | `/developer`, `/settings/developer` | `developer` (`Verified`) | Scoped hashed API keys, rate-limited per tenant (`apiQuotaPerMin` enforcement pending) |
| 21 | Webhook subscriptions | **Yes** | `/developer`, `/settings/developer` | `developer` (`Verified`) | `enc:v1:` AES-256-GCM secret, omitted on list, SSRF-guarded (`ssrf-guard.ts`), corrupt ciphertext fails closed |
| 22 | Subscription details | **Partial** | `/settings/billing` | `billing` (`Partial`) | **UX Split Needed:** Independent tenant sees plan + manage portal. Reseller-sponsored tenant sees **"Managed by [Reseller Name] — contact your provider for plan changes"** (NO wholesale price, NO sibling list!) |
| 23 | Invoices | **Partial** | `/invoices` (and `/ledger` redirect) | `billing` (`Partial`) | Preserve safe `window.print()` CSS (0 `document.write`); show `LEGACY_DIRECT` / `STRIPE_MIRROR` only — never reseller wholesale PDF |
| 24 | Usage & quota visibility | **Partial** | `/settings/billing` (basic counts) | `billing.service.ts:81` | Add honest vehicle/device/user/storage/API usage meters with soft-warning banners (80%/95%) before hard cap enforcement |
| 25 | Security settings | **Yes** | `/security` | `security` (`Verified`) | MFA, sessions, retention, IP allowlist verified (`B1 C8`, `B2 B2-09`); enforce IP allowlist in auth middleware consistently |
| 26 | Audit logs | **Yes** | `/audit-logs` | `security` (`Verified`) | Tenant-scoped only; never expose platform-admin internal notes or cross-tenant events |

---

## 3. Multi-Company UX & View-Mode Hygiene

- **Tenant Switcher:** Powered by Phase 3B `UserMembership` + `POST /api/auth/switch-tenant`, which revokes the prior session (`sid`) immediately so stale tokens return `401` (`R4` PASS). Also wire `PositionsWsService.disconnectSession()` so live sockets drop instantly instead of waiting up to `5s`.
- **Two View Modes (`FULL` / `CUSTOMER_SIMPLE`):** Preserved per user/tenant via `ViewModeService` (`tenants.viewMode` intentionally still denied `42501` under `fp_app_runtime` until Phase 3D RLS/RPC).
- **Consolidated Route Cleanup (Future UI Polish):** Deduplicate `/video` vs `/video-telematics`, `/sim` vs `/sim-cards` vs `/sim-management`, `/parts` vs `/parts-inventory`, and `/devices` vs `/device-health` using server redirects so customers never see competing screens.
