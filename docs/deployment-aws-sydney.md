# Deployment Guide — AWS Sydney (`ap-southeast-2`)

## 1. Estimated Monthly Cost Table (AUD)

| Tier | Infrastructure | Compute / DB / Cache | SIM / Data (1NCE / M2M) | Map Tiles | Est. Monthly Total |
|---|---|---|---|---|---|
| **50 Vehicles (Pilot)** | AWS Lightsail 4GB + Managed Postgres | ~A$55–65/mo | ~A$15–25/mo (1NCE pool) | A$0 (Esri/OSM low vol) | **≈ A$60–90/mo** |
| **200 Vehicles (Growth)** | EC2 `t4g.medium/large` + RDS `db.t4g.small/medium` + ElastiCache `t4g.small` | ~A$180–300/mo | ~A$60–100/mo | A$0–30/mo | **≈ A$180–300/mo (infra)** |
| **1,000 Vehicles (Scale)** | Multi-AZ RDS `db.t4g.medium/large` + EC2 `t4g.large` + Redis + S3 + CloudWatch | ~A$600–850/mo | ~A$250–400/mo | ~A$50–150/mo (commercial SLA) | **≈ A$600+/mo (infra)** |

## 2. Deployment Artifacts (`deploy/`)
- `deploy/docker-compose.prod.yml` — `FleetPulse Telemetry Engine` + `backend` + `frontend` + `nginx` (Postgres & Redis externalized to RDS / ElastiCache).
- `backend/Dockerfile` & `fleet-platform/frontend/Dockerfile` — Multi-stage `node:22-alpine`, non-root `fleetpulse` user, `HEALTHCHECK`, `prisma migrate deploy` on boot, frontend `output: "standalone"`.
- `deploy/nginx.conf` — TLS 1.2/1.3, HSTS/CSP/X-Frame-Options, gzip, `/api/auth/` rate limiting, `/ws/` Upgrade, basic-auth `/FleetPulse Telemetry Engine/` (8082 never public).
- `deploy/terraform/main.tf` — VPC, private RDS PostgreSQL 15, ElastiCache Redis 7, S3 buckets (SSE, versioning, public blocked), EC2 `t4g.large` + EIP, Security Groups, Secrets Manager, IAM, ACM.
- `deploy/ci-cd.yml` — GitHub Actions verify → ECR push → SSH deploy → health gate → automatic rollback.
- `deploy/backup-restore.sh` & `deploy/monitoring.md` — Daily S3 `pg_dump` backups + CloudWatch alarms.

## 3. India Read-Replica Latency Plan (`ap-south-1` Mumbai)
When onboarding Indian fleets (post-Australia and Nepal), enable an RDS PostgreSQL cross-region read replica in **Mumbai (`ap-south-1`)** for read-heavy dashboards/reports, keeping writes and regional compliance inside tenant-assigned regions.

> **Region Code Correction:** Earlier rollout notes referenced Mumbai as `ap-southeast-1`. In AWS, `ap-southeast-1` is **Singapore**; **Mumbai is `ap-south-1`**. All FleetPulse Terraform/backend region configs use `ap-south-1` for Mumbai.

## 4. Production Security Checklist
- [ ] Zero secrets committed to git (use AWS Secrets Manager / `.env` excluded)
- [ ] FleetPulse Telemetry Engine port `8082` **NOT** exposed publicly (internal Docker net + nginx basic-auth only)
- [ ] `NODE_ENV=production` & `ALLOW_HEADER_TENANT=false` (JWT-only tenant scoping)
- [ ] `JWT_SECRET` rotated quarterly (32+ random bytes)
- [ ] `bcrypt` cost ≥ 12 on registration & password change
- [ ] Nginx rate limiting active on `/api/auth/` and `/api/`
- [ ] Immutable `audit_logs` & `command_logs` retained 7 years for NHVR audits
- [ ] Australian Privacy Act 1988 & NSW Workplace Surveillance consent captured before driver tracking
