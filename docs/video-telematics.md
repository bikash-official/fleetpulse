# Video Telematics Scaffold
- **Models:** `DashcamDevice` (`6` seeded), `VideoEvent` (`24` seeded: `8 HARSH_BRAKE`, `6 COLLISION`, `5 DROWSINESS`, `5 PHONE`).
- **Endpoints:** `GET /api/video/devices`, `GET /api/video/events`, `POST /api/video/upload` (saves to `backend/videos/`, spawns `ffmpeg` thumbnail if installed on PATH), `POST /api/video/webhook` (vendor-agnostic AI dashcam webhook → `HIGH` alert), `POST /api/video/events/:id/review`.
- **UI:** `/video`.
- **Honest Note:** `ffmpeg` is not installed on this Windows host, so uploads fall back gracefully (`ffmpegThumbnailGenerated: false`). Real AI drowsiness/phone detection requires a third-party dashcam hardware vendor stream.
