# Vehicle Workspace Guide

The **Vehicle Workspace** consolidates fleet grid management, multi-tab asset configuration, hardware endpoint provisioning, sensors, and compliance documents into one tenant-scoped operational interface.

## Routes & API Endpoints

| Route / Endpoint | Purpose |
|---|---|
| `GET /vehicles` | 18-column operational fleet grid with sticky sortable headers, column visibility toggles, CSV export, multi-select archive, QR modal, and `CUSTOMER_SIMPLE` device-column stripping. |
| `GET /vehicles/[id]` | 4-tab unified editor (`General`, `Profile`, `Sensors`, `Document`) with Server Address banner, Copy From modal, Calibration modal with Recharts preview, and sticky Save bar. |
| `GET /pair-device` | 5-step guided hardware pairing wizard with live `/api/onboarding/verify` polling. |
| `GET /vehicle-groups` | Fleet group CRUD with color tags and membership counts. |
| `GET /api/vehicles/grid` | Paginated 18-column projection with `company`, `branch`, `group`, `status`, `deviceType`, and `search` filters; IMEI and SIM values are always masked (`••••XXXX`). |
| `GET /api/vehicles/:id/workspace` | Returns `{ serverAddress, qrDataUrl, general, profile, sensors, documents, catalogs }` in one request. |
| `PATCH /api/vehicles/:id/workspace` | Atomically saves edits across all 4 tabs inside a Prisma `$transaction` and records `VEHICLE_WORKSPACE_SAVED` in `audit_logs`. |
| `POST /api/vehicles/:id/copy-from/:sourceId` | Clones vehicle profile, tolerances, shift assignment, and sensor bindings from another vehicle in the same tenant (`VEHICLE_CONFIG_COPIED`). |
| `POST /api/vehicles/:id/qr` | Generates a QR data URL containing `{ vehicleId, plate, imeiMasked, protocol, server, port }` (never raw IMEI or credentials). |
| `GET /api/vehicles/:id/installation-card` | Streams the existing PDF installation card via `DeviceOnboardingService.generateConfigCardPdf`. |
| `POST /api/vehicles/:id/pair-device` | Atomically binds a 15-digit IMEI (`400` invalid, `409` assigned elsewhere) and optional SIM ICCID, updates `installationDate`, logs `DEVICE_PAIRED`, and returns `{ serverAddress, qrDataUrl }`. |

## Additive Schema (`20270101_vehicle_workspace`)

- **Zero `DROP` statements**; every new column is nullable or defaulted and guarded with `IF NOT EXISTS`.
- **9 new enums:** `VehicleCategory`, `PermitType`, `CostBasedOn`, `SensorArrayMode`, `EngineWorkHourMode`, `SpeedDetectionSource`, `SensorConnectionType`, `SensorReadingType`, `ViewMode`.
- **Extended models:** `Tenant` (`viewMode`), `User` (`viewMode`), `Vehicle` (34 Profile/General operational columns), `GpsDevice` (7 telemetry/shift/tolerance columns), `Document` (nullable `vehicleId` FK).
- **New models:** `VehicleGroup`, `VehicleGroupMember`, `ShiftGroup`, `Shift`, `SensorCatalog`, `VehicleSensorBinding`.

## Data Masking & Tenant Isolation

- All queries scope strictly by JWT `tenantId` (`deletedAt: null` on vehicles).
- Cross-tenant lookups return `404 Not Found`.
- `IMEI`, `SIM`, `satelliteImei`, and `secondarySimNumber` are masked (`••••XXXX`) on read; editing a masked placeholder leaves the stored value unchanged.
- Submitting an unmasked 15-digit IMEI validates `/^\d{15}$/` before persistence.
