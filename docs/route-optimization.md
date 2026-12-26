# Route Optimization
- **Model:** `PlannedRoute` (`12` seeded across Sydney Metro, Western Sydney, Blue Mountains).
- **Endpoints:** `GET /api/routes`, `POST /api/routes/optimize` (nearest-neighbor haversine heuristic with `1.28×` urban road factor, returning ordered stops + ETAs + before/after distance + fuel saved %), `POST /api/routes/:id/dispatch`.
- **UI:** `/routes`.
- **Production Note:** Upgrade the distance matrix to Google Routes API, Mapbox Matrix, or AWS Location Service for live traffic and heavy-vehicle height/bridge restrictions.
