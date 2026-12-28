# AWS Sydney (`ap-southeast-2`) Pilot Deployment Package (Phase 12)

> **Status: `NOT DEPLOYED` — Zero AWS resources created, zero DNS records modified, zero `terraform apply` executed.**

## 1. Smallest Safe Pilot Architecture (`ap-southeast-2`)
- **VPC:** Dual-stack IPv4 (`10.20.0.0/16`) + AWS-assigned `/56` IPv6 (`assign_generated_ipv6_cidr_block = true`).
- **Public Subnet (`public_a`):** Dual-stack IPv4 + IPv6 (`::/0` route via IGW), running ARM64 EC2 (`t4g.large` in `main.tf` / `t4g.medium` minimum for pilot; NestJS API `:3011` + Native Gateway `:5027` Teltonika / `:5023` GT06 / `:5015` JT/T 808; **NO NAT Gateway required for pilot**, saving ~\$47/mo).
- **Private Subnets (`private_a`, `private_b`):** **AWS RDS PostgreSQL 15** (single source of truth; encrypted `gp3`, 7-day PITR, `publicly_accessible = false`) + ElastiCache Redis 7.
- **Dual-Stack NLB (`dualstack-gps-nlb.tf`):** `enable_dualstack_nlb = false` by default; `hashicorp/aws ~> 6.0` (`6.75.0` locked) with `enable_prefix_for_ipv6_source_nat = "on"` and IPv6 target groups across **14 TCP + 3 UDP listeners** (`5027` TCP+UDP, `5023`, `5015`, `5055`, plus all 12 bridge protocol ports: `5001, 5004, 5011, 5013 TCP+UDP, 5015, 5020, 5034, 5046, 5064, 5082 UDP, 5093, 5094`).
- **AMI & Buckets (`main.tf`):** Latest AL2023 ARM64 AMI resolved via SSM (`/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64`), S3 buckets suffixed with AWS `account_id`, SG ingress explicitly covers `5000-5150` TCP+UDP, `5015`, `5023`, `5055`, `6015`, and `6023-6027`.
- **Strict Port Isolation:** Traccar `:8082`, RDS `:5432`, and Redis `:6379` are **NEVER** publicly exposed. SSH `:22` restricted to `var.admin_ip_cidr` (SSM preferred).
- **PostGIS Init (Authorized Admin Role Only):**
  ```sql
  SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'postgis';
  CREATE EXTENSION IF NOT EXISTS postgis;
  ```
  Run once as RDS master/provisioning role — never grant superuser/extension privileges to the runtime `fleetpulse_app` role.
- **Native-Only Pilot Env (RDS Source-of-Truth, Verified Supported):**
  ```bash
  NODE_ENV=production
  PORT=3011
  STRICT_AUTH=true
  ALLOW_HEADER_TENANT=false
  ALLOW_DEMO_SEED=false
  DISABLE_POLLER=true
  DISABLE_TELEMETRY_ENGINE=true
  GATEWAY_ENABLED=true
  GATEWAY_TELTONIKA_PORT=5027
  GATEWAY_GT06_PORT=5023
  GATEWAY_JT808_PORT=5015
  GATEWAY_OSMAND_TOKEN=<managed-secret>
  PUBLIC_TELEMETRY_HOST=gps.fleetpulse.com.au
  FRONTEND_ORIGIN=https://fleetpulse-khaki-omega.vercel.app
  DATABASE_URL=postgresql://fleetpulse:<RDS_PASSWORD>@<RDS_ENDPOINT>:5432/fleetdb?sslmode=require
  REDIS_URL=redis://<REDIS_ENDPOINT>:6379
  JWT_SECRET=<64-char-random-hex>
  DATA_ENCRYPTION_KEY=<64-char-random-hex>
  ```
  *(Note: `docker-compose.prod.yml` maps `-p 5027:5027 -p 5023:5023 -p 5015:5015` directly on `backend`, puts optional `traccar` behind `profiles: ["bridge"]` excluding `5015/5023/5027`, and `admin.module.ts` treats `NOT_CONFIGURED` as non-degrading so `/admin` reports `HEALTHY` in native-only mode.)*

## 2. Updated Monthly Pilot Cost Breakdown (AWS `ap-southeast-2`, Approx. USD)
| Component | Sizing | Est. Monthly |
|---|---|---|
| EC2 `t4g.medium` | 2 vCPU / 4 GiB ARM64 | ~\$31 |
| RDS PostgreSQL 15 `db.t4g.small` (Single-AZ) | 50 GB gp3 + 7d backup | ~\$35–\$45 |
| ElastiCache `cache.t4g.micro` (`Valkey` / `Redis`) | 1 node | ~\$10–\$15 |
| Dual-Stack NLB | 1 NLB + pilot LCU | ~\$20–\$28 |
| Public IPv4 (1–2 EIPs) | `~$0.005/hr` each | ~\$4–\$7 |
| Route 53 (`A` + `AAAA`), S3 backups, CloudWatch | Pilot volume | ~\$8–\$15 |
| **Total Smallest Safe Pilot (No NAT GW)** | *Public app SG + private DB/Redis* | **~\$108–\$141 / mo** |
| *Optional NAT Gateway (private app subnet)* | *`~$0.059/hr` + EIP + data* | *+\$47+ / mo* |
| *Optional RDS Multi-AZ HA (commercial prod)* | *Standby replica* | *+\$30–\$37 / mo* |

## 3. Approval Gates Before Execution
1. Confirm AWS account, domain name (`gps.<domain>`, `api.<domain>`, `app.<domain>`), and `admin_ip_cidr`.
2. Approve Terraform remote state backend (S3 + DynamoDB lock) and `terraform apply`.
3. Provision secrets into AWS Secrets Manager (never `.env` in git).
4. Execute `node backend/scripts/bootstrap-fresh-db.mjs` **once** on empty RDS.
