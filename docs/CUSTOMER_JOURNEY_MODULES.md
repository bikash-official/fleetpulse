# FleetPulse — Customer Journey Modules (Phases 1–10)

## Additive Migration
- Migration: `backend/prisma/migrations/20261226170000_customer_journey_all_phases/migration.sql`
- Pure additive (`0 DROP`, `957` benchmark vehicles untouched).
- New models: `GpsDeviceModel`, `SimCard`, `DeviceInstallation`, `OnboardingStep`, `ServiceSchedule`, `ServiceRecord`, `VehicleComplianceRecord`, `UserSession`, `FuelTheftEvent`, `FuelCardTransaction`, `TollTransaction`, `ZapierSubscription`.
- Extended models: `Tenant` (audit retention, IP whitelist), `User` (TOTP 2FA, backup codes, session timeout), `GpsDevice` (serialNumber, modelId), `Driver` (medical expiry, RFID tag, emergency contact, address, DOB, RAG score, behaviorBreakdown), `Trip` (origin/destination/stops/planned/actual/fuel/cost/approval).

## New Backend Modules & Endpoints
| Phase | Module | Routes |
| --- | --- | --- |
| 1 | `DeviceOnboardingModule` | `GET /api/onboarding/device-models`, `GET /api/onboarding/carriers`, `GET/POST /api/onboarding/devices`, `GET .../export`, `POST .../bulk`, `POST .../assign-vehicle`, `POST .../assign-sim`, `GET .../config-card` (**real PDF + QR code**), `GET/POST/PATCH /api/onboarding/sim-cards`, `POST .../bulk`, `GET/POST/PATCH /api/onboarding/installations`, `PATCH .../complete`, `GET/POST /api/onboarding/progress` |
| 3 | `DriversV2Module` | `GET /api/drivers-v2`, `GET /leaderboard`, `GET /:id`, `POST /`, `PATCH /:id`, `POST /bulk`, `POST /auto-suspend-expired`, `DELETE /:id` |
| 4 | `OperationsModule` | `POST /api/operations/trips`, `PATCH .../approve`, `GET/POST /api/operations/maintenance/schedules`, `GET/POST /api/operations/maintenance/records`, `GET/POST /api/operations/compliance` |
| 5 | `BillingModule` (upgraded) | Real `stripe` SDK checkout (when `STRIPE_SECRET_KEY=sk_...`, mock fallback locally), `POST /api/billing/portal`, `GET /api/billing/invoices/:id/pdf` (**real GST 10% PDF**) |
| 7 | `SecurityModule` | `GET /api/security/2fa/status`, `POST /setup` (**RFC 6238 TOTP + QR + backup codes**), `POST /verify`, `POST /disable`, `GET /audit-logs`, `GET /audit-logs/export`, `PATCH /retention`, `GET/DELETE /sessions`, `PATCH /sessions/timeout`, `GET /export-my-data` (APP 12 / GDPR JSON), `GET/PATCH /ip-whitelist` |
| 8 | `AnalyticsPlusModule` | `GET /api/analytics/fleet-health` (40/30/20/10), `GET /fuel-theft`, `POST /fuel-theft/scan`, `PATCH /fuel-theft/:id/status`, `GET /cost-per-km` |
| 10 | `IntegrationsModule` | `GET /api/integrations/fuel-cards`, `POST .../import`, `POST .../:id/reconcile`, `GET/POST /tolls`, `GET/POST/DELETE /zapier/subscriptions` |

## New Frontend Pages
- Phase 1: `/onboarding`, `/devices`, `/sim-cards`, `/installations`
- Phase 3: `/drivers` (upgraded with RAG leaderboard, coaching tips, Add Driver, detail drawer, auto-suspend expired)
- Phase 4: `/maintenance` (upgraded with service schedules & cost records), `/compliance`
- Phase 6: `apps/eas.json` production EAS config (`driver` & `manager` Expo apps)
- Phase 7: `/security`, `/audit-logs`
- Phase 8: `/analytics`
- Phase 9: `/help`
- Phase 10: `/integrations`

## Seed Data (`backend/scripts/seed-customer-journey.mjs`)
- 8 GPS device models (Teltonika FMB920/FMB140/FMC130, Concox JM-LL01/GT06, Queclink GV75, CalAmp LMU-3030, Ruptela FM-Eco4)
- 4 AU carriers (Telstra IoT, Optus IoT, Vodafone IoT, 1NCE)
- 12 SIM cards (2 >80% usage alert)
- 6 installations across Kanban statuses
- 6 service schedules + 6 service records + 18 compliance records (rego/insurance/inspection)
- 3 fuel theft events, 8 fuel card transactions (Ampol/BP/Caltex/Viva), 8 toll transactions (Linkt/E-Toll/NorthConnex)
- **957 benchmark vehicles preserved exactly.**

## Honest AU Commercial Launch GO/NO-GO Matrix
| Area | Status | Notes / Blocker |
| --- | --- | --- |
| Device Onboarding + QR Install Card PDF | **GO** | End-to-end DB + QR PDF + Kanban working |
| Multi-tenant PostgreSQL & 957 Benchmark | **GO** | 10 pure additive migrations applied |
| Driver Management + RAG + Privacy Consent | **GO** | Live scoring, auto-suspend expired licences |
| Maintenance Schedules & Compliance Expiries | **GO** | 30/60/90-day alerts operational |
| Enterprise Security (TOTP 2FA, Audit CSV, Data Export, IP Allowlist) | **GO** | Pure `node:crypto` RFC 6238 TOTP + QR verified |
| Stripe Billing & GST 10% Tax Invoice PDF | **CONDITIONAL (NO-GO until live keys)** | Code uses real `stripe` SDK; needs `sk_live_...`, `STRIPE_WEBHOOK_SECRET`, and ABN verification |
| Permanent Cloud Hosting (`ap-southeast-2`) | **NO-GO (currently temp tunnel)** | Currently running on local PC + Cloudflare Quick Tunnel; move backend/Postgres/Redis/telemetry engine to AWS Sydney |
| Mobile App Store Launch (EAS) | **NO-GO (requires signing accounts)** | `apps/eas.json` configured; needs Apple Developer (A$149/yr) & Google Play (A$35) accounts + FCM service account |
| External Paid APIs (Xero/MYOB live OAuth, Google Routes, Crisp/Tawk.to, Zapier app review) | **CONDITIONAL** | Schemas & adapters ready; live OAuth credentials & third-party app reviews required |
| Physical GPS Hardware Bench Test | **PENDING** | Verify Teltonika FMB920 on TCP `5027` & Concox on TCP `5023` when hardware arrives |
