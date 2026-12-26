# AWS Sydney (`ap-southeast-2`) Pilot Deployment Package (Phase 12)

> **Status: `NOT DEPLOYED` — Zero AWS resources created, zero DNS records modified, zero `terraform apply` executed.**

## 1. Smallest Safe Pilot Architecture (`ap-southeast-2`)
- **VPC:** Dual-stack IPv4 (`10.20.0.0/16`) + AWS-assigned `/56` IPv6 (`assign_generated_ipv6_cidr_block = true`).
- **Public Subnet (`public_a`):** Dual-stack IPv4 + IPv6 (`::/0` route via IGW), running `t4g.medium` ARM64 (NestJS API `:3011` + Native Gateway `:6027` Teltonika / `:6023` Concox; **NO NAT Gateway required for pilot**, saving ~\$47/mo).
- **Private Subnets (`private_a`, `private_b`):** RDS PostgreSQL 15 (`db.t4g.small` Single-AZ pilot, encrypted `gp3`, 7-day PITR) + ElastiCache Valkey/Redis 7 (`cache.t4g.micro`).
- **Dual-Stack NLB (`dualstack-gps-nlb.tf`):** `enable_dualstack_nlb = false` by default; `hashicorp/aws ~> 6.0` with `enable_prefix_for_ipv6_source_nat = "on"` and IPv6 target groups for UDP.
- **Strict Port Isolation:** Traccar `:8082`, RDS `:5432`, and Redis `:6379` are **NEVER** publicly exposed. SSH `:22` restricted to `var.admin_ip_cidr` (SSM preferred).
- **PostGIS Init (Authorized Admin Role Only):**
  ```sql
  SELECT name, default_version, installed_version FROM pg_available_extensions WHERE name = 'postgis';
  CREATE EXTENSION IF NOT EXISTS postgis;
  ```
  Run once as RDS master/provisioning role — never grant superuser/extension privileges to the runtime `fleetpulse_app` role.
- **Native-Only Pilot Env (Verified Supported):**
  ```bash
  NODE_ENV=production
  STRICT_AUTH=true
  ALLOW_HEADER_TENANT=false
  DISABLE_POLLER=true
  GATEWAY_ENABLED=true
  GATEWAY_TELTONIKA_PORT=6027
  GATEWAY_CONCOX_PORT=6023
  GATEWAY_OSMAND_TOKEN=<managed-secret>
  JWT_SECRET=<64-char-random-hex>
  DATA_ENCRYPTION_KEY=<64-char-random-hex>
  ```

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
