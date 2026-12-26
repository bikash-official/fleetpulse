# FleetPulse — AWS Sydney (`ap-southeast-2`) Deployment Plan

> **DO NOT DEPLOY WITHOUT EXPLICIT APPROVAL.** This plan specifies permanent dual-stack IPv4/IPv6 infrastructure supporting raw GPS TCP/UDP protocols and Telstra's July 2026 IPv6 Single-Stack transition.

## 1. Architecture Diagram
```mermaid
flowchart TB
  subgraph Clients["Users & Field Trackers"]
    WEB["Fleet Managers (Browser / PWA)"]
    TEL["Teltonika FTM927 / FMC130-ME3 / MCIB0 (AU 4G SIM)"]
    CON["Concox / JM-LL01 (AU Cat-M1 SIM)"]
  end

  subgraph DNS["Route 53 (ap-southeast-2)"]
    RAPP["app.fleetpulse.example -> Vercel / HTTPS"]
    RAPI["api.fleetpulse.example -> ALB/Nginx TLS 1.3"]
    RGPS["gps.fleetpulse.example -> A + AAAA (Dual-Stack NLB)"]
  end

  subgraph VPC["AWS Sydney VPC (IPv4 + IPv6)"]
    NLB["Dual-Stack NLB (IPv6 Source NAT Prefix ON for UDP)"]
    EC2["EC2 t4g.large / ECS (NestJS :3011 + Native Gateway :6027/:6023 + Traccar :5027/:5023/:5055)"]
    RDS[("RDS PostgreSQL 15 + PostGIS (Private Subnet, PITR 7d+)")]
    REDIS[("ElastiCache Redis 7 (Private Subnet)")]
    S3[("S3 Encrypted Backups & Docs")]
  end

  WEB --> RAPP & RAPI
  RAPI --> EC2
  TEL & CON --> RGPS --> NLB --> EC2
  EC2 --> RDS & REDIS & S3
```

## 2. AWS Dual-Stack NLB Rules (Verified)
- `load_balancer_type = "network"`, `ip_address_type = "dualstack"`
- **`enable_prefix_for_ipv6_source_nat = true`** (REQUIRED for UDP listeners on a dual-stack NLB to avoid single-ENI ephemeral port exhaustion)
- UDP target groups **MUST** use **`ip_address_type = "ipv6"`** (see reference IaC: [dualstack-gps-nlb.tf](../deploy/terraform/dualstack-gps-nlb.tf), gated behind `enable_dualstack_nlb = false`).
- **Never** use Vercel serverless, Cloudflare HTTP-only quick-tunnels, or an AWS ALB for raw TCP/UDP GPS tracker ports.

## 3. Port & Security Group Matrix
| Host / Port | Protocol | Source | Purpose |
|---|---|---|---|
| `api.*:443` | TCP/TLS 1.3 | `0.0.0.0/0, ::/0` | NestJS API & WSS `/ws/positions` |
| `gps.*:5027` | TCP/UDP | Private APN / VPN / Allowlist | Teltonika (`Traccar` or `Native :6027`) |
| `gps.*:5023` | TCP | Private APN / VPN / Allowlist | Concox / JM-LL01 (`Traccar` or `Native :6023`) |
| `gps.*:5055` | TCP/HTTPS | Allowlist / `GATEWAY_OSMAND_TOKEN` | OsmAnd HTTP / Mobile ingest |
| `8082` | TCP | **VPC internal ONLY** | Traccar Admin / REST API (NEVER public!) |
| `5432` / `6379` | TCP | App SG ONLY | RDS PostgreSQL / ElastiCache Redis |
| `22` | TCP | Admin CIDR / SSM preferred | SSH administration |

## 4. Estimated Pilot Monthly Cost (AWS `ap-southeast-2`, USD approx. — Verify Current AWS Calculator)
| Resource | Pilot Sizing | Approx. Monthly |
|---|---|---|
| EC2 `t4g.large` (or `t4g.medium` initial) | 1× ARM64 (`2 vCPU / 4–8 GB`) + 50 GB gp3 | ~$35–$65 |
| Dual-Stack NLB | 1× NLB + minimal LCU | ~$20–$30 |
| RDS PostgreSQL 15 (`db.t4g.small`/`medium` Single-AZ pilot) | 50–100 GB gp3 encrypted | ~$35–$75 |
| ElastiCache Redis 7 (`cache.t4g.micro`/`small`) | 1× node | ~$15–$28 |
| S3 + Route 53 + CloudWatch | Backups, logs, DNS | ~$10–$20 |
| **Total Pilot Estimate** | *(before Multi-AZ HA)* | **~$115–$218 / mo** |

## 5. Backup, Monitoring & Rollback
- **Bootstrap:** Run `node backend/scripts/bootstrap-fresh-db.mjs` **once** on empty RDS, then normal `prisma migrate deploy` forever. Enable PostGIS via `CREATE EXTENSION IF NOT EXISTS postgis;`.
- **Backups:** RDS automated backups (7–35d PITR) + encrypted S3 `pg_dump` snapshots. Quarterly restore drill onto disposable DB.
- **Monitoring:** CloudWatch alarms on `/api/health`, `HTTP 5xx`, RDS storage/CPU, Redis memory, `telemetry_outbox` `FAILED` count, and `PositionPoller` error rate.
- **Rollback:** Immutable app images via Git SHA tag; disable native TCP via `GATEWAY_ENABLED=false`; zero destructive migrations.
