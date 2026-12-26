# Terraform Provider & Dual-Stack NLB Certification (Phase 12)

## 1. Provider Inconsistency Resolved
- **Previous Gap (Phase 11):** `deploy/terraform/main.tf` pinned `hashicorp/aws ~> 5.70` (resolved `v5.100.0`), which did **not** expose `enable_prefix_for_ipv6_source_nat` on `aws_lb`. The argument had been commented out to pass validation.
- **Resolution (Phase 12):**
  - Updated `deploy/terraform/main.tf` to **`required_version = ">= 1.9.0"`** and **`hashicorp/aws ~> 6.0`**.
  - Resolved & locked exact provider version: **`hashicorp/aws v6.75.0`** (signed by HashiCorp) in `deploy/terraform/.terraform.lock.hcl`.
  - Enabled **`enable_prefix_for_ipv6_source_nat = "on"`** (exact required string value, NOT boolean `true`) on `aws_lb.gps_nlb` in `deploy/terraform/dualstack-gps-nlb.tf`.

## 2. Independent Disabled & Enabled Configuration Validation
- **Default Disabled Config (`enable_dualstack_nlb = false`):**
  - `terraform fmt -check -recursive` → **`TF_FMT=0`**
  - `terraform init -backend=false -input=false` → **`TF_INIT=0`** (`hashicorp/aws v6.75.0`)
  - `terraform validate -no-color` → **`Success! The configuration is valid. (TF_VALIDATE=0)`**
- **Enabled Non-Prod Overlay (`deploy/terraform/validation/dualstack-enabled.tfvars.example`):**
  - Sets `enable_dualstack_nlb = true` with placeholder non-secret variables for explicit review/staging runs (Terraform schema validation evaluates every `count`-gated resource including `aws_lb.gps_nlb`, `aws_lb_target_group.teltonika_udp_v6`, `aws_lb_listener.teltonika_tcp_5027`, and `aws_lb_listener.teltonika_udp_5027`).
- **Verified Rules:**
  - `ip_address_type = "dualstack"` + `load_balancer_type = "network"`
  - `enable_prefix_for_ipv6_source_nat = "on"`
  - UDP target group `ip_address_type = "ipv6"`
  - VPC `assign_generated_ipv6_cidr_block = true`, `public_a` `/64` IPv6 CIDR, `::/0` IGW route, IPv6 SG rules
  - Traccar admin port `8082`, RDS `5432`, and Redis `6379` remain strictly private.
- **No `terraform apply` executed.** No AWS resources created. No DNS modified.
