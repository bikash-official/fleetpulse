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
| **Tracking** | ✅ | `Company → Branch → Vehicle` tree, live WebSocket `/ws/positions`, MapLibre clusters, tool rail, detail drawer |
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

```powershell
# 1. Start PostgreSQL, Redis, and the isolated Telemetry Engine container
docker compose up -d

# 2. Run the NestJS API (:3011)
cd backend && npm install && npx prisma migrate deploy && npm run build && npm run start

# 3. Run the Next.js PWA (:3000)
cd fleet-platform/frontend && npm install && npm run dev
```

*(On Windows PowerShell 5.1, run commands sequentially on separate lines instead of `&&`.)*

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
- **Australia (Current Launch):** Sydney `ap-southeast-2`, FMB920 + 1NCE hardware field rollout, Stripe AU, SES/Twilio live activation.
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
- **Documentation:** [docs/architecture.md](docs/architecture.md) · [docs/api.md](docs/api.md) · [docs/deployment-aws-sydney.md](docs/deployment-aws-sydney.md)
