# FleetPulse System Architecture

FleetPulse is built from first principles as a multi-tenant, region-aware telematics platform with strict JWT-claim tenant isolation, sub-200ms dashboard APIs, and offline-first web and mobile clients.

```mermaid
flowchart LR
  Devices["GPS Trackers & EVs\n(200+ Protocols: TCP/UDP/HTTP)"] --> Engine["FleetPulse Telemetry Engine\n(Ports 5000-5150, 5055)"]
  Engine --> Poller["Position Poller\n(5s Interval)"]
  Poller --> PG["PostgreSQL 15\n(Composite Tenant Indexes)"]
  Poller --> Redis["Redis 7\n(Pub/Sub & BullMQ)"]
  Redis --> WS["WebSocket Gateway\n(/ws/positions)"]
  API["NestJS 12 ESM API\n(:3011 · HS256 JWT · Throttler)"] --> PG
  API --> Redis
  WS --> Web["Next.js 16 PWA\n(:3000 · MapLibre · Recharts)"]
  API --> Web
  API --> Mobile["Expo SDK 52 Apps\n(Driver & Manager)"]
  API --> Portal["Customer Portal\n(:3002 · ePOD)"]
```

## Core Design Principles
- **Multi-Tenancy:** Every query is scoped by JWT-derived `tenantId`; header spoofing is rejected when a Bearer token is present, and header fallback is disabled in production (`ALLOW_HEADER_TENANT=false`).
- **Observability & Error Hygiene:** Every HTTP call receives an `x-request-id` correlation header (`RequestIdMiddleware`) and normalized JSON errors (`HttpExceptionFilter`) with zero stack-trace leakage.
- **Polling Cadence Rationale:** The telemetry poller runs on a **5-second interval** to balance real-time marker accuracy with predictable database write pressure — validated against 1,000-device bursts (`2,979 writes/s` PostgreSQL throughput).
- **Offline Resilience:** The PWA Service Worker caches static assets, map tiles (30 days / 500 entries), and API fallbacks, queuing offline mutations in IndexedDB for Background Sync (`sync-fleetpulse`).
- **Open-Source Infrastructure:** The isolated GPS protocol ingestion container runs unmodified upstream `traccar/traccar:6.18.1` (Apache 2.0) over the private Docker network, alongside PostgreSQL 15 and Redis 7. See [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).
