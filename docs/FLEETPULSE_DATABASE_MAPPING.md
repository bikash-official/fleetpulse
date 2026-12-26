# FleetPulse — Phase 0 Database Mapping & Migration Verification

**Engine:** PostgreSQL `15-alpine` (`fleetpulse-postgres`, `localhost:5432`, DB `fleetdb`, **running & healthy**).  
**ORM:** Prisma `5.22.0` (`backend/prisma/schema.prisma`).  
**Totals:** `57` models · `1` enum (`VehicleStatus`).

---

## Live Migration Status & Chronology Audit

`npx prisma migrate status` reported: **`7 migrations found in prisma/migrations — Database schema is up to date!`**

However, direct inspection of `_prisma_migrations` and Windows filesystem timestamps exposed **two chronology anomalies** that must be documented (do **not** rename already-applied migrations!):

| Migration Folder Name | File Creation Time (Local IST) | DB `finished_at` (UTC) | DB `rolled_back_at` (UTC) | Notes |
|---|---|---|---|---|
| `20261219111933_init_fleetpulse_schema` | `2026-12-19 16:49:33` | `2026-12-19 12:56:35.707` | — | Applied cleanly |
| `20261219124500_add_no_data_vehicle_status` | `2026-12-19 18:15:38` | `2026-12-19 12:56:35.735` | — | Applied cleanly |
| `20261219_add_fleetpulse_business_tables` | `2026-12-19 19:30:12` | `2026-12-19 14:00:34.731` | — | Sorted after `124500` because `'1' < '_'` in ASCII |
| `20261220_fleetpulse_business_layer` *(attempt 1)* | `2026-12-26 01:04:44` | *NULL* | `2026-12-25 19:35:20.124` | Rolled back once during initial run |
| `20261220_fleetpulse_business_layer` *(attempt 2)* | `2026-12-26 01:04:44` | `2026-12-25 19:35:27.251` | — | Re-applied 7s later; clean now |
| `20261226_billing_whitelabel_i18n` | `2026-12-26 01:51:58` | `2026-12-25 20:22:05.469` | — | Current-day label |
| `20261227_fleetpulse_uffizio_extras` | `2026-12-26 02:17:08` | `2026-12-25 20:47:13.976` | — | **Future-dated folder name** relative to `2026-12-26` |
| `20261228_fleetpulse_enterprise_suite` | `2026-12-26 07:19:58` | `2026-12-26 01:50:26.990` | — | **Future-dated folder name** relative to `2026-12-26` |

**Rule going forward:** Use genuine Prisma UTC timestamps (`YYYYMMDDHHMMSS_<name>`) for all future additive migrations; take a verified `pg_dump` backup before running any migration against staging/production.

---

## Live Read-Only Database Counts (`fleetdb`)

| Table | Verified Rows | Notes |
|---|---:|---|
| `tenants` | `1` | Single Sydney benchmark tenant (`tenant_fleetpulse_sydney`) |
| `vehicles` | `957` | Exact benchmark fleet |
| `gps_devices` | `957` | 1:1 with seeded vehicles |
| `positions` | `1,094` | Historical/benchmark positions |
| `fuel_records` | `120` | Non-EV benchmark fuel records |
| `alerts` | `176` | Benchmark alerts |
| `tickets` | `94` | CRM benchmark tickets |
| `dvir_reports` | `60` | HVNL DVIR benchmark |
| `video_events` | `24` | Simulated dashcam events |
| `shipments` | `40` | Customer portal shipments |
| `planned_routes` | `13` | `13` rows (historical docs said `12`) |
| `maintenance_predictions` | `8` | Heuristic v1 predictions |

---

## All 57 Prisma Models by Domain

- **Core Multi-Tenancy & Fleet (5):** `Tenant` (`86` fields), `User`, `Vehicle` (`51` fields), `GpsDevice` (`traccarDeviceId` legacy column retained), `Position`.
- **Operations & Tracking (5):** `Driver`, `DriverAssignment`, `Trip`, `Geofence`, `GeofenceEvent`.
- **Alerts & Messaging (5):** `Alert`, `AlertRule`, `AlertDelivery`, `Reminder`, `Announcement`.
- **CRM & Field Service (4):** `Ticket`, `Technician`, `TechnicianTask`, `TechnicianLeave`.
- **Commercial, Parts & Expenses (6):** `TariffPlan`, `Invoice`, `Part`, `Vendor`, `ExpenseCategory`, `Expense`.
- **Telemetry & Sensors (6):** `FuelRecord`, `BmsReading`, `ObdReading`, `TemperatureReading`, `RfidScan`, `LoadReading`.
- **Compliance & Safety (6):** `Document`, `ELogEntry`, `ELogViolation`, `ELogUnlockRequest`, `DriverAttendance`, `DvirReport`.
- **Platform, Exports & Audit (9):** `DownloadRequest`, `ApiKey`, `AuditLog`, `UserAccessLog`, `DeviceErrorLog`, `ScheduledReport`, `SavedReportFilter`, `CommandLog`, `EmailLog`.
- **Layouts & Developer (3):** `DashboardLayout`, `WebhookEndpoint`, `WebhookDelivery`.
- **Enterprise Suite (8):** `AccountingConnection`, `DashcamDevice`, `VideoEvent`, `Customer`, `Shipment`, `PlannedRoute`, `MaintenancePrediction`, `ReportTemplate`.

*(Enum: `VehicleStatus` = `RUNNING | IDLE | STOPPED | INACTIVE | NO_DATA`.)*

---

## Missing Canonical Models for Target Architecture (`A`–`AF`)

Do **not** create duplicate models for existing functions. Only add these genuinely missing models (additive migrations, approved per phase):

1. **Phase 2 (Tenants, RBAC, Branches):** `Branch`, `Role`, `Permission`, `UserSession` (refresh token revocation), `Reseller` (or `parentTenantId` + `tenantType` on `Tenant`).
2. **Phase 3 (Vehicles, Devices, SIM):** `VehicleGroup`, `VehicleCategory`, `DeviceBrand`, `DeviceModel`, `DeviceProtocol`, `SimCarrier`, `SimResource`, `SimAssignment`, `LocationConsent`, `LocationRequestLog`, `ProviderUsageLog`, `BulkImportJob` (with row-level validation errors).
3. **Phase 5 (Geofence, Address, Alert Rules):** `AddressBookEntry`, `AddressCategory`, `GeofenceGroup`, `GeofenceAssignment`, `AlertRuleVersion`, `AlertEscalationPolicy`.
4. **Phase 6 (Fuel Reference Module):** Extend `FuelRecord` (additive nullable columns: `driverId`, `fuelType`, `unitPrice`, `unit`, `paymentMethod`, `receiptUrl`, `notes`, `isFullTank`, `voidedAt`, `voidedBy`, `voidReason`) + add `FuelSensor`, `FuelSensorReading` (immutable raw readings), `FuelAdjustment` (approval workflow preserving original values).
5. **Phase 7–14:** `MaintenancePlan`, `MaintenanceRequest`, `PartStockMovement`, `PurchaseRecord`, `VendorPayment`, `TicketComment`, `TicketAttachment`, `SlaPolicy`, `AlertCooldown`.
