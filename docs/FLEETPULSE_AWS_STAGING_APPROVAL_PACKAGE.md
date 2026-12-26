# FleetPulse — AWS Sydney (`ap-southeast-2`) Staging Approval Package (Phase 13)

> **Status: `AWAITING OWNER APPROVAL — NOT DEPLOYED`.**  
> `terraform apply`: **NOT executed.** DNS: **NOT changed.** AWS credentials present locally: **`False`** (`AWS_ENV_PRESENT=False`), so live state `terraform plan` is **`UNVERIFIED`** until staging AWS creds + S3/DynamoDB backend are approved.

## 1. Architecture Diagram
```mermaid
flowchart TB
  DEV["FTM927-Q5AB0 / FMC130-ME3 (AU IoT SIM)"] -->|TCP/UDP 5027 or 6027, IPv4/IPv6| DNS["Route 53: gps.<domain> (A + AAAA)"]
  USER["Fleet Managers (Browser / PWA)"] -->|HTTPS 443 / WSS| API_DNS["Route 53: api.<domain>"]
  DNS --> NLB["Dual-Stack NLB (aws ~> 6.0, v6.75.0, IPv6 Source NAT 'on')"]
  NLB --> APP["EC2 t4g.medium (public_a, Strict SG; API :3011 + Native Gateway :6027/:6023)"]
  API_DNS --> APP
  APP --> RDS[("RDS PostgreSQL 15 + PostGIS (private_a/b, Encrypted gp3, 7d PITR)")]
  APP --> REDIS[("ElastiCache Valkey/Redis 7 (private_a/b)")]
  APP --> S3[("S3 Encrypted Backups & Docs")]
```

## 2. Verified Terraform Artifacts (Zero Cloud Resources Created)
- **Pinned Versions:** `required_version = ">= 1.9.0"`, **`hashicorp/aws v6.75.0`** locked in [deploy/terraform/.terraform.lock.hcl](../deploy/terraform/.terraform.lock.hcl).
- **Default Safe Gate:** `enable_dualstack_nlb = false` in [dualstack-gps-nlb.tf](../deploy/terraform/dualstack-gps-nlb.tf).
- **Non-Prod Review Overlay:** [dualstack-enabled.tfvars.example](../deploy/terraform/validation/dualstack-enabled.tfvars.example) (`enable_dualstack_nlb = true`, **`enable_prefix_for_ipv6_source_nat = "on"`**, UDP target group `ip_address_type = "ipv6"`).
- **Executed Offline Validation (`hashicorp/terraform:1.9.8`):** `TF_FMT=0`, `TF_INIT=0`, **`Success! The configuration is valid. (TF_VALIDATE=0)`**.

## 3. Port & Security Group Summary
| Port / Protocol | Exposure | Purpose |
|---|---|---|
| `443/tcp` | `0.0.0.0/0, ::/0` | HTTPS API & WSS `/ws/positions` |
| `5027/tcp,udp` & `6023-6027/tcp` | Allowlist / Private APN preferred | Tracker ingest (native `:6027` Teltonika, `:6023` Concox) |
| `5055/tcp` | Token-protected (`GATEWAY_OSMAND_TOKEN`) | OsmAnd HTTP ingest |
| **`8082/tcp`** | **PRIVATE ONLY (never public)** | Traccar admin / REST |
| **`5432/tcp` & `6379/tcp`** | **App SG ONLY** | RDS PostgreSQL / ElastiCache Redis |
| `22/tcp` | `var.admin_ip_cidr` (SSM preferred) | SSH administration |

## 4. Monthly Cost Estimate & Sensitivity (`ap-southeast-2`, Approx. USD)
| Scenario | Est. Monthly | Assumptions / Risks |
|---|---|---|
| **Smallest Safe Pilot (No NAT GW, Single-AZ RDS)** | **~\$108–\$141 / mo** | `t4g.medium` (~\$31), `db.t4g.small` 50 GB gp3 (~\$35–45), `cache.t4g.micro` (~\$10–15), dual-stack NLB (~\$20–28), 1–2 IPv4 EIPs (~\$4–7), Route 53/S3/CW (~\$8–15) |
| **Add NAT Gateway (Private App Subnet)** | **+\$47+ / mo** | `~$0.059/hr` + EIP + `~$0.059/GB` data processing |
| **Commercial Multi-AZ RDS HA** | **+\$30–\$37 / mo** | Doubles RDS compute for automatic failover |
| **Higher Data / Log Retention / LCU Spike** | **+\$15–\$60+ / mo** | Heavy fleet video/telemetry/CloudWatch ingestion |

## 5. Backup, Bootstrap & Rollback Plan
- **First-Time DB Init:** Run `node backend/scripts/bootstrap-fresh-db.mjs` **once** on empty RDS (104 tables, 13 resolved migrations, zero drift), then enable `CREATE EXTENSION IF NOT EXISTS postgis;` via RDS admin role only.
- **Backups:** RDS 7–35d automated snapshots + PITR + encrypted S3 `pg_dump` (drill verified in Phase 10: `2,038,386 B` restored cleanly).
- **Rollback:** `terraform destroy` ONLY for unpopulated staging (never prod!); app rollback by image SHA tag; native listeners disabled instantly via `GATEWAY_ENABLED=false`.
