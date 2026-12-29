# FleetPulse Phase 3C Batch 4 — Approved Stripe Billing Architecture & Migration Blueprint

**Branch:** `feat/branded-tracking-domain-multitenant-saas`  
**Base HEAD:** `984da5d` (Phase 3C Batches 1–3 remain uncommitted pending review)  
**Approved Business Models:**  
1. **Independent tenant billing** (one company pays directly for its own operational tenant).  
2. **Consolidated reseller / parent-company billing** (one reseller or holding company pays via one Stripe Customer for multiple linked operational tenants).

> **Execution & Safety Notice:** This document is a **design and migration blueprint only**. No Prisma migration was created or applied, no database schema or grants were altered, no application code was changed, no Stripe API calls were made, no Git commit/push/merge occurred, and `fleetdb` was accessed strictly **read-only** for aggregate compatibility checks. **Every SQL migration step below requires separate explicit approval before execution.**

---

## 1. Architecture Overview & Core Security Invariants

### 1.1 Domain Separation: Operational Tenant vs Billing Account

Operational access and payment responsibility are **separate bounded contexts** linked by a constrained join table (`billing_account_tenants`):

```mermaid
flowchart LR
  subgraph Ops["Operational Plane (app.current_tenant_id)"]
    T1["Tenant A (vehicles, GPS, trips)"]
    T2["Tenant B (vehicles, GPS, trips)"]
    UM["UserMembership (operational RBAC)"]
  end

  subgraph Bill["Billing Plane (app.current_billing_account_id)"]
    BA["BillingAccount (stripeCustomerId UNIQUE)"]
    BM["BillingAccountMember (billing RBAC)"]
    BAT["BillingAccountTenant (1 ACTIVE per tenant)"]
    BS["BillingSubscription (stripeSubscriptionId UNIQUE)"]
    BSA["BillingSubscriptionAllocation (per-tenant plan/quota)"]
    BI["BillingInvoice (stripeInvoiceId UNIQUE)"]
    BWE["BillingWebhookEvent (PK provider+eventId)"]
  end

  ST["Stripe (signed webhook -> rawBody)"]

  BM --> BA
  BA --> BAT
  BAT --> T1
  BAT --> T2
  BA --> BS
  BS --> BSA
  BSA -.->|"RPC entitlement sync"| T1
  BSA -.->|"RPC entitlement sync"| T2
  BA --> BI
  ST -->|"verify sig -> resolve customer"| BWE
  BWE --> BA
```

### 1.2 Mandatory Security Invariants

1. **Payment ≠ Operational Access:** Holding any role on a `BillingAccount` (including `BILLING_OWNER`) **never** grants permission to read or mutate a tenant's vehicles, GPS devices, IMEIs, live positions, trips, drivers, alerts, reports, fuel records, or documents.
2. **Strict Reseller Isolation:** Resellers/parent companies paying for Tenants A and B cannot view operational telemetry of A or B unless they also hold an explicit, tenant-owner-approved `UserMembership` inside that tenant.
3. **Independent Billing RBAC:** Billing permissions live strictly in `billing_account_members.role` (`BILLING_OWNER`, `BILLING_ADMIN`, `FINANCE_CONTACT`, `BILLING_VIEWER`), completely decoupled from `user_memberships.role` (`COMPANY_OWNER`, `COMPANY_ADMIN`, `MANAGER`, `DRIVER`). A `COMPANY_ADMIN` who is not a `BillingAccountMember` cannot alter payment methods, cancel consolidated subscriptions, or list sibling tenants.
4. **Zero Sibling-Tenant Leakage:** A customer belonging to Tenant A (linked to a consolidated reseller `BillingAccount`) **never** receives the billing account's tenant list, sibling tenant names/IDs/counts, wholesale Stripe invoice PDF, or reseller margin.
5. **Independent Webhook Resolution:** Every Stripe webhook resolves `stripe_customer_id → BillingAccount` solely from PostgreSQL. Event `metadata.tenantId`, `metadata.billingAccountId`, or `client_reference_id` are treated as **cross-check assertions only** — never as authority to bind or reassign ownership.
6. **Blast-Radius Containment:** Unmatched, ambiguous, suspended, or tampered webhook payloads fail closed without updating any tenant. Consolidated subscription updates affect **only** tenants explicitly bound via active `BillingSubscriptionAllocation` rows belonging to that exact `BillingSubscription`.
7. **No Direct `UNIQUE` on `tenants.stripeCustomerId`:** Consolidated billing legitimately shares one Stripe Customer across N tenants. Uniqueness is enforced strictly on `billing_accounts.stripeCustomerId` (partial unique index), never on `tenants.stripeCustomerId`.

### 1.3 Existing Codebase Findings That Must Be Remediated With This Rollout

Auditing the live repository surfaced **six** concrete gaps between the current code and the approved security invariants:

