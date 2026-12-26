# Customer Portal & Electronic Proof of Delivery (ePOD)
- **Standalone Next.js App:** `fleet-platform/customer-portal/` (`:3002`) with `/login`, `/shipments`, `/shipment/[id]`, `/profile`.
- **Models:** `Customer` (`8` seeded), `Shipment` (`40` seeded: `30 DELIVERED`, `7 IN_TRANSIT`, `3 FAILED`).
- **Endpoints:** `GET /api/shipments/customers`, `GET /api/shipments`, `GET /api/shipments/:id`, `POST /api/shipments/:id/pod` (captures signature/photo/note + sends `"Your shipment #XYZ has been delivered"` via Email & SMS).
