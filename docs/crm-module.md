# CRM Tickets Module (`CrmModule` & `/crm`)

Replicates executive support tracking benchmark: **0 Open / 94 Closed / 94 Total** across intake sources `WEB`, `EMAIL`, and `MOBILE`.

## Endpoints
- `GET /api/crm/stats` — Returns `{ open, inProgress, closed, total, bySource }`.
- `GET /api/crm/tickets?status&source` — Lists tenant tickets.
- `POST /api/crm/tickets` — Opens a new ticket.
- `PATCH /api/crm/tickets/:id` — Updates status (automatically records `closedAt` / `resolvedAt` when closing).
- `DELETE /api/crm/tickets/:id` — Soft-deletes ticket.
