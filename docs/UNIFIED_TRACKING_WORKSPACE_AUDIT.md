# FleetPulse Unified Enterprise Tracking Workspace — Phase 0 Audit

**Date:** 2026-12-27  
**Branch:** `feat/enterprise-operations-and-backoffice`  
**Database:** PostgreSQL (`fleetdb`, `14/14` migrations applied, `957` vehicles, `0` deleted/archived)

## 1. Existing Infrastructure Inventory (Verified in Source & DB)

| Layer | Existing Asset | Status | Live DB Rows |
|---|---|---|---|
| Frontend Tracking | `fleet-platform/frontend/app/tracking/page.tsx` | Partial — works, but lacks multi-filter toolbar, docked right panel, and embedded playback | — |
| Left Tree | `components/TrackingTree.tsx` | Partial — 4-level `Company → Branch → Group → Vehicle`, group checkboxes only, no driver name | — |
| Central Map | `components/LiveMap.tsx` | Partial — WebGL heading arrows, EV halos, clusters, 4 Esri layers, geofences; missing route/playback trail, multi-select highlight, stale GPS badge, compact marker popover | — |
| Right Drawer | `components/VehicleDetailsDrawer.tsx` | Partial — 8 tabs present, floating overlay, real field bugs (`cellDeltaMv` vs `cellVoltDiffMv`, `d.title` vs `d.name`), missing history/OTP/role gate | — |
| Playback | `app/playback/page.tsx` + `components/PlaybackMap.tsx` | Separate route (redirects out of `/tracking`), speeds `1x/2x/4x/6x` only | `1,238` positions |
| Fleet API | `backend/src/dashboard/dashboard.service.ts` | Works — missing driver, device serial, heartbeat, APN (non-secret), voltage in tracking DTO | `957` vehicles |
| WebSocket | `backend/src/realtime/positions-ws.service.ts` | Works — tenant-scoped `/ws/positions` with JWT auth under `STRICT_AUTH=true` & masked IMEI | — |
| Vehicle Detail API | `backend/src/vehicles/vehicles.module.ts` (`GET /api/vehicles/:id`) | Bug — unmasked `gpsDevice.imei`; documents query omits `vehicleId` FK; missing positions, commandLogs, sensorBindings, heartbeat, errorLogs | `50` vehicle docs |
| Trips & Playback API | `backend/src/trips/trips.module.ts` | Partial — `GET /api/trips/playback` handles gaps/invalid coords/teleport jumps; `GET /api/trips` lacks `from`/`to` filters | `240` trips |
| Commands / Security | `backend/src/telemetry/telemetry-engine.{controller,service}.ts` | Partial — `@Roles` + `CommandLog` + honest `QUEUED_LOCAL` / `DISPATCHED_PENDING_ACK`; missing OTP challenge, moving-vehicle safety check, `AuditLog` link | `24` command logs |
| Sensors / Telemetry | `bms`, `obd`, `temperature`, `tyres`, `fuel`, `vehicle_sensor_bindings` | Existing endpoints live and tenant-scoped | `90` BMS, `80` OBD, `40` temp, `144` bindings |
| Geofences | `settings/geofences` + `components/GeofenceModal.tsx` | Works | `8` geofences |

## 2. Concrete Bugs & Gaps Identified

