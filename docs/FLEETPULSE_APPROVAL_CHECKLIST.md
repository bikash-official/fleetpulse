# FleetPulse — Product-Owner Approval Checklist

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Current State:** Research, full read-only audit, and 13 architecture deliverables completed. **Zero code, schema, migration, DB, DNS, or AWS changes executed in this session.**

---

## A. Immediate Decisions Needed Before Next Implementation Turn

| # | Decision Item | Options | Recommended | Status |
|---:|---|---|---|---|
| 1 | **Git checkpoint for Phase 3C Batches 1–3** | (a) Commit Batches 1–3 locally as one checkpoint before starting Batch 4; (b) Keep uncommitted until all of 3C finishes | **(a)** Clean local checkpoint (`no push`) keeps diffs auditable | ⏳ Pending |
| 2 | **Authorize Phase 3C Batch 4 (`B4a`–`B4d`)** | Start application-layer fixes (`RESELLER` RBAC, `admin`, `dashboard`, `charts`, `alerts`, `fuel`, `settings`, `rawBody`, fail-open plan defaults, WS/OTP fixes, prod lock on `seed`/`mock-data`) — **zero DB migrations** | **Approve `B4a` first** (smallest highest-risk slice) | ⏳ Pending |
| 3 | **Confirm Reseller Default Grace Policy** | When a consolidated reseller `BillingAccount` hits `SUSPENDED`, (a) immediate lockout of child tenants, OR (b) 7-day notice letting child tenants switch to independent self-pay | **(b)** 7-day customer-protection grace period | ⏳ Pending |
| 4 | **Confirm Stripe Connect Is Deferred** | Confirm FleetPulse remains sole Merchant of Record (direct + wholesale invoices, manual EFT commissions) — no Stripe Connect today | **Confirm Deferred** | ⏳ Pending |

---

## B. Gated Future Approvals (DO NOT Execute Without Separate Explicit Sign-Off)

### B1. Database Migrations & Grants (Phase 3D & Phase 5)
- [ ] Approve applying **Phase 2 quota columns** + **`maxVehicles = 5000` backfill** (preserving exact `957`-vehicle baseline!) on staging mirror first, then `fleetdb`.
- [ ] Approve **`FORCE ROW LEVEL SECURITY`** rollout across all remaining tenant tables + `public.tenants`, replacing transitional 8-column `UPDATE` on `tenants` with `SECURITY DEFINER` RPCs + `fp_scheduler` role.
- [ ] Approve **`PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md`** schema migration (`BillingAccount`, `BillingAccountMember`, `BillingAccountTenant`, `BillingSubscription`, `BillingSubscriptionAllocation`, `BillingInvoice`, `BillingInvoiceAllocation`, `BillingWebhookEvent`) + `fp_billing_worker` role on **`fleetpulse_phase2_disposable`** first.
- [ ] Approve **`positions` partitioning** (native PostgreSQL monthly range partitions vs managed TimescaleDB) + S3 Parquet archival retention policy (e.g., `90d` hot / `2–7y` cold).

### B2. Domains, TLS & Edge (Phase 4)
- [ ] Select final FleetPulse **platform domain** (replacing `YOUR-COMPANY-DOMAIN.com`).
- [ ] Select custom-domain TLS provider: **Cloudflare for SaaS** (recommended: 100 free custom hostnames + auto DCV/WAF/WS) vs AWS ALB+ACM vs self-managed Caddy.
- [ ] Confirm `admin.<customer-domain>` remains **blocked** (Super Admin strictly on FleetPulse-owned `admin.<platform-domain>` + mandatory MFA).

### B3. Cloud Infrastructure, Spend & External Credentials (Phases 6–9)
- [ ] Approve AWS Sydney (`ap-southeast-2`) staging/prod budget: Multi-AZ RDS + Multi-AZ ElastiCache + PgBouncer + Multi-AZ dual-stack NLB (`~$650–$1,100/mo` at ~1,000 devices; scales per [FLEETPULSE_GPS_IOT_SCALABILITY_DESIGN.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/FLEETPULSE_GPS_IOT_SCALABILITY_DESIGN.md)).
- [ ] Approve **Terraform apply** + DNS changes (`api.*`, `tracking.*`, `admin.*`, DNS-only `gps.*`).
- [ ] Approve live third-party credentials (Stripe AU, SES/Resend, Twilio AU / MSG91 IN, Xero/MYOB OAuth, Telstra and 1NCE carrier integrations, Sentry/OTel).
- [ ] Approve physical Australian GPS tracker + IoT SIM procurement for bench certification (resolving `UNVERIFIED_ON_BENCH` on Naturelink NL01/NL02).
- [ ] Approve external penetration test & launch Go/No-Go checklist before onboarding paying multi-tenant customers.

### B4. Git Publishing / Release Actions
- [ ] Push feature branch to GitHub (`origin`).
- [ ] Open / merge Pull Request targeting `main`.
- [ ] Deploy staging / production images.
