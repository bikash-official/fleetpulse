# FleetPulse Tracking Workspace (3-Pane Widget-Rail Guide)

The **3-Pane Tracking Workspace** (`/tracking`) consolidates fleet status monitoring, multi-level hierarchy selection, live MapLibre visualization, an ordered **19-widget selected-vehicle rail**, top-center historical playback, signed live sharing, and OTP-gated security controls into one window.

## Architecture & Endpoints (Zero Duplicate Modules)

All endpoints live inside `VehiclesModule` (`backend/src/vehicles/tracking-workspace.controller.ts`), reusing `DashboardService`, `analyzePlaybackPoints`, `ViewModeService`, and `PrismaService`. Preferences persist inside the existing `users.preferences` JSON column (**0 new migrations**).

| Endpoint | Purpose |
|---|---|
| `GET /api/tracking/status-bar` | 6 DB-backed status cards (`Running`, `Idle`, `Stopped`, `Inactive`, `NoData`, `Total`) with counts, `%`, availability, immobilizer/faulty/alert metrics |
| `GET /api/tracking/tree` | `Company → Branch → Group → Vehicle` tree with node counts and row telemetry |
| `GET /api/tracking/vehicles/:id/rail` | Single-request payload for all 19 widgets (`summary`, `actionStrip`, `network`, `security`, `location`, `objectInfo`, `alerts`, `fuel`, `deviceInfo`, `todayActivity`, `deviceParams`, `fuelConsumption`, `speed`, `temperature`, `nearBy`, `documents`, `driverActivity`, `tpms[]`, `ble[]`) |
| `GET /api/tracking/vehicles/:id/playback` | Paginated gap-safe historical positions, events, stops, idles, speed violations |
| `GET /api/tracking/vehicles/:id/trail` | Recent movement trail polyline coordinates |
| `POST /api/tracking/vehicles/:id/share-link` | HMAC-SHA256 signed expiring public tracking link + QR code (`AuditLog` recorded; uses first origin in `FRONTEND_ORIGIN`) |
| `GET /api/tracking/share/:token` | `@Public()` signed-link resolver returning only opted-in fields |
| `GET / PATCH /api/tracking/preferences` | Per-user `railWidgets`, `hiddenRailWidgets`, `tooltipWidgets` (max 12), and `treeColumns` |

## View Modes

- **`FULL`:** Full 19-widget rail (17 always-available + conditional `TPMS` / `BLE` when hardware/bindings exist), pin/reorder/hide controls, OTP security controls, configurator modal.
- **`CUSTOMER_SIMPLE`:** Collapses the sidebar to 5 items AND collapses the right rail to **5 widgets only**: `Vehicle Summary`, `Location`, `Alerts`, `Fuel`, and `Today Activity`.

## Honesty & Limitations

- Absent sensor values render `Not Supported` / `Not Reported` / `No Record Found`.
- Live freshness tags distinguish `LIVE`, `LAST_KNOWN`, `SIMULATED`, and `NO_DATA`.
- Physical GPS hardware, AU cellular/IPv6, reverse geocoding API, and external SMS OTP delivery remain **UNVERIFIED / MOCKED**.
