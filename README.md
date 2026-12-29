# FleetPulse

**Production-grade multi-tenant Fleet Management & GPS Telematics SaaS**

![Build](https://img.shields.io/badge/Build-Passing-10B981.svg)
![License](https://img.shields.io/badge/License-MIT-0B1E3B.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5%20%7C%206-3178C6.svg)
![Next.js](https://img.shields.io/badge/Next.js-16.5.3-000000.svg)
![NestJS](https://img.shields.io/badge/NestJS-12%20ESM-E0234E.svg)

A unified telematics command platform for real-time GPS tracking, EV battery intelligence, NHVR fatigue compliance, automated reporting, billing, and mobile operations — built for Australian fleets and ready for global expansion.

> **[Hero Screenshot Placeholder]** — Add `docs/assets/dashboard-hero.png` (Executive Dashboard showing 957 live vehicles, 81.19% availability, Fleet Health Score, and analytics).

---

## Why FleetPulse
- **NHVR E-Log Compliance:** Enforces Australian heavy-vehicle fatigue caps (12h drive / 14h work / 8h continuous rest) with automatic violation logging, unlock workflows, and HVNL Schedule 4 DVIR.
- **EV BMS Telemetry:** Dedicated battery management views for electric fleets (voltage, current, SOC/SOH, cell delta, thermal sensor arrays, charger status).
- **Australian Data Residency:** Primary deployment target in AWS Sydney (`ap-southeast-2`), ABN mod-89 validation, GST 10% invoicing (`txcd_10103001`), and Privacy Act 1988 driver consent capture.
- **17 Report Categories:** 118 report templates (68+ live database-backed), server-side PDF/XLSX/CSV exports, saved filters, No-Code Report Builder, and BullMQ cron email delivery.
- **Installable Offline-First PWA:** Multi-strategy Service Worker (30-day / 500-tile map cache), IndexedDB Background Sync, mobile bottom tab bar, safe-area support, and VAPID Web Push alerts.
- **Multi-Region i18n:** `next-intl` localization (`en` / `ne` / `hi`), RTL-safe logical styling, and pluggable regional SMS & payment adapters.

---

## Architecture

```mermaid
flowchart LR
  Clients["Web, Mobile & Customer Clients\n(Infrastructure / Client Devices)"] --> PWA["Next.js 16 PWA\n(FleetPulse)"]
  PWA --> API["NestJS 12 SaaS API\n(FleetPulse)"]
  API --> DB["PostgreSQL 15 & Redis 7\n(Infrastructure)"]
  API --> Engine["Telemetry Engine Docker\n(Infrastructure · Apache 2.0)"]
  Engine --> GPS["GPS Trackers & EVs\n(Hardware Devices)"]
```

---

## Feature Matrix

| Module | Status | Highlights |
|---|---|---|
| **Dashboard** | ✅ | 957-vehicle benchmark, Fleet Health Score (`0–100`), 15 draggable widgets (`@dnd-kit`), count-up KPIs |
| **Compact Navigation** | ✅ | `70px` `#0B1E3B` icon rail (`IconSidebar.tsx`) with hover tooltips, zero-CLS `220px` slide-out submenus (pin persisted), auto-breadcrumbs, mobile `BottomNav` + drawer, scroll-safe Super Admin |
| **Back Office / Admin** | ✅ | Tenant/user/partner/device/vehicle/subscription/support/troubleshoot/log console (`GET /api/admin/health` + structured `AdminAPI` request logging + resilient `ErrorState`/`LoadingSkeleton` UX) |
| **Vehicle Workspace** | ✅ | 18-col `/vehicles` grid, 4-tab `/vehicles/[id]` editor (`General`/`Profile`/`Sensors`/`Document`), 60-sensor catalog + calibration curve, `/pair-device`, `/vehicle-groups`, `CUSTOMER_SIMPLE` mode |
| **Tracking** | ✅ | 3-pane `/tracking` command centre: clickable status cards w/ %, multi-filter toolbar (`@turf/turf` geofence + CSV), 4-level checkbox tree + Choose Columns, MapLibre badges/follow-camera/trail, **19-widget collapsible rail** (`5` in `CUSTOMER_SIMPLE`), top-center `1x–16x` playback dropdown, signed Share QR modal, 26-field Tooltip Widget configurator, OTP security |
| **Reports** | ✅ | 17 categories, PDF/XLSX/CSV exports, BullMQ scheduled digests, Custom Report Builder |
| **BMS** | ✅ | EV pack voltage, current, SOC/SOH, cell delta, 16-probe thermal chart, fleet selector |
| **E-Log** | ✅ | NHVR 12h/14h/8h fatigue rules, 24h/7d/28d cycle rollup, violations & supervisor unlock |
| **DVIR** | ✅ | AU HVNL Schedule 4 inspections, defect heatmap, auto-immobilize on `CRITICAL` defect |
| **Billing** | ✅ | Stripe AU GST 10%, printable Tax Invoice PDFs, 14-day trial, Xero/MYOB & NP/IN adapters |
| **CRM** | ✅ | Ticket intake (WEB/EMAIL/MOBILE), Open/Close/Total triage (`0/94/94`), assignments |
| **Mobile** | ✅ | Expo SDK 52 pnpm monorepo (`@fleetpulse/driver` & `@fleetpulse/manager`) with offline SQLite queue |
| **PWA** | ✅ | `manifest.json`, adaptive maskable icons, `/offline` fallback, Background Sync, VAPID Web Push |

---

## Quick Start

> **Live Vercel Login Note:** Live Vercel login requires **(a)** a reachable HTTPS NestJS backend configured via `NEXT_PUBLIC_API_URL` and **(b)** `node backend/scripts/seed-personas.mjs` run against that backend's `DATABASE_URL` (local `fleetdb`, Supabase Postgres, or AWS RDS); see [docs/DEMO_LOGINS.md](docs/DEMO_LOGINS.md). Until then, demo on `http://localhost:3000`.

```powershell
# 1. Copy environment template and start PostgreSQL, Redis, and optional Telemetry Engine
Copy-Item backend/.env.example backend/.env
docker compose up -d

# 2. Run the NestJS API (:3011) — use bootstrap-fresh-db.mjs on a brand-new empty DB
cd backend && npm ci && npx prisma generate && node scripts/bootstrap-fresh-db.mjs && npm run build && npm run start

# 3. Run the Next.js PWA (:3000)
cd fleet-platform/frontend && npm ci && npm run dev
```

*(On Windows PowerShell 5.1, run commands sequentially on separate lines instead of `&&`. For existing databases with migrations applied, run `npx prisma migrate deploy` instead of `bootstrap-fresh-db.mjs`.)*

### Environment & Verification Commands

- **Backend config template:** [backend/.env.example](backend/.env.example) (never commit `.env`; set `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, and `GATEWAY_OSMAND_TOKEN` in production).
- **Backend checks:** `npx prisma validate`, `npm run lint`, `npm run build`, `npm test` (inside `backend/`).
- **Frontend checks:** `npm run lint`, `npm run build` (inside `fleet-platform/frontend/`).
- **CI workflow:** [.github/workflows/ci.yml](.github/workflows/ci.yml) runs secret/`.env` guards, fresh-DB bootstrap, lint/build/tests, and `npm audit --audit-level=critical`.

### Native GPS Gateway, SIM Lifecycle & Readiness Status

- **Native Protocols (`backend/src/gateway/`):** Teltonika Codec 8/8E (`CRC-16/IBM`), Concox GT06/JM-LL01 (`CRC-ITU`), and OsmAnd HTTP with `PacketReliabilityGuard`, transactional `telemetry_outbox` + BullMQ worker, Redis mutex, and canonical 4D device status.
- **SIM & Onboarding:** SIM inventory/lifecycle (`SimManagementModule`), `MOCK` carrier adapters, AES-256-GCM APN credential encryption, 8-step device onboarding wizard with masked PDF/QR install cards, GPS simulator, and device compatibility catalog.
- **Infrastructure IaC:** [deploy/terraform/](deploy/terraform/) pins `hashicorp/aws v6.75.0` via `.terraform.lock.hcl` with `enable_dualstack_nlb = false` by default (`validation/dualstack-enabled.tfvars.example` documents IPv6 source NAT validation).
- **Honesty & Verification Status:** All synthetic fleet/SIM rows are provenance-tagged (`SEEDED_DEMO` / `SIMULATED_MOCK`). Physical GPS hardware tests, Australian cellular/IPv6 network tests, carrier APIs, AWS staging provisioning, and live field trials remain **UNVERIFIED / NOT PERFORMED**. See [docs/FLEETPULSE_PILOT_GO_NO_GO.md](docs/FLEETPULSE_PILOT_GO_NO_GO.md) and [docs/FLEETPULSE_RELEASE_READINESS.md](docs/FLEETPULSE_RELEASE_READINESS.md).

---

## Tech Stack

| Layer | Technology & Version |
|---|---|
| Frontend PWA | Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`, Tailwind CSS `4.3.3`, MapLibre GL `6.23.0`, Recharts `3.11.3`, `next-intl`, `@dnd-kit`, `cmdk`, `hls.js` |
| Backend API | NestJS `12.0.1` (ESM), TypeScript `6.0.2`, Prisma `5.22.0`, BullMQ `6.9.2`, `ioredis` `6.2.0`, `web-push`, `pdfmake` `0.3.16`, `exceljs` `4.4.0`, `@nestjs/throttler` |
| Database & Cache | PostgreSQL `15-alpine`, Redis `7-alpine` |
| Telemetry Core | Isolated Docker container (`traccar/traccar:6.18.1`, Apache 2.0) |
| Mobile Apps | React Native `0.76.5`, Expo SDK `52`, pnpm workspace |
| Testing & Lint | Vitest `4.1.12`, `oxlint --type-aware`, ESLint `10`, Playwright, `axe-core` |

---

## Open Source Dependencies

FleetPulse relies on unmodified open-source infrastructure services (such as PostgreSQL, Redis, Nginx, and the Apache 2.0 telemetry engine) run as isolated Docker containers. All FleetPulse application logic, APIs, UI, compliance workflows, and mobile apps are original code. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for complete license attributions.

---

## Roadmap
- **Australia (Current Launch Prep):** Sydney `ap-southeast-2` AWS staging package prepared (not provisioned), `FTM927-Q5AB0` primary SKU (`SUPPLY_UNCONFIRMED`; `FMC130-ME3`/`MCIB0` alternatives; `FMB920` excluded as 2G-only in AU), Telstra IoT APN sign-off pending, Stripe AU & SES/Twilio currently in mock/sandbox prep.
- **Nepal:** `NPR`, VAT 13%, eSewa & Khalti payment adapters, Aakash/Sparrow SMS gateways, Nepali (`ne`) UI localization.
- **India:** AWS Mumbai (`ap-south-1`) RDS read replica, `INR`, GST 18%, Razorpay/UPI, MSG91 DLT templates, Hindi (`hi`) localization.
- **Global:** Additional regional read replicas, multi-currency enterprise invoicing, and partner dashcam AI feeds.

---

## License

FleetPulse application code is released under the **MIT License** — see [LICENSE](LICENSE).  
Infrastructure dependencies are licensed separately by their respective authors; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Contact

- **Author:** Bikash Kumar Yadav / FleetPulse
- **Email:** `ops@fleetpulse.com.au`
- **Documentation:** [docs/architecture.md](docs/architecture.md) · [docs/api.md](docs/api.md) · [docs/navigation-redesign.md](docs/navigation-redesign.md) · [docs/admin-api-fixes.md](docs/admin-api-fixes.md) · [docs/tracking-workspace.md](docs/tracking-workspace.md) · [docs/tooltip-widget.md](docs/tooltip-widget.md) · [docs/playback.md](docs/playback.md) · [docs/vehicle-workspace.md](docs/vehicle-workspace.md) · [docs/view-modes.md](docs/view-modes.md) · [docs/sensor-catalog.md](docs/sensor-catalog.md) · [docs/pair-device-guide.md](docs/pair-device-guide.md) · [docs/deployment-aws-sydney.md](docs/deployment-aws-sydney.md)
