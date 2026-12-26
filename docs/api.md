# FleetPulse API Reference (OpenAPI 3.1.0)

- **Live Specification:** `GET /api/developer/openapi.json`
- **Interactive Explorer:** `/developer`
- **Authentication:** `Authorization: Bearer <HS256 JWT>` or scoped `x-api-key` (`READ_TELEMETRY`, `SEND_COMMAND`, `READ_REPORTS`, `FULL`).
- **Rate Limits:** Global `120/min` · `/api/auth/*` `10/min` · `/api/reports/:category/:type/export` `20/min`.
- **Correlation Header:** Every response returns `x-request-id`.

```bash
curl -s http://localhost:3011/api/insights/health-score -H "Authorization: Bearer <JWT>"
```
