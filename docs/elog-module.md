# NHVR E-Log Module (`ELogModule` & `/elog`)

Implements Australian National Heavy Vehicle Regulator (NHVR) standard-hours fatigue compliance:
- **Max Drive:** 12 hours / 24h
- **Max Work:** 14 hours / 24h
- **Min Continuous Rest:** 8 hours / 24h

## Endpoints
- `GET /api/elog/entries` & `POST /api/elog/entries` — Creates work diary shifts and auto-generates `ELogViolation` rows whenever limits are exceeded.
- `GET /api/elog/violations` — Lists all fatigue violations.
- `GET/POST/PATCH /api/elog/unlock-requests` — Supervisor approval workflow for driver logbook amendments.
- `GET /api/elog/cycles?driverId=...` — Aggregates 24h, 7d, and 28d drive/work/rest cycle totals.
