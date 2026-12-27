# Integrated Historical Playback Engine

Historical Playback is built directly into the **Unified Tracking Workspace** (`/tracking`) so operators never leave the live command centre to investigate routes.

## Usage

1. Click the floating blue **▶ Playback** pill centered at the top of the map (or click the **Calendar** icon on any vehicle row in the left tree).
2. Choose a range preset: **Today**, **Last 24 Hour**, **Yesterday**, **This Week**, **Last Week**, **This Month**, **Last Month**, or **Custom** (date + time inputs).
3. An expandable timeline bar slides open directly **underneath the map** with:
   - **Playback speeds:** `1x`, `2x`, `4x`, `8x`, `16x`
   - **Controls:** Stop/Reset, Replay, Previous/Next Event (stops, idles, overspeed), Previous/Next Point, Play/Pause, timeline scrubber
   - **Layer toggles:** `Route` (segmented across GPS gaps), `Stops`, `Idles`, `Overspeed`
   - **Live synchronization:** Animating marker rotates using validated GPS heading and displays synced timestamp, speed, ignition, coordinates, and `dataSource`.

## Data Integrity Rules

- Uses persisted `positions` rows (`GET /api/tracking/vehicles/:id/playback` & `GET /api/trips/playback`).
- Invalid coordinates (`(0,0)`, out-of-range, `valid=false`) are excluded and counted honestly (`Dropped`).
- Gaps exceeding `30 min` split the polyline into distinct segments (`Gaps`) — no fabricated straight lines or fake interpolated points.
- Implausible teleport jumps (`> 250 km/h` implied speed) are excluded from distance summation.
- The standalone `/playback` route remains available as a bookmark fallback.
