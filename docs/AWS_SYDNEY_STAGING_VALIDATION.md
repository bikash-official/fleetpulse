# AWS Sydney (`ap-southeast-2`) Staging Validation (Phase 10)

> **Terraform Status:** `terraform` CLI is **NOT installed** on this local Windows host → `terraform fmt -check`, `terraform validate`, and `terraform plan` are honestly marked **`UNVERIFIED`** locally. **`enable_dualstack_nlb = false` remains unchanged. Zero AWS resources were deployed.**

## 1. Architecture & Dual-Stack NLB Validation Rules
- **VPC:** Dual-stack IPv4 + IPv6 CIDR in `ap-southeast-2`.
- **Public GPS Endpoint (`gps.<domain>`):** Route 53 **`A` + `AAAA`** records pointing to `aws_lb.gps_nlb` (`dualstack`, **NOT** ALB, **NOT** Cloudflare quick-tunnel, **NOT** Vercel serverless).
- **UDP Rule (Verified AWS Docs):** `enable_prefix_for_ipv6_source_nat = true` + IPv6 target group (`ip_address_type = "ipv6"`) in [dualstack-gps-nlb.tf](../deploy/terraform/dualstack-gps-nlb.tf).
- **Private Isolation:** Traccar `:8082`, RDS `:5432`, and Redis `:6379` are **NEVER** publicly exposed.

## 2. Updated AWS Sydney (`ap-southeast-2`) Monthly Pricing Estimate
*(Approximate USD on-demand, 730 hrs/mo; verify in AWS Pricing Calculator before approval.)*

| Resource | Sizing | Est. Monthly (USD) |
|---|---|---|
| EC2 `t4g.medium` (pilot app + gateway) | 2 vCPU / 4 GiB ARM64 (`~$0.0424/hr`) | **~\$31** |
| RDS PostgreSQL 15 `db.t4g.small` (Single-AZ pilot) | 2 vCPU / 2 GiB + 50 GB gp3 + backups | **~\$35–\$45** |
| ElastiCache `cache.t4g.micro` (`Valkey` / `Redis OSS`) | 1 node (`Valkey` ~\$10 vs `Redis OSS` ~\$12–\$15) | **~\$10–\$15** |
| Dual-Stack NLB | 1 NLB + low pilot LCU | **~\$20–\$28** |
| Public IPv4 (1–2 EIPs @ `~$0.005/hr`) | Static IPv4 address charge | **~\$4–\$7** |
| Route 53 + S3 backups + CloudWatch logs | Minimal pilot volume | **~\$8–\$15** |
| **Cheapest Safe Pilot Total (NO NAT Gateway)** | *App in public subnet w/ strict SG; DB/Redis private* | **~\$108–\$141 / mo** |
| *Add NAT Gateway (if moving app to private subnet)* | *`~$0.059/hr` + `~$0.005/hr` IPv4 + `~$0.059/GB`* | **+\$47+ / mo** |
| *Upgrade to Multi-AZ RDS HA (commercial prod)* | *Roughly doubles RDS compute* | **+\$30–\$37 / mo** |

## 3. Pre-Deploy Terraform Verification Commands (Run When Terraform CLI Installed)
```bash
cd deploy/terraform
terraform fmt -check -recursive
terraform init -backend=false
terraform validate
```
