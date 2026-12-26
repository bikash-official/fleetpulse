# AWS Terraform Validation Report (Phase 11)

- **Pinned Tooling:** `hashicorp/terraform:1.9.8` (Docker) + `hashicorp/aws v5.100.0` (signed by HashiCorp).
- **Commands Run (NO `terraform apply` executed):**
  - `terraform fmt -check -recursive` → **`TF_FMT=0`**
  - `terraform init -backend=false -input=false` → **`TF_INIT=0`**
  - `terraform validate -no-color` → **`Success! The configuration is valid. (TF_VALIDATE=0)`**

## Real Defects Caught & Fixed
1. **`deploy/terraform/main.tf` line 69+:** Contained invalid semicolon-separated single-line HCL `ingress { from_port = 22; to_port = 22; ... }` blocks that crashed Terraform parsing (`TF_FMT=2`, `TF_VALIDATE=1`). Rewrote to valid multi-line HCL, added `assign_generated_ipv6_cidr_block = true` on `aws_vpc.main`, IPv6 CIDR on `public_a`, `::/0` public route, and IPv6 SG rules (keeping port **`8082` strictly private** and `6023–6027` open for native gateway).
2. **`deploy/terraform/dualstack-gps-nlb.tf` line 26:** `enable_prefix_for_ipv6_source_nat = true` failed validation on `hashicorp/aws v5.100.0` (`Unsupported argument`). Documented requirement to upgrade to `hashicorp/aws >= 6.x` and pass string **`"on"`** (not boolean `true`) before provisioning dual-stack UDP NLB listeners. Kept **`enable_dualstack_nlb = false`**.

## NAT Gateway Decision (Cheapest Safe Pilot)
- NAT Gateway adds **~\$46.72/mo idle** (`\$0.059/hr` + EIP `\$0.005/hr`) plus `\$0.059/GB` data processing.
- For the 1–5 vehicle pilot, place the app host in the public subnet (with strict SG allowing only `22` admin CIDR, `80/443`, and GPS ingest ports; `8082` blocked), keep RDS/Redis in private subnets (`\$0` NAT cost), and revisit private app subnets + VPC endpoints / NAT Gateway when scaling to commercial Multi-AZ production.
