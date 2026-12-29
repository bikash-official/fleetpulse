# FleetPulse — Two-Persona Visibility Matrix

> **Primary model:** **Owner / Platform Admin** (`super@fleetpulse.com.au`) vs **Customer / Company Admin** (`admin@fleetpulse.com.au`).
> **Back Office and Super Admin are ONE unified Owner Console** (not two separate apps).
> *Internal footnote:* The 5-rung role engine (`SUPER_ADMIN` > `RESELLER` > `OWNER` > `MANAGER` > `DRIVER`) remains intact in `backend/src/auth/roles.ts` and `fleet-platform/frontend/lib/roles.ts` for future partner, dispatcher, and driver rollouts. Legacy stored role `ADMIN` intentionally maps to `OWNER` (default-deny).

---

## Owner vs Customer Visibility Table

Legend: **✅** = visible / allowed · **—** = hidden / blocked (API returns `HTTP 403`)

| Area / Feature | Route | **Owner / Platform Admin** (`SUPER_ADMIN`) | **Customer / Company Admin** (`OWNER` / legacy `ADMIN`) |
| --- | --- | :---: | :---: |
| **Dashboard** | `/dashboard` | ✅ *(incl. `Pair Tracker` + `Gateway` links)* | ✅ *(no `Pair Tracker` or `Gateway` links)* |
| **Live Tracking** *(6 sub-items)* | `/tracking`, `/playback`, `/trips`, `/routes`, `/addresses`, `/geofences` | ✅ | ✅ |
| **Vehicles → Grid & Groups & Shipments** | `/vehicles`, `/vehicle-groups`, `/shipments` | ✅ *(all 18 cols incl. IMEI/SIM/QR)* | ✅ *(device/IMEI cols hidden; Add Vehicle = Plate, Name, Driver, Group only)* |
| **Vehicles → Pair Device** | `/pair-device` | ✅ | — *(redirects to `/vehicles`; API `403`)* |
| **Vehicles → Device Onboarding / Inventory / SIM / Health / Installations** | `/onboarding`, `/devices`, `/sim*`, `/device-health`, `/installations` | ✅ | ✅ |
| **Vehicles → Registry / Mapping / Troubleshooting / Catalog / Gateway / Simulator** | `/devices/mapping`, `/troubleshooting`, `/device-compatibility`, `/gateway`, `/simulator` | ✅ | — *(redirects to `/dashboard`; API `403`)* |
| **Fuel Management** *(11 sub-items)* | `/fuel`, `/fuel/*`, `/fuel-cards` | ✅ | ✅ |
| **Drivers & Safety** *(9 sub-items)* | `/drivers`, `/elog`, `/dvir`, `/video-telematics`, `/coaching`, `/eld-logs`, `/compliance`, `/documents`, `/video` | ✅ | ✅ |
| **Alerts & Control** | `/alerts`, `/commands` | ✅ | ✅ |
| **Telemetry & Maintenance** *(12 sub-items)* | `/bms`, `/obd`, `/temperature`, `/maintenance`, `/work-orders`, `/parts*`, `/assets`, `/tyres`, `/yard-management`, `/technicians`, `/vendors` | ✅ | ✅ |
| **Reports & Analytics** *(6 sub-items)* | `/reports`, `/charts`, `/analytics`, `/sustainability`, `/custom-reports`, `/cloud-download` | ✅ | ✅ |
| **Finance, Support & Developer Portal** | `/expenses`, `/invoices`, `/crm`, `/integrations`, `/developer`, `/help` | ✅ | ✅ |
| **Settings** *(11 customer items)* | `/settings/{general,master,geofences,technical,billing,bulk,developer,profile}`, `/security`, `/audit-logs`, `/terms` | ✅ | ✅ |
| **Settings → Device Integration** *(12th item)* | `/settings/device-integration` | ✅ *(full CRUD)* | — *(redirects to `/dashboard`; API `403`)* |
| **Settings → Admin Tools → Create Customer** | `/admin/customers?create=1` | ✅ *(atomic Tenant + OWNER creation)* | — *(redirects to `/dashboard`; API `403`)* |
| **Back Office / Super Admin Console** | `/admin/**` *(Customers, Users, Partners, Logs, Subscriptions, Support, Troubleshoot)* | ✅ | — *(redirects to `/dashboard`; API `403`)* |
| **Topbar `View As Customer` Toggle** | Topbar profile menu | ✅ *(preview only)* | — |

### Exact Sidebar Item Counts (`FULL` View Mode)
| Role | `Vehicles & Assets` | `Settings` | `Super Admin` / Back Office |
| --- | :---: | :---: | :---: |
| **`SUPER_ADMIN`** *(Owner)* | **16** *(incl. `Pair Device`)* | **12** *(incl. `Device Integration`)* | ✅ |
| **`OWNER`** *(Customer / legacy `ADMIN`)* | **10** *(no `Pair Device`, no admin/registry items)* | **11** *(no `Device Integration`)* | — |
| *`RESELLER` (internal)* | **15** *(incl. `Pair Device`, no Simulator)* | **12** *(read-only `Device Integration`)* | ✅ *(scoped)* |
| *`MANAGER` (internal; default `CUSTOMER_SIMPLE`)* | **3** *(in `FULL` mode; no `Pair Device`)* | **11** *(no `Device Integration`)* | — |
| *`DRIVER` (internal; default `CUSTOMER_SIMPLE`)* | **3** *(in `FULL` mode; no `Pair Device`)* | **11** *(no `Device Integration`)* | — |

---

## Troubleshooting: "I can't see Device Integration"

1. Confirm you are signed in as **`super@fleetpulse.com.au`** (literal DB role `SUPER_ADMIN`), **not** `admin@fleetpulse.com.au` (legacy `ADMIN` maps to `OWNER`, hiding `Device Integration` and `/admin/**` by design).
2. Run the SQL check (PostgreSQL table name is `users`):
   ```sql
   SELECT email, role, "tenantId", "mustChangePassword"
   FROM users
   WHERE email IN ('super@fleetpulse.com.au', 'admin@fleetpulse.com.au', 'dispatch@fleetpulse.com.au')
   ORDER BY role, email;
   ```
3. Run `node backend/scripts/seed-personas.mjs` against your `DATABASE_URL` (local `fleetdb`, Supabase Postgres, or AWS RDS) — see [DEMO_LOGINS.md](DEMO_LOGINS.md).
4. If signed in as `SUPER_ADMIN` and still seeing 11 Settings items, click **Exit Preview** in the amber `View As Customer` banner.
5. For live Vercel, confirm `NEXT_PUBLIC_API_URL` points to a reachable HTTPS backend and hard-refresh (`Ctrl+Shift+R`).
