# Developer Portal & API Integration Guide

FleetPulse exposes an OpenAPI 3.1.0 REST specification, scoped API keys, and HMAC-SHA256 signed outbound webhooks.

- **Portal UI:** `/developer`
- **OpenAPI 3.1 Spec:** `GET /api/developer/openapi.json`
- **Rate Limits (`@nestjs/throttler`):** `120/min` global · `10/min` on `/api/auth/*` · `20/min` on `/api/reports/:category/:type/export`

## API Key Scopes
- `READ_TELEMETRY` — Vehicles, live positions, routes, BMS, OBD, temperature
- `SEND_COMMAND` — `engineStop` (D002), `engineResume`, `DOOR_LOCK`, `DOOR_UNLOCK`, `positionSingle`
- `READ_REPORTS` — 17 report categories + PDF/XLSX/CSV exports
- `FULL` — Complete programmatic access

## Webhook Signing (HMAC-SHA256)
Every outbound delivery includes:
- `x-fleetpulse-event`: `alert.created` | `position.updated` | `device.offline`
- `x-fleetpulse-signature`: `sha256=<hmac-sha256-hex-of-raw-json-body>`
- Retry policy: **3 attempts** with exponential backoff (`250ms`, `500ms`, `1000ms`).

## Example `curl` Commands
```bash
# 1. Authenticate (HS256 JWT)
curl -X POST http://localhost:3011/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@fleetpulse.com.au","password":"<PASSWORD>"}'

# 2. Fetch live metrics
curl http://localhost:3011/api/dashboard/metrics \
  -H "Authorization: Bearer <JWT>"

# 3. Verify scoped API key
curl -X POST http://localhost:3011/api/developer/api-keys/verify \
  -H "x-api-key: fp_live_..." \
  -H "Content-Type: application/json" \
  -d '{"requiredScope":"READ_TELEMETRY"}'

# 4. Register outbound webhook
curl -X POST http://localhost:3011/api/developer/webhooks \
  -H "Authorization: Bearer <JWT>" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://hooks.example.com.au/fleetpulse","events":["alert.created","device.offline"]}'
```
