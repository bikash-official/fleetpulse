# FleetPulse Production Deployment Guide (Australia — Sydney)

## Architecture
- **Frontend PWA:** Vercel (`syd1`, root `fleet-platform/frontend`). Set `NEXT_PUBLIC_API_URL` to your permanent HTTPS backend domain (`https://api.fleetpulse.com.au`).
- **Backend API:** AWS ECS / EC2 / Railway in `ap-southeast-2` (Sydney) behind TLS reverse proxy (Nginx / ALB).
- **Database:** PostgreSQL 15 (`DATABASE_URL`), automated daily `pg_dump` backups + PITR. Plan monthly partitioning on `positions` at `> 5,000` vehicles.
- **Cache / PubSub / Queues:** Redis 7 (`REDIS_URL`) for BullMQ alerts, exports, WebSocket scaling, and `DeviceStatusService` caching.
- **GPS Ingestion:** Traccar `6.18.1` container (`:5000–5150` TCP/UDP, `:5055` HTTP) + optional native `GatewayModule` (`GATEWAY_ENABLED=true`, `:6027` Teltonika / `:6023` Concox).

## Required Production Environment Variables
```bash
NODE_ENV=production
PORT=3011
JWT_SECRET=<64-char random hex>
ALLOW_HEADER_TENANT=false
DATABASE_URL=postgresql://...
REDIS_URL=redis://...
FRONTEND_ORIGIN=https://fleetpulse-khaki-omega.vercel.app
TELEMETRY_ENGINE_URL=http://traccar:8082
TELEMETRY_INGEST_URL=http://traccar:5055
TELEMETRY_ENGINE_USER=<non-default admin>
TELEMETRY_ENGINE_PASSWORD=<strong random password>
ENABLE_SIMULATOR=false
GATEWAY_ENABLED=false
GATEWAY_OSMAND_TOKEN=<random secret if exposing HTTP ingest>
```

## Security Checklist Before First Paid Customer
1. Rotate any token or password ever shared in chat/logs.
2. Put TCP tracker ports behind private carrier APN / WireGuard VPN + security-group allowlist.
3. Add global fail-closed JWT `AuthGuard` with explicit `@Public()` allowlist.
4. Configure `.github/workflows/ci.yml` to run build/lint/test on every PR.
5. Configure live Stripe keys (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`), SES/Twilio SMS keys, and Sentry/CloudWatch uptime alerts.


## Phase 8 Additions (Australian IPv6 Single-Stack & Secrets)
- Set `DATA_ENCRYPTION_KEY` (>= 16 random chars) in production to encrypt `apnPassword` at rest (AES-256-GCM).
- Set `ALLOW_DEMO_SEED=false` in production (seed scripts exit `1` otherwise).
- **Telstra July 2026 Mandate:** Provision dual-stack IPv4 + **native IPv6 (`AAAA`)** listeners if using `telstra.m2m`, because `FMC130` lacks native 464XLAT.
- See [AUSTRALIA_PRODUCTION_READINESS_2026.md](./AUSTRALIA_PRODUCTION_READINESS_2026.md) for hosting evaluation, launch matrix, and Test A/B plans.
