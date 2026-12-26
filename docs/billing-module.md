# Billing & Revenue Module (`BillingModule` & `/invoices`)

## Tariff Plans (AUD, excl. 10% GST)
- **Starter (`PLAN-STARTER`)**: A$49/mo — up to 25 vehicles, 5 users
- **Growth (`PLAN-GROWTH`)**: A$149/mo — up to 150 vehicles, 20 users, NHVR E-Log
- **Business (`PLAN-BUSINESS`)**: A$499/mo — up to 500 vehicles, 50 users, EV BMS, REST API
- **Enterprise (`PLAN-ENTERPRISE`)**: A$1499/mo — up to 5,000 vehicles, 250 users, Cloud Video Queue

## Endpoints
- `GET /api/billing/entitlements` — Trial countdown (14 days), usage vs plan limits, feature flags, dunning state.
- `POST /api/billing/checkout` — Creates checkout session via regional `PaymentProvider` (`stripe-au` default; mock fallback when `STRIPE_SECRET_KEY` is unset; tax code `txcd_10103001`).
- `POST /api/billing/change-plan` — Switches plan with mid-cycle proration + AU GST tax invoice + receipt email.
- `POST /api/billing/webhook` — Handles `checkout.session.completed`, `invoice.payment_succeeded`, `invoice.payment_failed`.
- `POST /api/billing/dunning/run` — Suspends tenants past due >= 7 days.
