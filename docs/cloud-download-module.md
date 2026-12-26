# Cloud Download Module (`CloudDownloadModule` & `/cloud-download`)

Handles asynchronous export requests for `VIDEO`, `TELEMETRY`, and `REPORT` archives.

## Lifecycle
1. `POST /api/cloud-downloads` creates a `DownloadRequest` (`PENDING`) and enqueues a BullMQ job on `fleetpulse-downloads`.
2. Worker transitions status `PROCESSING` → writes local S3-style archive under `backend/downloads/<CODE>.json` → marks `COMPLETED` with `fileUrl` and `fileSizeBytes`.
3. `GET /api/cloud-downloads/:id/file` streams the generated file back to the operator.
