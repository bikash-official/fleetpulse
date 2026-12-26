# AI Predictive Maintenance (`heuristic-v1`)
- **Model:** `MaintenancePrediction` (`8` seeded: `3 HIGH`, `5 MEDIUM`).
- **Endpoints:** `GET /api/maintenance/predictions`, `POST /api/maintenance/predictions/recompute`, `POST /api/maintenance/predictions/:id/schedule` (creates `TechnicianTask`).
- **UI:** `/maintenance`.
- **Honest Transparency:** `heuristic-v1` derives risk from odometer, service interval, and fault codes. True ML survival modeling (`v2`) requires 12+ months of labeled repair & breakdown telemetry.
