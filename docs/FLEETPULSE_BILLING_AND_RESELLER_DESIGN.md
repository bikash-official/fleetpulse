# FleetPulse — Billing & Reseller Architecture Design

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Companion Detailed Schema & SQL Blueprint:** [PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md)  
**Approved Business Decision:** Support **BOTH** (1) **Independent tenant billing** and (2) **Consolidated reseller / parent-company billing**.  
**Mode:** Design only — **no Stripe API calls, no schema edits, no migrations applied.**

---

## 1. Entity Evaluation & Reuse Check

Reviewing [PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHASE3C_BATCH4_STRIPE_BILLING_ARCHITECTURE.md) against the live Prisma schema (`schema.prisma`):

| Proposed Entity | Reuses Existing? | Evaluation & Verdict |
|---|---|---|
| `BillingAccount` | Links nullable `resellerId` → `Reseller` | **Approved design.** Canonical owner of `stripeCustomerId` (partial unique `WHERE NOT NULL`). Eliminates ever putting `UNIQUE` on `tenants.stripeCustomerId`. |
| `BillingAccountMember` | Links `userId` → `User` | **Approved design.** Decouples billing RBAC (`BILLING_OWNER`, `BILLING_ADMIN`, `FINANCE_CONTACT`, `BILLING_VIEWER`) from `UserMembership.role`. |
| `BillingAccountTenant` | Links `tenantId` → `Tenant` | **Approved design.** Partial unique `WHERE status = 'ACTIVE'` enforces max 1 active payer per tenant while retaining historical transfers. |
| `BillingSubscription` | Replaces `tenants.stripeSubscriptionId` | **Approved design.** Owns `stripeSubscriptionId` (partial unique) and supports `SINGLE_TENANT` and `CONSOLIDATED` scopes. |
| `BillingSubscriptionAllocation` | Syncs read-only mirror to `tenants` quota/status cols | **Approved design.** Gives every child tenant independent entitlements, quotas, and status even inside a consolidated reseller subscription. |
| `BillingWebhookEvent` | Replaces non-atomic `audit_logs` lookup | **Approved design.** `PRIMARY KEY (provider, eventId)` closes the `invoice.payment_failed` TOCTOU race and handles retries/out-of-order safely. |
| `BillingInvoice` + `BillingInvoiceAllocation` | Keeps `public.invoices` (`tenantId NOT NULL` + `FORCE RLS`!) | **Approved design.** `billing_invoices` is the sole authoritative Stripe invoice ledger. `public.invoices` preserves the `6` `INV-AU-*` rows and stores a 1:1 `STRIPE_MIRROR` **only** for `INDEPENDENT` tenants — never wholesale consolidated invoices. |

---

## 2. Remediation of the 6 Previously Identified Security & Integration Gaps

