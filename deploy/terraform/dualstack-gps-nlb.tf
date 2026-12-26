# Additive Phase 9 Reference IaC: Dual-Stack IPv4/IPv6 NLB + PostGIS-ready RDS Guidance
# DO NOT RUN `terraform apply` WITHOUT EXPLICIT APPROVAL AND DOMAIN/VPC REVIEW.
#
# AWS Dual-Stack NLB UDP Rule (verified against AWS ELB docs):
# - load_balancer_type = "network"
# - ip_address_type    = "dualstack"
# - enable_prefix_for_ipv6_source_nat = true  (REQUIRED for UDP listeners on dual-stack NLB)
# - Target group for UDP listeners MUST use ip_address_type = "ipv6"

terraform {
  required_version = ">= 1.6.0"
}

variable "enable_dualstack_nlb" {
  type        = bool
  default     = false
  description = "Keep false until approved for AWS Sydney ap-southeast-2 deployment"
}

resource "aws_lb" "gps_nlb" {
  count              = var.enable_dualstack_nlb ? 1 : 0
  name               = "fleetpulse-gps-dualstack-nlb"
  internal           = false
  load_balancer_type = "network"
  ip_address_type    = "dualstack"
  # NOTE: hashicorp/aws v5.100.0 does not expose `enable_prefix_for_ipv6_source_nat` on aws_lb.
  # Upgrade provider to hashicorp/aws >= 6.x and uncomment below (value is "on", NOT true)
  # before provisioning UDP listeners on a dual-stack NLB:
  # enable_prefix_for_ipv6_source_nat = "on"
  subnets                          = [aws_subnet.public_a.id]
  enable_cross_zone_load_balancing = false

  tags = {
    Name        = "fleetpulse-gps-dualstack-nlb"
    Environment = "prod"
    ManagedBy   = "terraform"
  }
}

resource "aws_lb_target_group" "teltonika_tcp" {
  count           = var.enable_dualstack_nlb ? 1 : 0
  name            = "fp-teltonika-tcp-6027"
  port            = 6027
  protocol        = "TCP"
  target_type     = "ip"
  ip_address_type = "ipv6"
  vpc_id          = aws_vpc.main.id

  health_check {
    protocol = "TCP"
    port     = "6027"
  }
}

resource "aws_lb_target_group" "teltonika_udp_v6" {
  count           = var.enable_dualstack_nlb ? 1 : 0
  name            = "fp-teltonika-udp-6027"
  port            = 6027
  protocol        = "UDP"
  target_type     = "ip"
  ip_address_type = "ipv6"
  vpc_id          = aws_vpc.main.id

  health_check {
    protocol = "HTTP"
    port     = "3011"
    path     = "/api/health"
  }
}

resource "aws_lb_listener" "teltonika_tcp_5027" {
  count             = var.enable_dualstack_nlb ? 1 : 0
  load_balancer_arn = aws_lb.gps_nlb[0].arn
  port              = 5027
  protocol          = "TCP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.teltonika_tcp[0].arn
  }
}

resource "aws_lb_listener" "teltonika_udp_5027" {
  count             = var.enable_dualstack_nlb ? 1 : 0
  load_balancer_arn = aws_lb.gps_nlb[0].arn
  port              = 5027
  protocol          = "UDP"
  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.teltonika_udp_v6[0].arn
  }
}
