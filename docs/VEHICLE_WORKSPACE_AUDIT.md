# FleetPulse — Vehicle Workspace Audit (Phase 0)

- **Date:** 2026-12-27
- **Active Branch:** `feat/enterprise-operations-and-backoffice` (HEAD `b47595a`; verified ancestor `6251c3d` present via `git merge-base --is-ancestor 6251c3d HEAD` = `0`)
- **Baseline:** `13` immutable applied migrations, `957`-vehicle benchmark exact (`144` running / `22` idle / `611` stopped / `173` inactive / `7` no-data, `81.19%`), `0` pending drift.

> **Branch Safety Note:** Prompt references `feat/gps-gateway-audit-hardening (6251c3d)`. That branch was already merged into `main` (`7fd5f2b`) via PR #1, and Phases 12–14 sit atop it on `feat/enterprise-operations-and-backoffice` (`b47595a`). Work continues safely on `feat/enterprise-operations-and-backoffice` without discarding Phases 12–14.

## 1. Existing Assets (To Extend — Do NOT Duplicate)

| Asset | Current State | Reuse Strategy |
|---|---|---|
| `backend/src/vehicles/vehicles.module.ts` | CRUD (`GET`, `GET /groups`, `GET /:id`, `POST`, `PATCH`, `POST /:id/archive`, `POST /:id/restore`) | Extend in-place with `/grid`, `/:id/workspace`, `/:id/copy-from/:sourceId`, `/:id/qr`, `/:id/installation-card`, `/:id/pair-device`, `sensors`, `vehicle-groups`, `shifts`, `view-mode`, `server-address` |
| `backend/src/device-onboarding/device-onboarding.service.ts` | `generateConfigCardPdf()`, `QRCode.toDataURL()`, `listDeviceModels()`, `AU_CARRIERS`, `assignVehicle()`, `assignSim()` | Reuse existing PDF install-card generator & QR generation inside `/vehicles/:id/installation-card` and `/pair-device` |
| `backend/prisma/schema.prisma` | `Vehicle` (has `registrationNumber`, `vin`, `fuelType`, `odometerKm`, `vehicleType`, `vehicleGroup`), `GpsDevice`, `Document` (`ownerType`/`ownerId`) | Additive migration `20270101_vehicle_workspace` adds missing nullable/defaulted profile, GPS, document FK, group/shift, sensor catalog, binding, and `ViewMode` columns/models (`0 DROP`) |
| `fleet-platform/frontend/components/ui/*` | `DataTable`, `FilterToolbar`, `PageHeader`, `DetailDrawer`, `ConfirmDialog`, `SummaryCardGrid`, `EmptyState`, `Skeleton` | Reuse directly — zero parallel UI table/dialog implementations |
| `fleet-platform/frontend/components/GeofenceMap.tsx` | Interactive polygon click-to-draw map | Reuse inside upgraded `GeofenceModal` launched from both `/tracking` and `/settings/geofences` |
| `fleet-platform/frontend/app/vehicles/page.tsx` | 8-column registry with modal Add & DetailDrawer | Upgrade to 18-column workspace grid linking to `/vehicles/[id]` |
| `fleet-platform/frontend/lib/navigation.ts` | `NAVIGATION_MODULES` & `BACKOFFICE_NAVIGATION_MODULES` | Add `ViewMode` (`FULL` vs `CUSTOMER_SIMPLE`) filtering helper + `/pair-device` + `/vehicle-groups` |

## 2. Capability Gap Matrix

| Capability | Existing | Missing / Added in Vehicle Workspace Upgrade |
|---|---|---|
| 18-column vehicle grid (IMEI, SIM, DeviceType, DistanceCounter, SpeedDetection, TZ, Dates, Sensors, Docs, QR, Tracker ID/Serial) | 8 columns | `GET /api/vehicles/grid` + sticky sortable 18-col table, visibility toggle, CSV/XLSX export, bulk toolbar |
| 4-tab Vehicle Workspace (`General | Profile | Sensors | Document`) | Basic DetailDrawer | Dedicated `/vehicles/[id]` + `GET/PATCH /api/vehicles/:id/workspace` atomic transaction |
| Vehicle Profile (30+ fields: fuel idling `1.89 L/hr`, RFID timeout `120s`, cost basis, warranty, dates, tolerances, G-sensor, work hours) | 12 core fields | Additive `Vehicle` columns + grouped fieldsets |
| Server Address Banner (`host:port TCP/UDP` + Copy + Install Card PDF + SMS draft) | Not centralized | `ServerAddressService` + gradient banner on General tab & Pair Device confirmation |
| Copy From vehicle config | Missing | `POST /api/vehicles/:id/copy-from/:sourceId` + picker modal |
| Full Sensor Catalog (60+ sensors + calibration modal + bulk template) | Fuel sensors only | `SensorCatalog` (60 seeded) + `VehicleSensorBinding` + virtualized/filterable catalog table + calibration modal |
| Vehicle Groups & Shift Groups CRUD | String `vehicleGroup` column | `VehicleGroup`, `VehicleGroupMember`, `ShiftGroup`, `Shift` models + `/vehicle-groups` |
| Pair Device Wizard | 8-step `/onboarding` | Standalone 5-step `/pair-device` atomic bind + live radar polling |
| Unified Geofence Modal (Public/Private, Category, Group, Type, Contact, Draw tools) | Inline page only | Reusable `GeofenceModal.tsx` opened from `/tracking` `+` and `/settings/geofences` |
| `CUSTOMER_SIMPLE` vs `FULL` View Mode | Role filter on Admin only | `ViewMode` enum on `Tenant` + `User`, `GET/PATCH /api/view-mode`, Sidebar collapse to 5 core items, Profile toggle |

## 3. Baseline Integrity Confirmed
- `13` immutable migrations verified intact.
- `957` vehicles intact (`144` / `22` / `611` / `173` / `7`, `81.19%`).
- Zero third-party brand names in UI strings (`FleetPulse` branding only).