1. **Bug — `VehicleDetailsDrawer` BMS field mismatch:** reads `cellDeltaMv` instead of Prisma `cellVoltDiffMv`; omits `currentA`, `capacityAh`, `chargerStatus`.
2. **Bug — `VehicleDetailsDrawer` Document field mismatch:** reads `d.title` instead of `d.name`; misses `number`, `status`, inline upload.
3. **Bug — `GET /api/vehicles/:id` leaks raw IMEI & misses workspace documents:** returns `gpsDevice: true` unmasked and only filters `ownerType: 'VEHICLE', ownerId`, ignoring `vehicleId`.
4. **Gap — Disconnected Playback:** clicking Playback navigates away to `/playback` instead of expanding an in-workspace bottom playback engine with `1x / 2x / 4x / 8x / 16x` speeds synchronized with the main `LiveMap`.
5. **Gap — Top Status Bar & Multi-Filter Toolbar:** status counters lack clickable percentage cards at workspace top; no combined `Company / Branch / Group / Connectivity / Driver / Geofence / Refresh / Export CSV` toolbar.
6. **Gap — Hierarchy & Selection:** `TrackingTree` lacks company/branch select-all checkboxes, assigned driver label, and DOM-bounded load-more pagination for large fleets.
7. **Gap — Map Integration:** `LiveMap` cannot yet draw selected trip routes, historical playback trails/markers, multi-selected vehicle rings, or clear stale GPS indicators.
8. **Gap — Security Controls & OTP:** `Security` tab lacks role-based hiding, connectivity & moving-vehicle safety checks, server-verified single-use OTP challenge, and immutable command history list.
9. **Gap — Real Hardware Limitations (Honesty):** Physical GPS hardware, Australian LTE-M/NB2 SIM telemetry, reverse geocoding API, and SMS OTP delivery remain **UNVERIFIED / MOCKED**. Missing fields must always render `Not Supported` / `Not Reported` / `N/A`.

## 3. Zero-Duplication Implementation Plan

- **Zero new Prisma tables or destructive migrations** — reuse existing `14` migrations and `957`-vehicle benchmark untouched.
- **Backend (additive extensions only):**
  1. `dashboard.service.ts`: enrich `TrackingVehicleDto` with `deviceSerialNumber`, `lastCommunicationAt`, `heartbeatStatus`, `externalBatteryVoltage`, `simStatus`, `apn`, `assignedDriverId`, `assignedDriverName`, `hasElock`, `sensorCount`; extend search to driver name & device serial.
  2. `vehicles.module.ts` (`GET /api/vehicles/:id`): mask `imei`/`satelliteImei`/`secondarySimNumber`; include `vehicleId` in documents OR-filter; attach `heartbeat`, `simCards` (non-secret fields only), `errorLogs`, recent `positions` (20), `commandLogs` (20), `sensorBindings` (`sensorCatalog`), `temperatureReadings` (10), `fuelRecords` (15), `obdReadings` (5).
  3. `trips.module.ts`: add `from`/`to` date-range filtering on `GET /api/trips`.
  4. `telemetry-engine.{controller,service}.ts`: add Redis/memory-backed single-use OTP challenge (`POST /api/telemetry/commands/otp`), moving-vehicle safety rejection (`speed >= 5 km/h` for `engineStop`), `AuditLog` persistence, and honest lifecycle metadata (`ACCEPTED_LOCAL_QUEUE` vs `DISPATCHED_PENDING_ACK`, `executedConfirmed: false`).
- **Frontend (one unified `/tracking` command centre):**
  1. Top clickable Fleet Status Bar (count + `%` + status color).
  2. Combined Multi-Filter Toolbar (debounced search, company, branch, group, connectivity, driver, geofence spatial check, refresh, formula-safe CSV export, playback toggle).
  3. Collapsible & resizable Left `TrackingTree` (company/branch/group/vehicle checkboxes, driver name, live/stale dot, inline playback & inspect triggers).
  4. Enhanced Central `LiveMap` (live vs stale markers, multi-selected highlight ring, trip/playback route segments & markers, moving cursor, marker hover popover + collapsed-panel click popover).
  5. Collapsible & resizable Docked Right `VehicleDetailsDrawer` (8 upgraded tabs backed by real API data, inline doc upload, OTP security flow, command history, honest `Not Supported` / `Not Reported`).
  6. New `components/TrackingPlaybackBar.tsx` expandable bottom historical playback panel (`1x/2x/4x/8x/16x`, prev/next event, scrubbing, toggles) synced live to `LiveMap`.
- **Keep `/playback` route working** as a standalone fallback bookmark.
