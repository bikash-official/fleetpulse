# Unified Enterprise Tracking Workspace

FleetPulse **Unified Tracking** (`/tracking`) brings fleet health status cards, hierarchical vehicle management, multi-layer live mapping, an 8-tab asset detail panel, OTP-gated security controls, and an embedded historical playback engine into **one operational command window**.

## Workspace Layout

| Area | Component | Capabilities |
|---|---|---|
| **Top Fleet Status Bar** | `app/tracking/page.tsx` | 6 clickable cards (`Running`, `Idle`, `Stopped`, `Inactive`, `No Data`, `Total Vehicles`) showing exact count, fleet `%`, status dot, and active filter outline |
| **Multi-Filter Toolbar** | `app/tracking/page.tsx` | Debounced search (plate, IMEI, VIN, model, SIM, serial, driver), `Company`, `Branch`, `Group`, `Connectivity` (`Online`/`Offline`/`Faulty`/`Stale >15m`), `Driver`, `Geofence` (`@turf/turf` `booleanPointInPolygon`), `Refresh`, formula-safe CSV `Export`, and horizontally scrollable layout on mobile |
| **Left Vehicle Hierarchy** | `components/TrackingTree.tsx` | Collapsible & drag-resizable `Company → Branch → Vehicle Group → Vehicle` tree; select-all checkboxes at every level; driver label; live/stale badge; inline `Playback` & `Inspect` actions; DOM-bounded `"Load 120 more"` pagination |
| **Central Live Map** | `components/LiveMap.tsx` | MapLibre WebGL directional arrows, EV halos, clustering, 4 Esri layers (Street/Satellite/Light/Dark), geofences, cyan multi-select rings, trip & playback polylines, synchronized cursor, `ResizeObserver`, and fullscreen/share/fit controls |
| **Right Detail Panel** | `components/VehicleDetailsDrawer.tsx` | Docked & drag-resizable on desktop (overlay drawer on mobile) with 8 internal tabs: `Overview`, `Trip` (date presets + server filter), `Location` (copy coords + fix attributes + history), `Device` (masked IMEI/SIM/ICCID, non-secret APN, heartbeat, errors), `Fuel / Engine` (records, OBD, honest `Not Supported`), `Sensors` (bindings, temperature, TPMS, EV BMS `cellVoltDiffMv`), `Security` (role-gated, safety check, server-verified OTP, audit history), `Docs / Driver` (fixed `name`, status badges, inline upload, assignment history) |
| **Bottom Playback Engine** | `components/TrackingPlaybackBar.tsx` | Expandable timeline bar inside `/tracking` with `1x`, `2x`, `4x`, `8x`, `16x` speeds, Play/Pause/Stop/Replay, scrubbing, Prev/Next event jumping, gap/drop reporting, layer toggles, and live map sync |

## Security & Data Integrity Guarantees

- **Zero fabricated telemetry:** Unavailable readings display `Not Supported` / `Not Reported` / `N/A`; stale positions (`> 15 min` or `NO_DATA`) are flagged explicitly.
- **Masking:** `IMEI`, `SIM`, `ICCID`, `satelliteImei`, and `secondarySimNumber` are masked (`••••XXXX`) on `/api/dashboard/vehicles` and `/api/vehicles/:id`; `apnPassword` is never exposed.
- **Command safety & OTP:** `POST /api/telemetry/commands/otp` issues a single-use SHA-256-hashed 6-digit challenge (5-minute TTL, `@Roles` enforced, `AuditLog` persisted). `engineStop` blocks moving vehicles (`speed >= 5 km/h`) unless explicitly overridden with a reason, and responses honestly distinguish `ACCEPTED_LOCAL_QUEUE` vs `DELIVERED_TO_ENGINE` with `executedConfirmed: false` until verified hardware ACK.
- **External providers:** In `NODE_ENV=production`, SMS OTP returns `deliveryMode: 'EXTERNAL_SMS_REQUIRED'` (no fake SMS sent). Physical GPS hardware and AU cellular/IPv6 remain `UNVERIFIED`.
- **Standalone route preserved:** `/playback` remains available as a bookmark fallback.
