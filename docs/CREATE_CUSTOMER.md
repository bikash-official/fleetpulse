# FleetPulse — Create Customer Guide

Create a brand-new, isolated customer company workspace and Owner login directly from the **Super Admin** console — no code edits, no SQL, no billing setup required for the pilot.

## Click Path

Either path opens the same dialog (visible to **`SUPER_ADMIN`** only):

1. **Settings → Admin Tools → Create Customer** (`/admin/customers?create=1`)
2. **Back Office → Customers → Create Customer** (`/admin/customers`)

> **RBAC:** Customers (`OWNER`, `MANAGER`, `DRIVER`) and `RESELLER` users cannot see the **Create Customer** menu item or button, and `POST /api/admin/tenants` returns **HTTP `403`** for any non-`SUPER_ADMIN` caller.

## Form Fields

| Field | Required | Notes |
| --- | :---: | --- |
| **Company Name** | Yes | Minimum 2 characters. Creates the isolated `Tenant` workspace. |
| **ABN** | No | Optional Australian Business Number (validated with ATO modulus-89 checksum if supplied). |
| **Contact Name** | Yes | Stored as the Owner user's full name. |
| **Email** | Yes | Unique sign-in email for the customer's `OWNER` account (lowercased automatically). |
| **Password** | Yes | Live strength meter; requires **10+ characters** with uppercase, lowercase, digit, and symbol. Hashed server-side with `bcrypt` (cost 12). |
| **Region** | Yes | Defaults to `ap-southeast-2` (Sydney). |
| **Vehicle Limit** | No | Whole number `1–100,000` (defaults to `50`). |

*Pilot scope:* No billing fields, no reseller cascade, and no subscription plan picker are shown on this form.

## Behind the Scenes (`POST /api/admin/tenants`)

All writes run atomically inside a single Prisma `$transaction`:

1. Creates the `Tenant` row (`isActive: true`, `billingStatus: "ACTIVE"`, `region`, optional formatted `abn`, `themeJson.maxVehicles`).
2. Creates the `User` row linked to that `tenantId` with `role: "OWNER"`, `bcrypt`-hashed password, and `mustChangePassword: false` (so they can sign in immediately with the password you share).
3. Writes a `TENANT_PROVISIONED` audit log entry with the email **masked** (e.g., `b***@acme.test`). **Passwords and hashes are never logged or returned.**

## Sharing Credentials With Your Customer

Immediately after clicking **Create Customer**, the dialog switches to the **Customer Created** screen showing:

- **Login URL** (same app URL, ending in `/login`)
- **Email**
- **Password** *(held only in temporary browser memory until you close the dialog)*
- **Copy credentials** button (copies URL, Email, and Password to clipboard)

Paste the copied block into SMS, email, or WhatsApp for your customer.

## Tenant Isolation Guarantee

- Every login issues an HS256 JWT containing the user's verified `tenantId` claim.
- In [tenant.decorator.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/common/tenant.decorator.ts), `@TenantId()` **always** uses `request.user.tenantId` from the verified JWT whenever a Bearer token is present — any spoofed `x-tenant-id` header or query parameter is ignored.
- All dashboard, Live Map (`/tracking`), and vehicle (`/vehicles`) queries filter strictly by that JWT `tenantId`.
- On first login, the customer sees the clean **5-item** sidebar (`Dashboard`, `Live Map`, `Vehicles`, `Alerts`, `Settings`), zero **Admin Tools**, zero **Device Integration**, and zero **IMEI** field in **Add Vehicle**.
