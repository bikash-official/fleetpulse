# Expansion Readiness — Australia → Nepal → India → Global

FleetPulse uses region-driven adapter interfaces so new markets launch via tenant configuration (`Tenant.region`) rather than code forks.

## 1. Regional Configuration Matrix (`GET /api/settings/region-config`)

| Region Code | Market | Currency | Tax | Default Locale | Payment Adapters (`PaymentProvider`) | SMS Adapters (`SmsProvider`) | Data Residency |
|---|---|---|---|---|---|---|---|
| `ap-southeast-2` | Australia | `AUD` | GST 10% (`txcd_10103001`) | `en` | `StripeAuProvider` | `TwilioSmsAdapter` (Sender: `FleetPulse`) | Primary AWS Sydney (`ap-southeast-2`), Privacy Act 1988 |
| `ap-south-np` | Nepal | `NPR` | VAT 13% (`NP-VAT-13`) | `ne` | `EsewaNepalProvider`, `KhaltiNepalProvider` | `AakashSmsAdapter`, `SparrowSmsAdapter` | Sydney primary + Nepal gateway adapters; Mumbai replica on launch |
| `ap-south-1` | India | `INR` | GST 18% (`IN-GST-18`) | `hi` | `RazorpayIndiaProvider` (UPI/cards) | `Msg91SmsAdapter` (TRAI DLT template ID) | AWS Mumbai (`ap-south-1`) read-replica / regional write isolation |

> **AWS region code correction:** The original rollout note referred to Mumbai as `ap-southeast-1`. In AWS, `ap-southeast-1` is **Singapore**; **Mumbai is `ap-south-1`**. All FleetPulse code and Terraform plans use `ap-south-1` for Mumbai.

## 2. Frontend Internationalization (`next-intl`)
- Library: `next-intl` wrapped via `fleet-platform/frontend/components/LocaleProvider.tsx` (`timeZone="Australia/Sydney"`).
- Locale bundles: `fleet-platform/frontend/messages/{en,ne,hi}.json`.
- Switcher: Profile menu in `Topbar.tsx` persists `fleetpulse_locale` in `localStorage` and broadcasts `fleetpulse-locale-change`.
- **RTL readiness:** `LocaleProvider` dynamically sets `document.documentElement.lang` and `document.documentElement.dir = "rtl"` for RTL locales (`ar`, `ur`, `fa`, `he`), and `Sidebar.tsx` uses logical Tailwind borders (`border-s-[3px]`, `border-e`).

## 3. Payment & SMS Adapter Env Keys (Mock Mode When Unset)
- **Australia:** `STRIPE_SECRET_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `AWS_SES_REGION`, `AWS_SES_FROM`
- **Nepal:** `ESEWA_MERCHANT_CODE`, `KHALTI_SECRET_KEY`, `AAKASH_SMS_TOKEN`, `SPARROW_SMS_TOKEN`, `SPARROW_SMS_FROM`
- **India:** `RAZORPAY_KEY_ID`, `MSG91_AUTH_KEY`, `MSG91_SENDER_ID`, `MSG91_DLT_TEMPLATE_ID`

All adapters run in **explicit mock mode** (`mode: "mock"`) locally with zero secret leakage.

## 4. India Latency Plan — AWS Mumbai (`ap-south-1`) Read Replica
1. Provision an RDS PostgreSQL 15 cross-region read replica in **`ap-south-1` (Mumbai)** replicating from `ap-southeast-2`.
2. Route read-heavy dashboard/chart/report endpoints for `region === 'ap-south-1'` tenants to the replica (`DATABASE_READ_URL_IN`), targeting `< 40ms` p95 from Mumbai/Delhi/Bengaluru.
3. For DPDP Act strict data-residency tenants, deploy a regional write cluster in `ap-south-1` (same Docker images + Terraform module parameterized by `aws_region`).