| # | Gap & Exact Location | Impact | Concrete Remediation Design |
|---:|---|---|---|
| 1 | `RESELLER` holds `VIEW_FLEET` & `VIEW_REPORTS` ([roles.ts:53-57](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/auth/roles.ts#L53-L57)) | Payment responsibility grants operational fleet access | Remove `VIEW_FLEET` & `VIEW_REPORTS` from `RESELLER`. Resellers only view billing accounts where they hold an active `BillingAccountMember` row (operational access requires explicit tenant-owner `UserMembership`). |
| 2 | Email-based reseller tenant lookup ([admin.module.ts:103-118](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/admin/admin.module.ts#L103-L118)) | Fragile; breaks if email changes; bypasses membership table | Query active `billing_account_members` joined to `billing_account_tenants` by verified `userId` (never `contactEmail`). |
| 3 | Missing billing membership guards ([billing.controller.ts:11-48](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.controller.ts#L11-L48)) | Any authenticated tenant user (e.g., `DRIVER` / `STAFF`) could hit `change-plan`, `checkout`, `portal`, `invoices` | Add `@BillingRoles(...)` guard verifying active `BillingAccountMember` + role (`BILLING_VIEWER`+ reads, `BILLING_ADMIN`+ checkout/portal/plan change, `BILLING_OWNER` member/transfer ops). |
| 4 | Fail-open plan defaults ([billing.service.ts:67,233,369](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L67)) | Unknown `planCode` grants `PLAN-ENTERPRISE` (reads/proration) or `PLAN-BUSINESS` (webhook)! | Replace with explicit `plan_catalog` lookup that **fails closed** (`BadRequestException` / deny paid feature flags) on unknown `planCode`. |
| 5 | Signature check on `JSON.stringify(event)` ([billing.service.ts:314](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L314), [main.ts:8](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/main.ts#L8)) | Real Stripe webhooks fail HMAC check on whitespace/key-order differences | Enable `NestFactory.create(AppModule, { rawBody: true })`; pass `req.rawBody` `Buffer` to `stripe.webhooks.constructEvent()`. |
| 6 | Unconditional `ACTIVE` status mutation ([billing.service.ts:386](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L386)) | Stale/out-of-order or unrelated subscription events can wrongly reactivate a suspended tenant | Validate `data.object.subscription` belongs to the resolved `BillingAccount`, ignore stale events (`event.created < lastStripeEventCreatedAt`), and apply changes strictly inside `fp_apply_billing_event_tx()`. |

---

## 3. Complete Commercial Lifecycle Workflows

1. **Webhook Idempotency, Duplicates & Out-of-Order Events:** Atomic `INSERT ... ON CONFLICT (provider, "eventId") DO NOTHING` into `billing_webhook_events` (`CLAIMED | DUPLICATE_PROCESSED | IN_FLIGHT | RETRY_FROM_FAILED`). Reject missing `event.id` in strict mode. Return `2xx` fast; process heavy side effects (emails, PDF mirrors, ledger reconciliation) post-commit or via BullMQ.
2. **Subscription Cancellation:** `customer.subscription.updated` (`cancel_at_period_end = true`) keeps service active until `currentPeriodEnd`; `customer.subscription.deleted` marks subscription & linked allocations `CANCELED`, transitions tenant to read-only export window (e.g., 30 days) — **never** deletes vehicles/GPS/invoices.
3. **Failed Payments & Dunning:** `invoice.payment_failed` increments `failedPaymentCount` once per unique `event.id`, anchors `pastDueSince`, schedules reminders (Day 1, Day 3, Day 6), and conditionally transitions to `SUSPENDED` at Day 7 using `WHERE status = 'PAST_DUE' AND "pastDueSince" <= now() - interval '7 days'` (race-safe vs concurrent payment success!). For **consolidated reseller** default, emit a configurable **7-day customer self-pay takeover notice** before locking child tenants.
4. **Refunds & Chargebacks (`charge.refunded`, `charge.dispute.created` / `closed`):** Record immutable ledger credit notes (`billing_credit_notes`, negative cents, GST adjustment note per AU tax rules — **never** overwrite/delete paid `billing_invoices`!). Flag disputed accounts for finance review; auto-suspend only per policy on lost fraudulent disputes.
5. **Invoice Allocation & Reseller Commission Accounting:**
   - Wholesale reseller invoice stores per-tenant line items in `billing_invoice_allocations` (sum of allocations checked = `billing_invoices.totalCents` or explicit platform fee line).
   - **Reseller Commission Ledger (`reseller_commission_entries` — new optional Phase 5 table):** When a reseller refers an **INDEPENDENT** direct-paying tenant, compute commission = `net_subtotal_ex_gst * reseller.commissionPct` (`18%` on existing `fleetdb` reseller row), tracked across `PENDING → EARNED (post-refund window, e.g. 30d) → PAID` (manual bank transfer/EFT initially). For **CONSOLIDATED** wholesale billing, the reseller receives wholesale discount on invoice instead of double-counting commission.
6. **Customer Portal Authorization:** `POST /api/billing/portal` verifies `BILLING_ADMIN`+ on the target `BillingAccount`, resolves `stripeCustomerId` strictly server-side from `billing_accounts`, and validates `returnUrl` against allowlisted hostnames (open-redirect safe).
7. **Billing-Account Membership Changes:** Adding/removing `BillingAccountMember` requires `BILLING_OWNER`; cannot remove/demote the last active `BILLING_OWNER`; revoking a member immediately invalidates cached billing permissions & audit-logs the change.
8. **Tenant Transfer Between Billing Accounts:** Executed atomically in one transaction: check zero open direct disputes → close old `BillingAccountTenant` (`ENDED`, `effectiveTo = now()`) → open new `ACTIVE` link → close old allocation → create new allocation under target subscription. Zero vehicle/GPS/historical invoice disruption!
9. **Upgrades, Downgrades & Proration:** Remove hardcoded `dayFraction = 0.5` (`billing.service.ts:234`)! Delegate live proration calculations to Stripe (`subscription.update` with `proration_behavior: 'create_prorations'` or `invoices.createPreview()`), and only reflect downgrade quota caps if current usage `<=` target quota (otherwise prompt customer to archive excess vehicles first).
10. **Tax & Multi-Currency:** Store integer minor units (`subtotalCents`, `taxCents`, `totalCents`) — fix existing `Float` AUD rounding risk in `public.invoices` for new Stripe records. Apply `taxCode` + jurisdiction rate from `BillingAccount.country`/`region` (AU GST `10%`, NP VAT `13%`, IN GST `18%`), supporting Stripe Tax later when registered outside AU.
11. **Daily Stripe ↔ FleetPulse Reconciliation Job:** Read-only scheduled job (Phase 5) comparing Stripe active subscriptions, latest invoice statuses, and paid totals against `billing_subscriptions` + `billing_invoices`, emitting variance tickets for manual finance review (**never** silently mutating paid records).

---

## 4. Do We Need Stripe Connect? — Authoritative Decision

**NO — Stripe Connect is NOT required today.**

| Question | FleetPulse Reality | Needs Connect? |
|---|---|---|
| Who is the Merchant of Record? | **FleetPulse** collects subscription fees from direct customers and wholesale fees from resellers directly into FleetPulse's own Stripe account. | **No** |
| Do resellers collect card payments from end-customers through FleetPulse's checkout? | **No** — under Consolidated Reseller Billing, the reseller pays FleetPulse on one invoice and bills its own clients externally; under Referral Commission, FleetPulse pays reseller commissions manually via EFT/bank transfer (AU ABN recipient-created tax invoice / invoice). | **No** |
| When would Stripe Connect become justified? | **Only** if FleetPulse later decides to act as a **marketplace payment facilitator** splitting end-customer card charges automatically to connected reseller bank accounts (`acct_*`) with platform application fees. That introduces KYC/AML onboarding, Connect webhook scoping, negative-balance liability, and dispute-routing overhead. | **Future Phase Only** (separate legal/product approval) |
