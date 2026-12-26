# FleetPulse — Pilot Execution Checklist & Final Approval Packet (Phase 13)

> **Date:** 2026-12-27 | **Branch:** `feat/gps-gateway-audit-hardening` | **Baseline:** `1fa8cea`  
> **Document Preparation vs External Execution:** All **5** Phase 13 packets are **prepared locally**. **ZERO** emails sent, **ZERO** hardware ordered, **ZERO** SIMs activated, **ZERO** AWS resources provisioned, **ZERO** DNS changes, **ZERO** pushes/merges to `main`, `task-2559` untouched.

## 1. Final Readiness Matrix
| Category | Classification | Preparation Status | External Execution Status |
|---|---|---|---|
| **SOFTWARE** | **`GO`** *(internal / native pilot)* | Code, tests (`20/20`, `57/57`), DB bootstrap (`104` tables, `0` drift), PostGIS 3.4.3 disposable test, backup drill complete | Running daemon `task-2559` serves prior commit (not restarted per instructions) |
| **HARDWARE PROCUREMENT** | **`CONDITIONAL`** | [FLEETPULSE_HARDWARE_RFQ_PACKAGE.md](./FLEETPULSE_HARDWARE_RFQ_PACKAGE.md) ready (20-pt table + email draft) | **`NOT SENT`** — `FTM927-Q5AB0` remains `SUPPLY_UNCONFIRMED` |
| **SIM SERVICE** | **`CONDITIONAL`** | [FLEETPULSE_SIM_PROVIDER_SIGNOFF.md](./FLEETPULSE_SIM_PROVIDER_SIGNOFF.md) ready (`telstra.iot` vs `telstra.m2m`, data usage est.) | **`NOT SENT`** — zero SIMs ordered or activated |
| **AWS INFRASTRUCTURE** | **`CONDITIONAL`** | [FLEETPULSE_AWS_STAGING_APPROVAL_PACKAGE.md](./FLEETPULSE_AWS_STAGING_APPROVAL_PACKAGE.md) + `hashicorp/aws v6.75.0` validated (`TF_FMT=0 TF_INIT=0 TF_VALIDATE=0`) | **`NOT DEPLOYED`** — live `terraform plan` `UNVERIFIED` (no AWS creds) |
| **SECURITY** | **`CONDITIONAL`** | Default-deny `JwtAuthGuard`, mandatory `GATEWAY_OSMAND_TOKEN`, AES-256-GCM APN, CSV guard, bounded replay API, `0` critical vulns (`exceljs`/`unzipper` export-only exception **due `2027-03-31`**) | **Vercel token revocation `UNCONFIRMED`** (manual provider action required) |
| **PHYSICAL DEVICE** | **`UNVERIFIED`** | [FLEETPULSE_FIRST_DEVICE_TEST_RUNBOOK.md](./FLEETPULSE_FIRST_DEVICE_TEST_RUNBOOK.md) (21 acceptance cases) | No physical tracker connected |
| **CELLULAR** | **`UNVERIFIED`** | AU Band 28 + Telstra Jul 2026 IPv6 checks documented | No live AU IoT SIM tested |
| **FIELD** | **`UNVERIFIED`** | Incident/recovery + screenshot capture sheet ready | No moving vehicle field run executed |

## 2. Owner Approval Checkboxes (Independent Sign-Off Gates)
- [ ] **Approve 1 — Security:** Confirm previously disclosed Vercel token has been revoked in Vercel Dashboard.
- [ ] **Approve 2 — Hardware RFQ:** Authorize sending the `FTM927-Q5AB0` RFQ email (NO PO yet).
- [ ] **Approve 3 — SIM Inquiry:** Authorize sending the Telstra/Optus/1NCE pilot SIM confirmation inquiry (NO paid activation yet).
- [ ] **Approve 4 — AWS Staging:** Provide target domain + `admin_ip_cidr` + staging AWS credentials + remote state backend; authorize `terraform plan` review, then `terraform apply` (est. ~\$108–\$141/mo without NAT GW).
- [ ] **Approve 5 — Git / Deployment:** Authorize pushing `feat/gps-gateway-audit-hardening`, opening PR to `main`, and running `.github/workflows/ci.yml`.