| # | Location | Current Behavior | Required Fix |
|---:|---|---|---|
| 1 | [roles.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/auth/roles.ts#L53-L57) | `RESELLER` currently holds `Permission.VIEW_FLEET` and `Permission.VIEW_REPORTS`, and lacks `MANAGE_BILLING` | Remove `VIEW_FLEET` and `VIEW_REPORTS` from `RESELLER` operational permissions; enforce billing access exclusively via `BillingAccountMember` |
| 2 | [admin.module.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/admin/admin.module.ts#L103-L118) | `getAllowedTenantIds()` matches `Reseller.contactEmail` to `user.email` (fragile email matching) | Replace with authenticated `userId` membership lookup on `billing_account_members` / explicit reseller-operator membership table |
| 3 | [billing.controller.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.controller.ts#L11-L48) | `entitlements`, `invoices`, `invoices/:id/pdf`, `portal`, `checkout`, and `change-plan` lack `@Roles(...)` / `MANAGE_BILLING` checks | Require explicit billing-account membership + role check (`BILLING_VIEWER`+ for reads, `BILLING_ADMIN`+ for portal/checkout/plan changes, `BILLING_OWNER` for ownership/contact changes) |
| 4 | [billing.service.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L67) & `:233,369` | Unknown `planCode` falls back to `PLAN-ENTERPRISE` (reads/proration) or `PLAN-BUSINESS` (webhook) — **fail-open entitlement bug** | Fail closed (`BadRequestException` / deny premium flags) on unknown `planCode` |
| 5 | [billing.service.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L314) | Verifies Stripe signature via `constructEvent(JSON.stringify(event), ...)` instead of raw HTTP bytes | Enable NestJS `rawBody: true` on `/api/billing/webhook` and pass raw `Buffer` to `constructEvent()` |
| 6 | [billing.service.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/billing/billing.service.ts#L386) | `invoice.payment_succeeded` sets `billingStatus = 'ACTIVE'` and `planCode` without checking Stripe Subscription ID, line items, or event timestamp | Validate `subscription` ID against `billing_subscriptions`, apply state transitions only when `event.created >= lastStripeEventCreatedAt`, and derive tenant entitlements from `billing_subscription_allocations` |

---

## 2. Entity Evaluation & Single-Source-of-Truth Decisions

| Candidate Entity | Decision | Rationale |
|---|---|---|
| **`BillingAccount`** | **Create** (`billing_accounts`) | Canonical owner of `stripeCustomerId`, tax/ABN profile, currency, region, billing mode (`INDEPENDENT` / `RESELLER` / `PARENT_COMPANY`), and optional FK to existing `resellers`. Replaces `tenants.stripeCustomerId` as the authoritative Stripe customer binding. |
| **`BillingAccountMember`** | **Create** (`billing_account_members`) | Required to support billing administrators, owners, finance contacts, and viewers independently of `UserMembership`. Enforces billing RBAC without granting operational tenant access. |
| **`BillingAccountTenant`** | **Create** (`billing_account_tenants`) | Many-to-one historical link (`1` billing account → `N` operational tenants). Partial unique index `WHERE status = 'ACTIVE'` guarantees **at most one active billing account per tenant** today while preserving audit history when a tenant transfers between direct and reseller billing. |
| **`BillingSubscription`** | **Create** (`billing_subscriptions`) | Canonical owner of `stripeSubscriptionId` (unique), replacing `tenants.stripeSubscriptionId`. Supports both `SINGLE_TENANT` and `CONSOLIDATED` subscriptions without duplicating subscription state across tenants. |
| **`BillingSubscriptionAllocation`** | **Create** (`billing_subscription_allocations`) | Authoritative **per-tenant** plan, seat/vehicle quotas, feature flags, and effective status within either a single-tenant or consolidated subscription (one active allocation per tenant). Keeps `tenants.planCode`/`billingStatus`/`pastDueSince`/`failedPaymentCount` strictly as **read-only compatibility projections** updated inside the same transaction during transition. |
| **`BillingWebhookEvent`** | **Create** (`billing_webhook_events`) | Atomic idempotency & audit ledger keyed on `PRIMARY KEY (provider, event_id)`. Eliminates the `invoice.payment_failed` TOCTOU race and handles concurrent duplicates, partial failures, and out-of-order deliveries safely. |
| **`BillingInvoice` vs existing `Invoice`** | **Create `billing_invoices` + link existing `public.invoices` (NO duplicate independent writes!)** | See analysis below. |
| Existing **`Reseller`** (`resellers`) | **Reuse & link** | Keep `resellers` for partner metadata (`code`, `commissionPct`, `region`); link `BillingAccount.resellerId` (nullable FK) to `resellers.id` rather than duplicating partner records. |
| Existing **`TariffPlan`** (`tariff_plans`) | **Keep as legacy quote/tariff table (later extract catalog)** | `tariff_plans` is currently tenant-scoped (`@@unique([tenantId, code])`) with `4` rows in `fleetdb`. Do not repurpose it for cross-tenant billing until a platform-wide `plan_catalog` is approved separately. |

### 2.1 `BillingInvoice` vs Existing `public.invoices` (Avoiding Duplicate Truth & Cross-Tenant Leaks)

- **Rejected Option A — Make `public.invoices.tenantId` nullable to store consolidated reseller invoices:**
  - **Why rejected:** `public.invoices` already has **`FORCE ROW LEVEL SECURITY`** with `"tenantId" = fp_current_tenant_id()`. Making `tenantId` nullable weakens the `NOT NULL` tenant-isolation contract, breaks existing Prisma relations (`tenant Tenant @relation(...)`), risks leaking reseller wholesale invoices/sibling counts if mis-scoped, and does not distinguish Stripe master invoices from customer-facing tenant statements.
- **Recommended Option B — Scoped separation with strict single-authority linkage:**
  - **`public.billing_invoices` (`FORCE RLS` on `billingAccountId = fp_current_billing_account_id()`):** The **single authoritative ledger** for every Stripe-issued invoice (keyed on `stripeInvoiceId UNIQUE`), recording wholesale/charged totals, tax, hosted URL, PDF reference, and period. Line-item breakdowns per tenant live in `billing_invoice_allocations` (also gated strictly by `billingAccountId`).
  - **`public.invoices` (`FORCE RLS` on `tenantId = fp_current_tenant_id()`, `tenantId NOT NULL` preserved!):** Remains the **tenant-facing statement ledger** for independent tenants and historical `INV-AU-*` rows (`6` rows preserved untouched). Add nullable `billingInvoiceId String? @unique` + `source String @default("LEGACY_DIRECT")` (`LEGACY_DIRECT | STRIPE_MIRROR | RESELLER_STATEMENT`).
    - For **`INDEPENDENT`** tenants: `billing_invoices` is authoritative; `invoices` stores a **read-only mirror** referencing `billingInvoiceId` (created atomically by the billing RPC — never independently mutated!).
    - For **`CONSOLIDATED`** tenants: `billing_invoices` stays strictly inside the reseller/parent `BillingAccount`. **No wholesale invoice row is copied into child `public.invoices`**, preventing sibling-tenant or wholesale-price disclosure. If a reseller wants to issue customer-facing statements later, those are explicit `RESELLER_STATEMENT` records with zero link to wholesale `amountCents`.

---

## 3. Proposed Prisma Schema (Draft Only — Do NOT Add Yet)

Follows exact repository conventions (`@id @default(cuid())`, `@db.Timestamptz(6)`, `onDelete: Restrict`, explicit `@@map(...)`, camelCase Prisma fields matching existing `UserMembership` / `TenantDomain`).

```prisma
// =====================================================================
// DRAFT ONLY — Requires explicit approval before editing schema.prisma
// =====================================================================

enum BillingAccountType {
  INDEPENDENT
  RESELLER
  PARENT_COMPANY
}

enum BillingAccountStatus {
  ACTIVE
  PAST_DUE
  SUSPENDED
  CLOSED
}

enum BillingMemberRole {
  BILLING_OWNER
  BILLING_ADMIN
  FINANCE_CONTACT
  BILLING_VIEWER
}

enum BillingMemberStatus {
  ACTIVE
  SUSPENDED
  REVOKED
}

enum BillingLinkStatus {
  ACTIVE
  SUSPENDED
  ENDED
}

enum BillingSubscriptionScope {
  SINGLE_TENANT
  CONSOLIDATED
}

enum BillingSubscriptionStatus {
  TRIALING
  ACTIVE
  PAST_DUE
  UNPAID
  CANCELED
  INCOMPLETE
  INCOMPLETE_EXPIRED
  PAUSED
}

enum BillingInvoiceStatus {
  DRAFT
  OPEN
  PAID
  VOID
  UNCOLLECTIBLE
}

enum BillingWebhookStatus {
  PROCESSING
  PROCESSED
  IGNORED
  FAILED
}

model BillingAccount {
  id                  String               @id @default(cuid())
  accountType         BillingAccountType   @default(INDEPENDENT)
  legalName           String
  displayName         String
  billingEmail        String
  abn                 String?
  taxId               String?
  gstRegistered       Boolean              @default(true)
  gstRate             Float                @default(0.1)
  country             String               @default("AU")
  region              String               @default("ap-southeast-2")
  currency            String               @default("AUD")
  paymentProvider     String               @default("STRIPE")
  stripeCustomerId    String?              // Partial UNIQUE in SQL (WHERE NOT NULL)
  defaultPmLast4      String?              // Display metadata only — NEVER raw PAN/secrets
  defaultPmBrand      String?
  resellerId          String?              // Nullable FK to existing public.resellers
  status              BillingAccountStatus @default(ACTIVE)
  pastDueSince        DateTime?            @db.Timestamptz(6)
  failedPaymentCount  Int                  @default(0)
  // Explicit allowlist: resellers NEVER receive tenant telemetry via this flag
  allowTenantSummary  Boolean              @default(false)
  metadataJson        Json?
  createdAt           DateTime             @default(now()) @db.Timestamptz(6)
  updatedAt           DateTime             @updatedAt @db.Timestamptz(6)

  reseller      Reseller?              @relation(fields: [resellerId], references: [id], onDelete: Restrict)
  members       BillingAccountMember[]
  tenantLinks   BillingAccountTenant[]
  subscriptions BillingSubscription[]
  invoices      BillingInvoice[]
  webhookEvents BillingWebhookEvent[]

  @@index([resellerId])
  @@index([status])
  @@map("billing_accounts")
}

model BillingAccountMember {
  id               String              @id @default(cuid())
  billingAccountId String
  userId           String
  role             BillingMemberRole   @default(BILLING_VIEWER)
  status           BillingMemberStatus @default(ACTIVE)
  isPrimaryContact Boolean             @default(false)
  invitedByUserId  String?
  joinedAt         DateTime?           @db.Timestamptz(6)
  revokedAt        DateTime?           @db.Timestamptz(6)
  revokedReason    String?
  createdAt        DateTime            @default(now()) @db.Timestamptz(6)
  updatedAt        DateTime            @updatedAt @db.Timestamptz(6)

  billingAccount BillingAccount @relation(fields: [billingAccountId], references: [id], onDelete: Restrict)
  user           User           @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([billingAccountId, userId])
  @@index([userId, status])
  @@index([billingAccountId, status])
  @@map("billing_account_members")
}

model BillingAccountTenant {
  id               String            @id @default(cuid())
  billingAccountId String
  tenantId         String
  status           BillingLinkStatus @default(ACTIVE)
  effectiveFrom    DateTime          @default(now()) @db.Timestamptz(6)
  effectiveTo      DateTime?         @db.Timestamptz(6)
  assignedByUserId String?
  reason           String?
  // Note: SQL partial unique index guarantees at most 1 ACTIVE billing account per tenantId
  createdAt        DateTime          @default(now()) @db.Timestamptz(6)
  updatedAt        DateTime          @updatedAt @db.Timestamptz(6)

  billingAccount BillingAccount @relation(fields: [billingAccountId], references: [id], onDelete: Restrict)
  tenant         Tenant         @relation(fields: [tenantId], references: [id], onDelete: Restrict)

  @@index([billingAccountId, status])
  @@index([tenantId, status])
  @@map("billing_account_tenants")
}

model BillingSubscription {
  id                       String                    @id @default(cuid())
  billingAccountId         String
  scope                    BillingSubscriptionScope  @default(SINGLE_TENANT)
  stripeSubscriptionId     String?                   // Partial UNIQUE in SQL (WHERE NOT NULL)
  stripePriceId            String?
  planCode                 String
  status                   BillingSubscriptionStatus @default(TRIALING)
  quantity                 Int                       @default(1)
  currency                 String                    @default("AUD")
  unitAmountCents          Int                       @default(0)
  trialEndsAt              DateTime?                 @db.Timestamptz(6)
  currentPeriodStart       DateTime?                 @db.Timestamptz(6)
  currentPeriodEnd         DateTime?                 @db.Timestamptz(6)
  cancelAtPeriodEnd        Boolean                   @default(false)
  canceledAt               DateTime?                 @db.Timestamptz(6)
  pastDueSince             DateTime?                 @db.Timestamptz(6)
  failedPaymentCount       Int                       @default(0)
  lastStripeEventId        String?
  lastStripeEventCreatedAt DateTime?                 @db.Timestamptz(6)
  createdAt                DateTime                  @default(now()) @db.Timestamptz(6)
  updatedAt                DateTime                  @updatedAt @db.Timestamptz(6)

  billingAccount BillingAccount                  @relation(fields: [billingAccountId], references: [id], onDelete: Restrict)
  allocations    BillingSubscriptionAllocation[]
  invoices       BillingInvoice[]

  @@index([billingAccountId, status])
  @@map("billing_subscriptions")
}

model BillingSubscriptionAllocation {
  id                   String                    @id @default(cuid())
  billingAccountId     String
  subscriptionId       String
  tenantId             String
  status               BillingSubscriptionStatus @default(ACTIVE)
  planCode             String
  maxVehicles          Int
  maxGpsDevices        Int
  maxUsers             Int
  maxBranches          Int
  storageQuotaMb       Int                       @default(1024)
  apiQuotaPerMin       Int                       @default(600)
  featuresJson         Json
  seatCount            Int                       @default(1)
  effectiveFrom        DateTime                  @default(now()) @db.Timestamptz(6)
  effectiveTo          DateTime?                 @db.Timestamptz(6)
  // SQL partial unique index guarantees at most 1 active allocation per tenantId
  createdAt            DateTime                  @default(now()) @db.Timestamptz(6)
  updatedAt            DateTime                  @updatedAt @db.Timestamptz(6)

  subscription BillingSubscription @relation(fields: [subscriptionId], references: [id], onDelete: Restrict)
  tenant       Tenant              @relation(fields: [tenantId], references: [id], onDelete: Restrict)

  @@unique([subscriptionId, tenantId])
  @@index([billingAccountId, status])
  @@index([tenantId, status])
  @@map("billing_subscription_allocations")
}

model BillingInvoice {
  id                    String               @id @default(cuid())
  billingAccountId      String
  billingSubscriptionId String?
  invoiceNumber         String
  stripeInvoiceId       String?              // Partial UNIQUE in SQL (WHERE NOT NULL)
  stripePaymentIntentId String?
  status                BillingInvoiceStatus @default(OPEN)
  currency              String               @default("AUD")
  subtotalCents         Int
  taxCents              Int
  totalCents            Int
  taxRate               Float                @default(0.1)
  taxCode               String               @default("txcd_10103001")
  periodStart           DateTime             @db.Timestamptz(6)
  periodEnd             DateTime             @db.Timestamptz(6)
  issuedAt              DateTime             @default(now()) @db.Timestamptz(6)
  dueAt                 DateTime?            @db.Timestamptz(6)
  paidAt                DateTime?            @db.Timestamptz(6)
  hostedInvoiceUrl      String?
  invoicePdfRef         String?
  lastStripeEventId     String?
  createdAt             DateTime             @default(now()) @db.Timestamptz(6)
  updatedAt             DateTime             @updatedAt @db.Timestamptz(6)

  billingAccount BillingAccount             @relation(fields: [billingAccountId], references: [id], onDelete: Restrict)
  subscription   BillingSubscription?       @relation(fields: [billingSubscriptionId], references: [id], onDelete: Restrict)
  allocations    BillingInvoiceAllocation[]
  tenantMirror   Invoice?                   // Optional 1:1 mirror strictly for INDEPENDENT billing

  @@unique([billingAccountId, invoiceNumber])
  @@index([billingAccountId, issuedAt(sort: Desc)])
  @@index([billingAccountId, status])
  @@map("billing_invoices")
}

model BillingInvoiceAllocation {
  id               String   @id @default(cuid())
  billingAccountId String
  billingInvoiceId String
  tenantId         String
  description      String
  planCode         String
  quantity         Int      @default(1)
  subtotalCents    Int
  taxCents         Int
  totalCents       Int
  createdAt        DateTime @default(now()) @db.Timestamptz(6)

  billingInvoice BillingInvoice @relation(fields: [billingInvoiceId], references: [id], onDelete: Restrict)
  tenant         Tenant         @relation(fields: [tenantId], references: [id], onDelete: Restrict)

  @@index([billingAccountId, billingInvoiceId])
  @@index([tenantId])
  @@map("billing_invoice_allocations")
}

model BillingWebhookEvent {
  provider         String               @default("stripe")
  eventId          String
  billingAccountId String?              // NULL only if signature-valid event could not resolve account (quarantined)
  stripeCustomerId String?
  eventType        String
  stripeCreatedAt  DateTime?            @db.Timestamptz(6)
  payloadSha256    String
  status           BillingWebhookStatus @default(PROCESSING)
  attempts         Int                  @default(1)
  lastError        String?
  lockedAt         DateTime             @default(now()) @db.Timestamptz(6)
  receivedAt       DateTime             @default(now()) @db.Timestamptz(6)
  processedAt      DateTime?            @db.Timestamptz(6)

  billingAccount BillingAccount? @relation(fields: [billingAccountId], references: [id], onDelete: Restrict)

  @@id([provider, eventId])
  @@index([billingAccountId, receivedAt(sort: Desc)])
  @@index([status, lockedAt])
  @@map("billing_webhook_events")
}

// Additive fields ONLY on existing models (zero destructive changes):
// model Reseller { ... billingAccounts BillingAccount[] }
// model User     { ... billingMemberships BillingAccountMember[] }
// model Tenant   { ... billingAccountLinks BillingAccountTenant[], billingAllocations BillingSubscriptionAllocation[], billingInvoiceAllocations BillingInvoiceAllocation[] }
// model Invoice  {
//   ...
//   billingInvoiceId String?         @unique
//   source           String          @default("LEGACY_DIRECT") // LEGACY_DIRECT | STRIPE_MIRROR | RESELLER_STATEMENT
//   billingInvoice   BillingInvoice? @relation(fields: [billingInvoiceId], references: [id], onDelete: Restrict)
// }
```

---

## 4. Proposed SQL Migration (Draft Only — Do NOT Execute)

> **Important Prerequisite:** Notice `fleetdb` currently lacks the 6 Phase 2 quota columns (`maxVehicles`, `maxGpsDevices`, `maxUsers`, `maxBranches`, `storageQuotaMb`, `apiQuotaPerMin`) that already exist in `fleetpulse_phase2_disposable` (see Section 6). This migration is **self-contained** with respect to the billing tables and does **not** touch `tenants.stripeCustomerId` or `tenants.stripeSubscriptionId`.

```sql
-- =====================================================================
-- DRAFT MIGRATION: YYYYMMDD_billing_account_abstraction/migration.sql
-- DO NOT APPLY WITHOUT EXPLICIT APPROVAL.
-- Additive only: preserves tenants.stripeCustomerId, tenants.stripeSubscriptionId,
-- and all existing public.invoices rows unchanged.
-- =====================================================================

-- 1. Enums
CREATE TYPE "BillingAccountType" AS ENUM ('INDEPENDENT', 'RESELLER', 'PARENT_COMPANY');
CREATE TYPE "BillingAccountStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CLOSED');
CREATE TYPE "BillingMemberRole" AS ENUM ('BILLING_OWNER', 'BILLING_ADMIN', 'FINANCE_CONTACT', 'BILLING_VIEWER');
CREATE TYPE "BillingMemberStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');
CREATE TYPE "BillingLinkStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ENDED');
CREATE TYPE "BillingSubscriptionScope" AS ENUM ('SINGLE_TENANT', 'CONSOLIDATED');
CREATE TYPE "BillingSubscriptionStatus" AS ENUM (
  'TRIALING', 'ACTIVE', 'PAST_DUE', 'UNPAID', 'CANCELED', 'INCOMPLETE', 'INCOMPLETE_EXPIRED', 'PAUSED'
);
CREATE TYPE "BillingInvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE');
CREATE TYPE "BillingWebhookStatus" AS ENUM ('PROCESSING', 'PROCESSED', 'IGNORED', 'FAILED');

-- 2. BillingAccount (authoritative owner of stripeCustomerId)
CREATE TABLE public.billing_accounts (
  id                  text                   PRIMARY KEY,
  "accountType"       "BillingAccountType"   NOT NULL DEFAULT 'INDEPENDENT',
  "legalName"         text                   NOT NULL,
  "displayName"       text                   NOT NULL,
  "billingEmail"      text                   NOT NULL,
  abn                 text,
  "taxId"             text,
  "gstRegistered"     boolean                NOT NULL DEFAULT true,
  "gstRate"           double precision       NOT NULL DEFAULT 0.1,
  country             text                   NOT NULL DEFAULT 'AU',
  region              text                   NOT NULL DEFAULT 'ap-southeast-2',
  currency            text                   NOT NULL DEFAULT 'AUD',
  "paymentProvider"   text                   NOT NULL DEFAULT 'STRIPE',
  "stripeCustomerId"  text,
  "defaultPmLast4"    text,
  "defaultPmBrand"    text,
  "resellerId"        text                   REFERENCES public.resellers(id) ON DELETE RESTRICT,
  status              "BillingAccountStatus" NOT NULL DEFAULT 'ACTIVE',
  "pastDueSince"      timestamptz(6),
  "failedPaymentCount" integer               NOT NULL DEFAULT 0 CHECK ("failedPaymentCount" >= 0),
  "allowTenantSummary" boolean               NOT NULL DEFAULT false,
  "metadataJson"      jsonb,
  "createdAt"         timestamptz(6)         NOT NULL DEFAULT now(),
  "updatedAt"         timestamptz(6)         NOT NULL DEFAULT now(),
  CONSTRAINT billing_accounts_gst_rate_chk CHECK ("gstRate" >= 0 AND "gstRate" <= 1),
  CONSTRAINT billing_accounts_reseller_type_chk CHECK (
    ("accountType" <> 'RESELLER') OR ("resellerId" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX billing_accounts_stripe_customer_id_key
  ON public.billing_accounts ("stripeCustomerId")
  WHERE "stripeCustomerId" IS NOT NULL AND btrim("stripeCustomerId") <> '';
CREATE INDEX billing_accounts_reseller_id_idx ON public.billing_accounts ("resellerId");
CREATE INDEX billing_accounts_status_idx      ON public.billing_accounts (status);

-- 3. BillingAccountMember (independent billing RBAC — NEVER operational access)
CREATE TABLE public.billing_account_members (
  id                 text                  PRIMARY KEY,
  "billingAccountId" text                  NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "userId"           text                  NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role               "BillingMemberRole"   NOT NULL DEFAULT 'BILLING_VIEWER',
  status             "BillingMemberStatus" NOT NULL DEFAULT 'ACTIVE',
  "isPrimaryContact" boolean               NOT NULL DEFAULT false,
  "invitedByUserId"  text,
  "joinedAt"         timestamptz(6),
  "revokedAt"        timestamptz(6),
  "revokedReason"    text,
  "createdAt"        timestamptz(6)        NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz(6)        NOT NULL DEFAULT now(),
  UNIQUE ("billingAccountId", "userId")
);

CREATE INDEX billing_account_members_user_status_idx    ON public.billing_account_members ("userId", status);
CREATE INDEX billing_account_members_account_status_idx ON public.billing_account_members ("billingAccountId", status);

-- 4. BillingAccountTenant (max 1 ACTIVE billing account per tenant)
CREATE TABLE public.billing_account_tenants (
  id                 text                PRIMARY KEY,
  "billingAccountId" text                NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "tenantId"         text                NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  status             "BillingLinkStatus" NOT NULL DEFAULT 'ACTIVE',
  "effectiveFrom"    timestamptz(6)      NOT NULL DEFAULT now(),
  "effectiveTo"      timestamptz(6),
  "assignedByUserId" text,
  reason             text,
  "createdAt"        timestamptz(6)      NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz(6)      NOT NULL DEFAULT now(),
  CONSTRAINT billing_account_tenants_dates_chk CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom")
);

CREATE UNIQUE INDEX billing_account_tenants_one_active_per_tenant_key
  ON public.billing_account_tenants ("tenantId")
  WHERE status = 'ACTIVE';
CREATE INDEX billing_account_tenants_account_status_idx ON public.billing_account_tenants ("billingAccountId", status);
CREATE INDEX billing_account_tenants_tenant_status_idx  ON public.billing_account_tenants ("tenantId", status);

-- 5. BillingSubscription (authoritative owner of stripeSubscriptionId)
CREATE TABLE public.billing_subscriptions (
  id                         text                        PRIMARY KEY,
  "billingAccountId"         text                        NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  scope                      "BillingSubscriptionScope"  NOT NULL DEFAULT 'SINGLE_TENANT',
  "stripeSubscriptionId"     text,
  "stripePriceId"            text,
  "planCode"                 text                        NOT NULL,
  status                     "BillingSubscriptionStatus" NOT NULL DEFAULT 'TRIALING',
  quantity                   integer                     NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  currency                   text                        NOT NULL DEFAULT 'AUD',
  "unitAmountCents"          integer                     NOT NULL DEFAULT 0 CHECK ("unitAmountCents" >= 0),
  "trialEndsAt"              timestamptz(6),
  "currentPeriodStart"       timestamptz(6),
  "currentPeriodEnd"         timestamptz(6),
  "cancelAtPeriodEnd"        boolean                     NOT NULL DEFAULT false,
  "canceledAt"               timestamptz(6),
  "pastDueSince"             timestamptz(6),
  "failedPaymentCount"       integer                     NOT NULL DEFAULT 0 CHECK ("failedPaymentCount" >= 0),
  "lastStripeEventId"        text,
  "lastStripeEventCreatedAt" timestamptz(6),
  "createdAt"                timestamptz(6)              NOT NULL DEFAULT now(),
  "updatedAt"                timestamptz(6)              NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX billing_subscriptions_stripe_sub_id_key
  ON public.billing_subscriptions ("stripeSubscriptionId")
  WHERE "stripeSubscriptionId" IS NOT NULL AND btrim("stripeSubscriptionId") <> '';
CREATE INDEX billing_subscriptions_account_status_idx ON public.billing_subscriptions ("billingAccountId", status);

-- 6. BillingSubscriptionAllocation (authoritative per-tenant entitlement)
CREATE TABLE public.billing_subscription_allocations (
  id                 text                        PRIMARY KEY,
  "billingAccountId" text                        NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "subscriptionId"   text                        NOT NULL REFERENCES public.billing_subscriptions(id) ON DELETE RESTRICT,
  "tenantId"         text                        NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  status             "BillingSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "planCode"         text                        NOT NULL,
  "maxVehicles"      integer                     NOT NULL CHECK ("maxVehicles" >= 0),
  "maxGpsDevices"    integer                     NOT NULL CHECK ("maxGpsDevices" >= 0),
  "maxUsers"         integer                     NOT NULL CHECK ("maxUsers" >= 1),
  "maxBranches"      integer                     NOT NULL CHECK ("maxBranches" >= 1),
  "storageQuotaMb"   integer                     NOT NULL DEFAULT 1024 CHECK ("storageQuotaMb" >= 0),
  "apiQuotaPerMin"   integer                     NOT NULL DEFAULT 600 CHECK ("apiQuotaPerMin" >= 0),
  "featuresJson"     jsonb                       NOT NULL DEFAULT '{}'::jsonb,
  "seatCount"        integer                     NOT NULL DEFAULT 1 CHECK ("seatCount" >= 1),
  "effectiveFrom"    timestamptz(6)              NOT NULL DEFAULT now(),
  "effectiveTo"      timestamptz(6),
  "createdAt"        timestamptz(6)              NOT NULL DEFAULT now(),
  "updatedAt"        timestamptz(6)              NOT NULL DEFAULT now(),
  UNIQUE ("subscriptionId", "tenantId")
);

CREATE UNIQUE INDEX billing_sub_alloc_one_active_per_tenant_key
  ON public.billing_subscription_allocations ("tenantId")
  WHERE status IN ('TRIALING', 'ACTIVE', 'PAST_DUE');
CREATE INDEX billing_sub_alloc_account_status_idx ON public.billing_subscription_allocations ("billingAccountId", status);
CREATE INDEX billing_sub_alloc_tenant_status_idx  ON public.billing_subscription_allocations ("tenantId", status);

-- 7. BillingInvoice + BillingInvoiceAllocation (authoritative Stripe tax invoice ledger)
CREATE TABLE public.billing_invoices (
  id                      text                   PRIMARY KEY,
  "billingAccountId"      text                   NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "billingSubscriptionId" text                   REFERENCES public.billing_subscriptions(id) ON DELETE RESTRICT,
  "invoiceNumber"         text                   NOT NULL,
  "stripeInvoiceId"       text,
  "stripePaymentIntentId" text,
  status                  "BillingInvoiceStatus" NOT NULL DEFAULT 'OPEN',
  currency                text                   NOT NULL DEFAULT 'AUD',
  "subtotalCents"         integer                NOT NULL CHECK ("subtotalCents" >= 0),
  "taxCents"              integer                NOT NULL CHECK ("taxCents" >= 0),
  "totalCents"            integer                NOT NULL CHECK ("totalCents" = "subtotalCents" + "taxCents"),
  "taxRate"               double precision       NOT NULL DEFAULT 0.1,
  "taxCode"               text                   NOT NULL DEFAULT 'txcd_10103001',
  "periodStart"           timestamptz(6)         NOT NULL,
  "periodEnd"             timestamptz(6)         NOT NULL,
  "issuedAt"              timestamptz(6)         NOT NULL DEFAULT now(),
  "dueAt"                 timestamptz(6),
  "paidAt"                timestamptz(6),
  "hostedInvoiceUrl"      text,
  "invoicePdfRef"         text,
  "lastStripeEventId"     text,
  "createdAt"             timestamptz(6)         NOT NULL DEFAULT now(),
  "updatedAt"             timestamptz(6)         NOT NULL DEFAULT now(),
  UNIQUE ("billingAccountId", "invoiceNumber")
);

CREATE UNIQUE INDEX billing_invoices_stripe_invoice_id_key
  ON public.billing_invoices ("stripeInvoiceId")
  WHERE "stripeInvoiceId" IS NOT NULL AND btrim("stripeInvoiceId") <> '';
CREATE INDEX billing_invoices_account_issued_idx ON public.billing_invoices ("billingAccountId", "issuedAt" DESC);
CREATE INDEX billing_invoices_account_status_idx ON public.billing_invoices ("billingAccountId", status);

CREATE TABLE public.billing_invoice_allocations (
  id                 text           PRIMARY KEY,
  "billingAccountId" text           NOT NULL REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "billingInvoiceId" text           NOT NULL REFERENCES public.billing_invoices(id) ON DELETE RESTRICT,
  "tenantId"         text           NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT,
  description        text           NOT NULL,
  "planCode"         text           NOT NULL,
  quantity           integer        NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  "subtotalCents"    integer        NOT NULL CHECK ("subtotalCents" >= 0),
  "taxCents"         integer        NOT NULL CHECK ("taxCents" >= 0),
  "totalCents"       integer        NOT NULL CHECK ("totalCents" = "subtotalCents" + "taxCents"),
  "createdAt"        timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX billing_invoice_alloc_account_inv_idx ON public.billing_invoice_allocations ("billingAccountId", "billingInvoiceId");
CREATE INDEX billing_invoice_alloc_tenant_idx      ON public.billing_invoice_allocations ("tenantId");

-- 8. BillingWebhookEvent (atomic event-ID idempotency ledger)
CREATE TABLE public.billing_webhook_events (
  provider           text                   NOT NULL DEFAULT 'stripe',
  "eventId"          text                   NOT NULL,
  "billingAccountId" text                   REFERENCES public.billing_accounts(id) ON DELETE RESTRICT,
  "stripeCustomerId" text,
  "eventType"        text                   NOT NULL,
  "stripeCreatedAt"  timestamptz(6),
  "payloadSha256"    text                   NOT NULL,
  status             "BillingWebhookStatus" NOT NULL DEFAULT 'PROCESSING',
  attempts           integer                NOT NULL DEFAULT 1 CHECK (attempts >= 1),
  "lastError"        text,
  "lockedAt"         timestamptz(6)         NOT NULL DEFAULT now(),
  "receivedAt"       timestamptz(6)         NOT NULL DEFAULT now(),
  "processedAt"      timestamptz(6),
  PRIMARY KEY (provider, "eventId")
);

CREATE INDEX billing_webhook_events_account_idx ON public.billing_webhook_events ("billingAccountId", "receivedAt" DESC);
CREATE INDEX billing_webhook_events_status_idx  ON public.billing_webhook_events (status, "lockedAt");

-- 9. Additive link columns on existing public.invoices (preserves NOT NULL tenantId & RLS)
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS "billingInvoiceId" text REFERENCES public.billing_invoices(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'LEGACY_DIRECT';

ALTER TABLE public.invoices
  ADD CONSTRAINT invoices_source_chk CHECK (source IN ('LEGACY_DIRECT', 'STRIPE_MIRROR', 'RESELLER_STATEMENT'));

CREATE UNIQUE INDEX invoices_billing_invoice_id_key
  ON public.invoices ("billingInvoiceId")
  WHERE "billingInvoiceId" IS NOT NULL;

-- 10. Integrity trigger: child rows must match parent billingAccountId
CREATE OR REPLACE FUNCTION public.fp_verify_billing_account_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_parent_acct text;
BEGIN
  IF TG_TABLE_NAME = 'billing_subscription_allocations' THEN
    SELECT "billingAccountId" INTO v_parent_acct
      FROM public.billing_subscriptions WHERE id = NEW."subscriptionId";
    IF v_parent_acct IS NULL OR v_parent_acct <> NEW."billingAccountId" THEN
      RAISE EXCEPTION 'Cross-account subscription allocation denied' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.billing_account_tenants
       WHERE "billingAccountId" = NEW."billingAccountId"
         AND "tenantId" = NEW."tenantId"
         AND status = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'Tenant is not actively linked to this billing account' USING ERRCODE = '42501';
    END IF;
  ELSIF TG_TABLE_NAME = 'billing_invoice_allocations' THEN
    SELECT "billingAccountId" INTO v_parent_acct
      FROM public.billing_invoices WHERE id = NEW."billingInvoiceId";
    IF v_parent_acct IS NULL OR v_parent_acct <> NEW."billingAccountId" THEN
      RAISE EXCEPTION 'Cross-account invoice allocation denied' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fp_verify_billing_account_match() FROM PUBLIC;

CREATE TRIGGER trg_verify_sub_alloc_acct
  BEFORE INSERT OR UPDATE ON public.billing_subscription_allocations
  FOR EACH ROW EXECUTE FUNCTION public.fp_verify_billing_account_match();

CREATE TRIGGER trg_verify_inv_alloc_acct
  BEFORE INSERT OR UPDATE ON public.billing_invoice_allocations
  FOR EACH ROW EXECUTE FUNCTION public.fp_verify_billing_account_match();
```

---

## 5. Rollback SQL (Draft Only — Do NOT Execute)

> **Safety Gate:** Refuse rollback automatically if any live `billing_invoices` rows exist (`status IN ('OPEN', 'PAID')`) and have not been exported/archived for AU GST 5–7 year record retention.

```sql
-- =====================================================================
-- DRAFT ROLLBACK: YYYYMMDD_billing_account_abstraction/down.sql
-- DO NOT RUN IF LIVE STRIPE BILLING DATA HAS NOT BEEN ARCHIVED.
-- =====================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.billing_invoices WHERE "stripeInvoiceId" IS NOT NULL LIMIT 1) THEN
    RAISE EXCEPTION 'ABORT: live Stripe billing_invoices exist; archive before rollback';
  END IF;
END;
$$;

-- Remove policies/grants first (when RLS block from Section 9 has been applied)
DROP TRIGGER IF EXISTS trg_verify_inv_alloc_acct ON public.billing_invoice_allocations;
DROP TRIGGER IF EXISTS trg_verify_sub_alloc_acct ON public.billing_subscription_allocations;
DROP FUNCTION IF EXISTS public.fp_verify_billing_account_match();
DROP FUNCTION IF EXISTS public.fp_current_billing_account_id();

DROP INDEX IF EXISTS public.invoices_billing_invoice_id_key;
ALTER TABLE public.invoices DROP CONSTRAINT IF EXISTS invoices_source_chk;
ALTER TABLE public.invoices DROP COLUMN IF EXISTS "billingInvoiceId";
ALTER TABLE public.invoices DROP COLUMN IF EXISTS source;

DROP TABLE IF EXISTS public.billing_webhook_events;
DROP TABLE IF EXISTS public.billing_invoice_allocations;
DROP TABLE IF EXISTS public.billing_invoices;
DROP TABLE IF EXISTS public.billing_subscription_allocations;
DROP TABLE IF EXISTS public.billing_subscriptions;
DROP TABLE IF EXISTS public.billing_account_tenants;
DROP TABLE IF EXISTS public.billing_account_members;
DROP TABLE IF EXISTS public.billing_accounts;

DROP TYPE IF EXISTS "BillingWebhookStatus";
DROP TYPE IF EXISTS "BillingInvoiceStatus";
DROP TYPE IF EXISTS "BillingSubscriptionStatus";
DROP TYPE IF EXISTS "BillingSubscriptionScope";
DROP TYPE IF EXISTS "BillingLinkStatus";
DROP TYPE IF EXISTS "BillingMemberStatus";
DROP TYPE IF EXISTS "BillingMemberRole";
DROP TYPE IF EXISTS "BillingAccountStatus";
DROP TYPE IF EXISTS "BillingAccountType";
```

---

## 6. Existing-Data Compatibility Analysis (Read-Only Measured Facts)

Queried strictly read-only against local `fleetdb` and `fleetpulse_phase2_disposable` (zero PII printed):

| Metric | `fleetdb` (Prod Baseline) | `fleetpulse_phase2_disposable` | Compatibility Impact |
|---|---:|---:|---|
| `tenants` total / active | `1` / `1` | `2` / `2` | Clean 1-row backfill for `fleetdb` |
| `tenants.planCode` / `billingStatus` | `PLAN-ENTERPRISE` / `ACTIVE` | Synthetic test tenants | Must seed `maxVehicles = 5000` (not default `25`!) for the `957`-vehicle enterprise tenant |
| `tenants.region` / `currency` / `gstRate` / `gstRegistered` | `ap-southeast-2` / `AUD` / `0.1` / `true` | Test defaults | Matches `BillingAccount` defaults |
| `tenants.stripeCustomerId` populated / `NULL` | `0` / `1` | `2` / `0` | Backfill leaves `billing_accounts.stripeCustomerId = NULL` until live Stripe onboarding |
| `tenants.stripeSubscriptionId` populated | `0` | `0` | Zero live Stripe subscriptions to split today |
| `tenants.resellerId` populated | `0` | `0` | No tenant is currently bound to a reseller |
| `resellers` rows | `1` (active, `ap-southeast-2`, `18%` comm) | `0` | Can onboard a `RESELLER` `BillingAccount` explicitly later — **zero auto-linking** |
| `invoices` rows / distinct tenants | `6` (`5 PAID`, `1 ISSUED`), `1` tenant, all `INV-AU-*` | `1` | All `6` remain untouched with `source = 'LEGACY_DIRECT'` and `billingInvoiceId = NULL` |
| `tariff_plans` rows / distinct codes | `4` / `4` | `0` | Untouched; separate platform `plan_catalog` deferred |
| Phase 2 quota columns on `tenants` (`maxVehicles`, etc.) | **`0 / 6` (not yet migrated!)** | **`6 / 6` (present)** | **Critical prerequisite:** Phase 2 migration + `quota_backfill_plan.sql` (`maxVehicles = 5000` for the 957-vehicle tenant) must precede enforcing `BillingSubscriptionAllocation` quotas against `fleetdb` |

---

## 7. Duplicate Stripe Customer Analysis

### 7.1 Measured Results (Read-Only)
- **`fleetdb`:** `tenants_with_stripe_cust = 0`, `distinct_stripe_cust = 0`, **`duplicate_stripe_cust_groups = 0`**.
- **`fleetpulse_phase2_disposable`:** `disp_stripe_cust = 2`, **`disp_dup_stripe_cust = 0`**.

### 7.2 Mandatory Pre-Cutover Query (Run on Any Staging/Prod DB Before Backfill)
```sql
SELECT "stripeCustomerId",
       count(*) AS tenant_count,
       array_agg(id ORDER BY "createdAt") AS tenant_ids,
       array_agg(COALESCE("resellerId", 'NONE') ORDER BY "createdAt") AS reseller_ids
FROM public.tenants
WHERE "stripeCustomerId" IS NOT NULL AND btrim("stripeCustomerId") <> ''
GROUP BY 1
HAVING count(*) > 1;
```

### 7.3 Remediation Strategy If Duplicates Ever Appear
- **Never** run `CREATE UNIQUE INDEX` on `tenants."stripeCustomerId"`.
- **If `tenant_count > 1` AND all tenants share one verified `resellerId` / parent holding entity:**
  1. Create **1** `BillingAccount` (`accountType = 'RESELLER'` or `'PARENT_COMPANY'`) holding that `stripeCustomerId`.
  2. Insert **N** `BillingAccountTenant` rows (`status = 'ACTIVE'`), one per child tenant.
  3. Create **1** `CONSOLIDATED` `BillingSubscription` (if sharing 1 `stripeSubscriptionId`) or **N** `SINGLE_TENANT` subscriptions under that `BillingAccount`, each with explicit `BillingSubscriptionAllocation` rows.
  4. Require finance sign-off before setting `BillingAccountMember` rows (never auto-promote tenant admins to parent billing owners).
- **If `tenant_count > 1` AND tenants are unrelated companies (accidental test/seed collision):**
  - **STOP cutover.** Quarantine the duplicate `stripeCustomerId` (do **not** bind it to any `BillingAccount`); verify authoritative ownership directly against Stripe API / finance records and assign distinct Stripe customers first.

---

## 8. Dual Migration Plans (Zero Downtime, Expand-and-Contract)

### 8.1 Independent Tenant Billing Migration Plan
1. **Expand:** Apply the approved schema migration (Section 4) and RLS/RPC grants (Section 9). Existing `tenants` and `invoices` continue working unchanged.
2. **Backfill (idempotent SQL script):**
   - For each tenant with `resellerId IS NULL` and no active `billing_account_tenants` link (and zero duplicate `stripeCustomerId` collisions):
     - Create `BillingAccount` (`accountType = 'INDEPENDENT'`, copying legal name, `abn`, `gstRegistered`, `gstRate`, `country`, `region`, `currency`, and nullable `stripeCustomerId`).
     - Add every active `COMPANY_OWNER` / `OWNER` `UserMembership` of that tenant as a `BillingAccountMember` (`role = 'BILLING_OWNER'`). Do **not** auto-grant `COMPANY_ADMIN` or `MANAGER` unless requested.
     - Create `BillingAccountTenant` (`status = 'ACTIVE'`).
     - Create `BillingSubscription` (`scope = 'SINGLE_TENANT'`, copying `planCode`, `billingStatus`, `stripeSubscriptionId`, `trialEndsAt`, `pastDueSince`, `failedPaymentCount`).
     - Create `BillingSubscriptionAllocation` using plan-aware quotas (`maxVehicles = 5000` for the existing `957`-vehicle `PLAN-ENTERPRISE` tenant — verified `957 <= 5000`!).
     - Leave all existing `INV-AU-*` rows in `public.invoices` as `source = 'LEGACY_DIRECT'`.
3. **Dual-Read & Verification:** Update `BillingService` to read from `billing_accounts` / `billing_subscriptions` / `billing_subscription_allocations`, verify exact parity with `tenants.planCode`/`billingStatus` across 100% of tenants, and run full mocked-Stripe webhook suite.
4. **Cutover:** Route checkout, portal, plan change, dunning, and webhooks through the new tables + `SECURITY DEFINER` RPCs; mirror `tenants.planCode`/`billingStatus` atomically inside the RPC (so existing dashboard/UI reads stay intact) and mirror `INDEPENDENT` `billing_invoices` → `public.invoices` (`source = 'STRIPE_MIRROR'`).
5. **Decommission (separate later migration after >= 30 days clean telemetry):** Revoke transitional `UPDATE` grants on `tenants` billing columns from `fp_app_runtime`; deprecate (later drop) `tenants.stripeCustomerId` and `tenants.stripeSubscriptionId`.

### 8.2 Consolidated Reseller / Parent-Company Migration Plan
1. **No Automatic Promotion:** Having `tenants.resellerId IS NOT NULL` does **not** automatically move a tenant onto consolidated billing (the tenant may pay directly while the reseller earns commission). Migration requires explicit finance/customer sign-off.
2. **Remediate `roles.ts` First:** Strip `VIEW_FLEET` and `VIEW_REPORTS` from `RESELLER` operational role before issuing any reseller billing logins.
3. **Create Reseller Billing Account:** Create `BillingAccount` (`accountType = 'RESELLER'`, `resellerId = <existing reseller.id>`, `stripeCustomerId = <reseller's Stripe customer>`). Assign authorized reseller finance staff in `billing_account_members` (`BILLING_OWNER` / `BILLING_ADMIN` / `FINANCE_CONTACT`).
4. **Transfer Tenant Sponsorship Atomically (per tenant, inside one tx):**
   - Verify no unpaid direct Stripe balance/dispute exists.
   - Set old independent `billing_account_tenants.status = 'ENDED'`, `effectiveTo = now()`.
   - Insert new reseller `billing_account_tenants.status = 'ACTIVE'`, `effectiveFrom = now()`, `reason = 'TRANSFERRED_TO_CONSOLIDATED'`.
   - End old `SINGLE_TENANT` allocation (`effectiveTo = now()`, `status = 'CANCELED'`) and insert new `BillingSubscriptionAllocation` under the reseller's `CONSOLIDATED` subscription — **zero operational downtime**, zero loss of vehicles/GPS/history!
   - Keep old independent `public.invoices` rows visible to the tenant (historical legal records); new reseller wholesale `billing_invoices` are strictly restricted to the reseller `BillingAccount` and **never** copied into the child tenant's `public.invoices`.
5. **Suspension & Dispute Policy:** If a reseller `BillingAccount` hits `SUSPENDED` after dunning grace period, mark whether child tenants receive a configurable grace warning banner (e.g., 7-day notice to switch to independent self-pay!) before hard operational lockout — protecting innocent end-customers from abrupt reseller billing disputes.

---

## 9. RLS, Database Roles & Privilege Design

### 9.1 Separate Session Context & Database Roles

| Role | Privileges | Purpose | Operational Table Access (`vehicles`, `positions`, `drivers`, `reports`) |
|---|---|---|---|
| `fp_app_runtime` | `NOSUPERUSER`, `NOBYPASSRLS` | Tenant-scoped app requests (`app.current_tenant_id`) AND billing-account-scoped reads (`app.current_billing_account_id`) **ONLY** after verifying `BillingAccountMember` membership | Existing tenant RLS only |
| `fp_billing_worker` | `NOSUPERUSER`, `NOBYPASSRLS` | Dedicated webhook & dunning worker pool executing narrow `SECURITY DEFINER` billing RPCs | **NONE (revoked!)** — cannot read GPS, vehicles, drivers, or reports |
| `fp_platform_admin_login` | `NOSUPERUSER`, `NOBYPASSRLS` | Existing platform-owner admin console (isolated pool) | Existing aggregate-only RPCs |

### 9.2 Context Helper & `FORCE RLS` Policies (Draft SQL — Not Applied)

```sql
CREATE OR REPLACE FUNCTION public.fp_current_billing_account_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_billing_account_id', true), '');
$$;

-- Enable & FORCE RLS on all 7 new tables
ALTER TABLE public.billing_accounts                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_accounts                 FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_account_members          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_account_members          FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_account_tenants          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_account_tenants          FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions            FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscription_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscription_allocations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoices                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoices                 FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoice_allocations      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoice_allocations      FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_webhook_events           FORCE ROW LEVEL SECURITY;

-- Account-scoped policies (strictly require app.current_billing_account_id)
CREATE POLICY ba_self_iso ON public.billing_accounts
  USING (id = fp_current_billing_account_id())
  WITH CHECK (id = fp_current_billing_account_id());

CREATE POLICY bam_acct_iso ON public.billing_account_members
  USING ("billingAccountId" = fp_current_billing_account_id())
  WITH CHECK ("billingAccountId" = fp_current_billing_account_id());

-- Tenant-list privacy: ONLY billing account members see the full list;
-- operational tenant context sees ONLY its own row (zero sibling leakage!).
CREATE POLICY bat_select_scoped ON public.billing_account_tenants
  FOR SELECT
  USING (
    "billingAccountId" = fp_current_billing_account_id()
    OR "tenantId" = fp_current_tenant_id()
  );

CREATE POLICY bs_acct_iso ON public.billing_subscriptions
  USING ("billingAccountId" = fp_current_billing_account_id())
  WITH CHECK ("billingAccountId" = fp_current_billing_account_id());

-- Entitlements readable by owning billing account OR target operational tenant (own row only)
CREATE POLICY bsa_select_scoped ON public.billing_subscription_allocations
  FOR SELECT
  USING (
    "billingAccountId" = fp_current_billing_account_id()
    OR "tenantId" = fp_current_tenant_id()
  );

-- Invoices & allocations strictly scoped to BillingAccount (NEVER leaked to sibling tenants!)
CREATE POLICY bi_acct_iso ON public.billing_invoices
  USING ("billingAccountId" = fp_current_billing_account_id())
  WITH CHECK ("billingAccountId" = fp_current_billing_account_id());

CREATE POLICY bia_acct_iso ON public.billing_invoice_allocations
  USING ("billingAccountId" = fp_current_billing_account_id())
  WITH CHECK ("billingAccountId" = fp_current_billing_account_id());

-- Webhook events accessible strictly via fp_billing_worker / SECURITY DEFINER RPCs
CREATE POLICY bwe_acct_iso ON public.billing_webhook_events
  USING ("billingAccountId" = fp_current_billing_account_id())
  WITH CHECK ("billingAccountId" = fp_current_billing_account_id());

-- Minimal grants: fp_app_runtime gets SELECT only on billing truth tables;
-- ALL mutations flow through SECURITY DEFINER RPCs with SET search_path = public, pg_temp!
GRANT SELECT ON TABLE
  public.billing_accounts,
  public.billing_account_members,
  public.billing_account_tenants,
  public.billing_subscriptions,
  public.billing_subscription_allocations,
  public.billing_invoices,
  public.billing_invoice_allocations
TO fp_app_runtime;

-- NO direct SELECT/INSERT/UPDATE/DELETE on billing_webhook_events for fp_app_runtime!
-- Phase 3D cutover also REVOKES these 4 direct UPDATE columns on public.tenants from fp_app_runtime:
--   planCode, billingStatus, failedPaymentCount, pastDueSince
```

### 9.3 Required Narrow `SECURITY DEFINER` RPCs (All `SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC`)
1. `fp_resolve_billing_account_by_stripe_customer(p_customer_id text)` → returns `(billing_account_id, status)` only; executable by `fp_billing_worker` only.
2. `fp_list_user_billing_accounts(p_user_id text)` → verifies active `billing_account_members` rows (`status = 'ACTIVE' AND revokedAt IS NULL`), returns minimal account summaries (mirrors Phase 3B `fp_list_user_memberships`).
3. `fp_claim_stripe_webhook_event(p_provider, p_event_id, p_account_id, p_customer_id, p_event_type, p_stripe_created_at, p_payload_sha256)` → atomic `INSERT ... ON CONFLICT (provider, "eventId") DO NOTHING` returning `CLAIMED | DUPLICATE_PROCESSED | IN_FLIGHT | RETRY_FROM_FAILED`.
4. `fp_apply_billing_event_tx(...)` → inside one transaction verifies `p_event_id` is `PROCESSING`, rejects stale `p_stripe_created_at < lastStripeEventCreatedAt`, updates `billing_subscriptions`, `billing_subscription_allocations`, `billing_invoices`, optional `INDEPENDENT` `public.invoices` mirror, syncs `tenants` compatibility columns (`planCode`, `billingStatus`, `pastDueSince`, `failedPaymentCount`), and marks `billing_webhook_events.status = 'PROCESSED'`.

---

## 10. Stripe Webhook Processing Flow & Concurrency Test Plan

### 10.1 Deterministic Webhook State Machine
1. Read **raw request body bytes** (`req.rawBody`) and verify `stripe-signature` HMAC via `stripe.webhooks.constructEvent(rawBody, sig, STRIPE_WEBHOOK_SECRET)` — reject missing/invalid with `401` before touching DB.
2. Extract `event.id`, `event.type`, `event.created`, and `customerId` (`data.object.customer`). Reject missing `event.id` in strict/live mode (`400`).
3. Validate allowlisted `event.type` (`checkout.session.completed`, `invoice.payment_succeeded`, `invoice.payment_failed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.voided`, `invoice.finalized`). Non-allowlisted events return `200 { ignored: true }`.
4. Resolve `customerId` via `fp_resolve_billing_account_by_stripe_customer()` (under `fp_billing_worker`):
   - `0` matches → record quarantined row (`billingAccountId = NULL`, `status = 'IGNORED'`, no tenant mutated) and alert ops (`404` or `200` per Stripe retry policy — prefer `404` only if transient race possible, else `200` alert to avoid infinite retry storms).
   - `1` match → cross-check any supplied `metadata.billingAccountId` / `metadata.tenantId`; **mismatch → `403` security alert, zero state change**.
5. Verify subscription ownership: `stripeSubscriptionId` must belong to **that exact** `billingAccountId` (reject cross-account subscription ID injection with `403`).
6. Open ONE DB transaction with `SET LOCAL app.current_billing_account_id = resolvedAccountId`:
   - Claim `(stripe, event.id)` atomically in `billing_webhook_events`.
   - On `DUPLICATE_PROCESSED` → commit nothing, return `200 { duplicate: true }`.
   - On `IN_FLIGHT` → return `409` / `202` so Stripe retries after in-flight tx finishes.
   - Guard ordering: if `event.created < subscription.lastStripeEventCreatedAt`, mark `IGNORED` and exit without regressing state!
   - Update subscription / allocations / invoice / `INDEPENDENT` mirror / `tenants` projection atomically, then mark `billing_webhook_events.status = 'PROCESSED'`.
   - On exception: Postgres rolls back all domain mutations; separate tx records `status = 'FAILED'`, `lastError` (sanitized), enabling safe Stripe retry.
7. Strictly **after commit**: emit receipt / dunning notifications via `NotificationsService`.

### 10.2 Mandatory Test Matrix (Mocked Stripe Events + `fleetpulse_phase2_disposable` ONLY)

| Test ID | Scenario | Expected Result |
|---|---|---|
| `B4-01-RAW-SIG` | Valid raw-body signature vs re-serialized whitespace mutation vs missing/bad sig | Raw-body valid = `200`; mutated body / missing / tampered sig = `401`, `0` DB writes |
| `B4-02-IND-HAPPY` | Independent `BillingAccount` receives `invoice.payment_succeeded` | `1` `billing_invoices` row + `1` linked `public.invoices` (`STRIPE_MIRROR`) + tenant `ACTIVE`; `1` email |
| `B4-03-CONSOL-MULTI` | Reseller `BillingAccount` (Tenants A & B linked; Tenant C unlinked) receives consolidated `invoice.payment_succeeded` | `1` reseller `billing_invoices` + `2` `billing_invoice_allocations` (A & B); **Tenant C untouched**; `0` wholesale rows leaked into A or B's `public.invoices` |
| `B4-04-RESELLER-NO-OPS` | Reseller `BILLING_OWNER` (no `UserMembership` in A or B) attempts `/api/vehicles`, `/api/tracking`, `/api/drivers`, `/api/reports`, `/api/documents` | **All `403`**; billing portal + reseller invoice read succeed |
| `B4-05-NO-SIBLING-LEAK` | Tenant A `COMPANY_OWNER` (not reseller `BillingAccountMember`) requests billing account tenants, sibling B's invoice, or wholesale PDF | **All `403`/`404`**; Tenant A sees only its own entitlement allocation |
| `B4-06-META-SPOOF` | Signed event for Reseller Customer A carries `metadata.tenantId = Tenant C` or wrong `stripeSubscriptionId` | **`403`**, zero writes to A, B, or C; security audit logged |
| `B4-07-CONC-PAID` | 5 concurrent identical `invoice.payment_succeeded` deliveries (`event.id = evt_x`) | `1` `PROCESSED` + `4` `duplicate: true` (or `IN_FLIGHT`); exact `1` `billing_invoices` row, `1` email |
| `B4-08-CONC-FAILED` | 5 concurrent identical `invoice.payment_failed` deliveries (`event.id = evt_f`) | **`failedPaymentCount` increments by EXACTLY `1`** (closes Batch 2/3 TOCTOU gap!) |
| `B4-09-OUT-OF-ORDER` | Older `customer.subscription.updated` (`PAST_DUE`, `t=100`) arrives after newer (`ACTIVE`, `t=200`) | Marked `IGNORED`; status remains `ACTIVE` (no regression!) |
| `B4-10-PARTIAL-RETRY` | Simulate DB error mid-transaction after `billing_webhook_events` claim, then replay same `event.id` | First tx rolls back completely (`0` orphan invoice/status); retry re-claims cleanly and succeeds once |
| `B4-11-DUNNING-RACE` | Concurrent `runDunningSweep()` + `invoice.payment_succeeded` on overdue account | Conditional `WHERE status='PAST_DUE' AND pastDueSince <= ...` prevents sweep from overwriting `ACTIVE` with `SUSPENDED` |
| `B4-12-RLS-ISOLATION` | Direct SQL as `fp_app_runtime` with unset `app.current_billing_account_id` or wrong account ID + `fp_billing_worker` attempting `SELECT * FROM vehicles` | `fp_app_runtime` sees `0` billing rows + `42501` on `billing_webhook_events` & direct `INSERT`/`UPDATE`; `fp_billing_worker` gets `42501` on `vehicles`/`positions` |
| `B4-13-TENANT-XFER` | Transfer Tenant A from Independent `BillingAccount` to Reseller `BillingAccount` | Old link `ENDED`, new link `ACTIVE`, unique index blocks `2` `ACTIVE` links; historical Tenant A `public.invoices` preserved; vehicles/GPS unaffected |

---

## 11. Explicit Pre-Approval Checklist

Before implementing **any** code or applying **any** migration on `fleetpulse_phase2_disposable` (and later `fleetdb`), confirm:
1. Approve Prisma schema + SQL migration (Section 3–4), including keeping `public.invoices` (`tenantId NOT NULL`) separate from `public.billing_invoices`.
2. Approve prerequisite Phase 2 quota columns (`maxVehicles = 5000` backfill for the `957`-vehicle enterprise tenant) before enforcing `BillingSubscriptionAllocation` quotas on `fleetdb`.
3. Approve remediation of `roles.ts` (stripping `VIEW_FLEET` / `VIEW_REPORTS` from `RESELLER`), `billing.controller.ts` billing-membership guards, `rawBody` Stripe verification, and removal of fail-open `PLAN-ENTERPRISE`/`PLAN-BUSINESS` defaults.
4. Confirm reseller-suspension grace policy (recommended: 7-day customer self-pay takeover notice before operational lockout).
5. Approve testing Batch 4 exclusively on `fleetpulse_phase2_disposable` with mocked Stripe events first (`fleetdb` remains completely untouched).
