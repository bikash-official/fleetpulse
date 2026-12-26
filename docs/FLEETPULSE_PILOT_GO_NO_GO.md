# FleetPulse — Pilot GO / NO-GO Decision Matrix (Phase 12)

> **Date:** 2026-12-27 | **Branch:** `feat/gps-gateway-audit-hardening` | **Baseline:** `a4306ac`

## Comprehensive Verification Matrix
| Layer | Capability | Status | Evidence / Notes |
|---|---|---|---|
| **Software** | Backend build / type-aware lint / `vitest` (`20/20`, `57/57`) | **`WORKING`** | Green in Phase 11 (`a4306ac`); no app code modified in Phase 12 |
| **Software** | Native-only pilot mode (`DISABLE_POLLER=true`, `GATEWAY_ENABLED=true`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false`) | **`WORKING`** | Verified in `gateway.module.ts`, `position-poller.service.ts`, `jwt-auth.guard.ts` |
| **Software** | Outbox + BullMQ retained `jobId` replay + `AuditLog` + `@Throttle` | **`WORKING`** | `phase10-validation.spec.ts` + `phase11-replay-and-security.spec.ts` |
| **Database** | Existing `fleetdb` (`957` vehicles, `13/13` migs, provenance tagged) | **`WORKING`** | Untouched |
| **Database** | Clean-install bootstrap (`00_baseline.sql` + `bootstrap-fresh-db.mjs`) | **`WORKING`** | Tested on `fleetdb_p9_fresh` (`104` tables, 0 drift) & `fleetdb_p9_clone` (`exit 2` guard) |
| **Database** | Backup & restore drill (`pg_dump` → disposable DB) | **`WORKING`** | `2,038,386 B`, `104` tables, `13` migs, `1094` positions restored |
| **Database** | PostGIS 3.4.3 spatial queries & GiST index | **`WORKING`** *(disposable)* / **`MISSING`** *(local compose)* | Verified in `postgis/postgis:15-3.4-alpine`; enable on AWS RDS via admin role |
| **Security** | Default-deny JWT + mandatory `GATEWAY_OSMAND_TOKEN` + AES-256-GCM APN | **`WORKING`** | Unit/failure-injection verified |
| **Security** | Disclosed Vercel token revocation | **`MISSING`** | **User must revoke in Vercel Dashboard** |
| **Security** | `exceljs@4.4.0` → `unzipper` high exception | **`PARTIALLY_WORKING`** | Export-only (`writeBuffer()`), unreachable; **reassess before `2027-03-31`** |
| **Infra** | Terraform `1.9.8` + `hashicorp/aws ~> 6.0` (disabled & enabled dual-stack NLB) | **`WORKING`** *(IaC)* | See `TERRAFORM_PROVIDER_AND_DUALSTACK_CERTIFICATION.md` |
| **Infra** | Live AWS Sydney staging, DNS `A`/`AAAA`, TLS, VPN | **`UNVERIFIED`** | Not provisioned (explicit approval required) |
| **Optional** | Traccar `6.18.1` REST (`/api/devices`) | **`BROKEN`** | `HTTP 401` locally; bypassed cleanly by `DISABLE_POLLER=true` |
| **External** | Carrier APIs / Stripe / SMS / SES / Xero / MYOB | **`MOCKED`** | Explicit `MOCK` mode (`providerExecuted: false`) |
| **Hardware** | `FTM927-Q5AB0` distributor procurement | **`UNVERIFIED`** | `SUPPLY_UNCONFIRMED`; RFQ checklist ready |
| **Cellular** | AU IoT SIM + written APN (`telstra.iot` vs `telstra.m2m`) | **`UNVERIFIED`** | Checklist + data-usage table ready |
| **Field** | Physical Test A (21 acceptance cases) | **`UNVERIFIED`** | Template ready; zero results fabricated |

## Final Pilot Verdict
- **Commercial AU Launch / Paid Customer Pilot:** **`NO-GO`**
- **Hardware Procurement RFQ & AWS Staging Approval Request:** **`GO`** (pending written approval to order 1–2 `FTM927-Q5AB0` units, activate 1 AU IoT SIM, revoke Vercel token, and run `terraform apply` on AWS Sydney `ap-southeast-2`).
