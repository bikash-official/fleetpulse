# Reports Module (`ReportsModule` & `/reports`)

## Endpoints
- `GET /api/reports/categories` — Returns the 17 categories and counts (118 total templates).
- `GET /api/reports/filters/options` — Tenant-scoped Company, Branch, Vehicle, and Driver options.
- `GET /api/reports/:category/:type?from&to&company&branch&vehicleIds&driverId` — Executes live reports or returns `implemented: false` with honest message: `"Hardware required — connect a CAN/RFID/fuel sensor device"`.
- `GET /api/reports/:category/:type/export?format=pdf|xlsx|csv` — Server-side export via **pdfmake**, **exceljs**, or UTF-8 CSV.
- `GET /api/reports/saved-filters`, `POST /api/reports/save-filter`, `DELETE /api/reports/saved-filters/:id` — Persisted filter presets in PostgreSQL.
- `GET /api/reports/schedules`, `POST /api/reports/schedule` — Recurring cron export schedules.

## Implemented Live Report Categories
Activity & Inactivity (19 live, incl. real `live-metrics` combining speed/ignition/voltage/battery/temp/EV SOC), Geofence (5 live: incl. `geofence-to-geofence`, `pu-return`), Sensor (5 live: incl. `ac-status`, `ac-misuse`), Alerts (2 live), Reminders (1 live), Expense (2 live), Fuel (8 live: incl. `can-fuel-used`, `fuel-shift-economy` across Morning 06–14 / Evening 14–22 / Night 22–06 + `PATCH /api/fuel/:id` correction audited to `AuditLog`), RPM (1 live), Temperature (2 live), Driver Behavior (4 live: incl. `perfection-score` = `100 - (harshBrake×2 + overspeed×3 + idlingMin/10)`), OBD (3 live), Trip Classification (1 live), Billing (2 live — including 10% AU GST invoice ledger), System Logs (4 live), Documents (2 live), E-Log (4 live).
