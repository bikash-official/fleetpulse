# EV Battery Management System (`BmsModule` & `/bms`)

Monitors 3 electric fleet vehicles inside the 957-object inventory (zero fuel records, 30 BMS telemetry readings each = 90 rows):
- **NSW-003:** BYD Atto 3 (96 cells, 16 temp probes, 403V nominal)
- **NSW-009:** Tesla Model Y (108 cells, 16 temp probes, 356V nominal)
- **NSW-015:** Ford E-Transit (96 cells, 16 temp probes, 400V nominal)

## Endpoints
- `GET /api/bms/vehicles` — Lists EV fleet assets with latest BMS snapshot.
- `GET /api/bms/latest?vehicleId=...` — Latest reading per EV or single vehicle.
- `GET /api/bms/history/:vehicleId` — Time-series readings (SOC 60–95%, SOH 92–99%, pack temps 22–38°C).
- `POST /api/bms` — Ingests a new BMS reading.
