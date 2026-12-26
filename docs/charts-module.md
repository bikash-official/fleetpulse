# Charts Module (`ChartsModule` & `/charts`)

All 16 endpoints under `/api/charts/*` are strictly tenant-scoped and rendered via Recharts with gradient fills, glassmorphism tooltips, and per-card CSV export:

- `GET /api/charts/fleet-status`
- `GET /api/charts/availability`
- `GET /api/charts/data-frequency`
- `GET /api/charts/brand-model`
- `GET /api/charts/object-group`
- `GET /api/charts/application-usage`
- `GET /api/charts/tickets-status` (0 Open / 94 Closed / 94 Total)
- `GET /api/charts/inactive-buckets` (non-cumulative 9 / 9 / 9 for NSW-001..957)
- `GET /api/charts/faulty-error-codes` (buckets at `x = 1, 4, 7, 10`)
- `GET /api/charts/devices-vs-project`
- `GET /api/charts/email-log`
- `GET /api/charts/web-vs-mobile`
- `GET /api/charts/speed-time/:vehicleId`
- `GET /api/charts/battery-dist`
- `GET /api/charts/voltage-dist`
- `GET /api/charts/work-hours`
