# Physical Test A Execution Report — Native FleetPulse Gateway (Phase 12)

> **Overall Test A Status: `UNVERIFIED` — No physical `FTM927-Q5AB0` / `FMC130-ME3` or activated AU IoT SIM connected in this workspace.**  
> **Zero fabricated results.** Traccar Test B remains disabled (`DISABLE_POLLER=true`) for the native pilot and is **not** marked passed.

## Test A Architecture
`Physical FTM927-Q5AB0 / FMC130-ME3 → Activated AU IoT SIM → LTE-M/Cat-1 → Static DNS (A + AAAA) → Dual-Stack NLB → Native TCP :6027 → TeltonikaCodec8Adapter → IMEI Auth → Reliability Guard → PostgreSQL + TelemetryOutbox → OutboxWorker → Geofence/Trip/Alerts → WS /ws/positions → Live Map`

## 21 Acceptance Cases (Populate During Live Bench/Field Run)
| # | Acceptance Case | Status | Evidence Placeholder |
|---|---|---|---|
| 1 | Device TCP connection | `UNVERIFIED` | Socket log + timestamp |
| 2 | IMEI handshake | `UNVERIFIED` | Redacted IMEI packet hex |
| 3 | Tenant/device authentication | `UNVERIFIED` | `GpsDevice.id` match |
| 4 | Initial valid GPS position | `UNVERIFIED` | Lat/lon/sat/HDOP |
| 5 | Multiple AVL records in frame | `UNVERIFIED` | Record count |
| 6 | CRC-16/IBM verification | `UNVERIFIED` | `malformedFrames=0` |
| 7 | 4-byte record ACK (`0x0000000N`) | `UNVERIFIED` | Wire ACK capture |
| 8 | Position DB persistence | `UNVERIFIED` | `positions.id` |
| 9 | Latest `Vehicle` update | `UNVERIFIED` | `vehicles.lastPositionAt` |
| 10 | Transactional outbox processing | `UNVERIFIED` | `telemetry_outbox.id` = `PROCESSED` |
| 11 | WebSocket broadcast | `UNVERIFIED` | WS frame |
| 12 | Correct tenant live map pin | `UNVERIFIED` | Redacted screenshot |
| 13 | Historical route playback | `UNVERIFIED` | `/trips` / history API |
| 14 | Cellular interruption | `UNVERIFIED` | `OFFLINE` transition |
| 15 | Automatic reconnection | `UNVERIFIED` | `ONLINE` transition |
| 16 | Buffered historical upload | `UNVERIFIED` | Backlog rows persisted |
| 17 | Out-of-order handling | `UNVERIFIED` | Live pos NOT overwritten |
| 18 | Duplicate packet drop | `UNVERIFIED` | `duplicatesDropped` count |
| 19 | Backend restart recovery | `UNVERIFIED` | Outbox resumes cleanly |
| 20 | Geofence ENTER/EXIT | `UNVERIFIED` | `geofence_events.id` |
| 21 | Speed alert creation | `UNVERIFIED` | `alerts.id` |

## Required Unit Record (Fill Before Signing Off)
- Hardware SKU / Modem / HW Rev / Firmware / SIM Provider / APN *(no password!)* / Radio Tech / Band / PDP Type / IP Family / Hostname / Port / Protocol / Screenshot Refs.
