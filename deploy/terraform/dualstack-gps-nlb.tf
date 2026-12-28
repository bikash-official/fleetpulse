# Dual-Stack IPv4/IPv6 Network Load Balancer for FleetPulse GPS Telemetry (AWS Sydney ap-southeast-2)
# DO NOT RUN `terraform apply` WITHOUT EXPLICIT APPROVAL AND DOMAIN/VPC REVIEW.
#
# AWS Dual-Stack NLB UDP Rule (verified against hashicorp/aws ~> 6.0):
# - load_balancer_type                = "network"
# - ip_address_type                   = "dualstack"
# - enable_prefix_for_ipv6_source_nat = "on"  (REQUIRED string "on" for UDP listeners on dual-stack NLB)
# - Target group for UDP listeners MUST use ip_address_type = "ipv6" and non-UDP health checks.
#
# Port parity with prod env / install card (wire == backend GATEWAY_*_PORT):
# - Native gateway: Teltonika 5027 (TCP+UDP), GT06 5023 (TCP), JT/T 808 5015 (TCP), OsmAnd 5055 (TCP)
# - Optional bridge ports: gps103 5001, gl200 5004, suntech 5011, h02 5013 (TCP+UDP),
#   meitrack 5020, galileo 5034, ruptela 5046, eelink 5064, calamp 5082 (UDP), watch 5093, t800x 5094.

terraform {
  required_version = ">= 1.9.0"
}

variable "enable_dualstack_nlb" {
  type        = bool
  default     = false
  description = "Keep false until approved for AWS Sydney ap-southeast-2 deployment"
}

locals {
  # All target group names stay strictly <= 32 chars (AWS ELB limit).
  gps_tcp_listeners = {
    teltonika = { port = 5027, tg_name = "fp-teltonika-tcp-5027" }
    gt06      = { port = 5023, tg_name = "fp-gt06-tcp-5023" }
    jt808     = { port = 5015, tg_name = "fp-jt808-tcp-5015" }
    osmand    = { port = 5055, tg_name = "fp-osmand-tcp-5055" }
    gps103    = { port = 5001, tg_name = "fp-gps103-tcp-5001" }
    gl200     = { port = 5004, tg_name = "fp-gl200-tcp-5004" }
    suntech   = { port = 5011, tg_name = "fp-suntech-tcp-5011" }
    h02       = { port = 5013, tg_name = "fp-h02-tcp-5013" }
    meitrack  = { port = 5020, tg_name = "fp-meitrack-tcp-5020" }
    galileo   = { port = 5034, tg_name = "fp-galileo-tcp-5034" }
    ruptela   = { port = 5046, tg_name = "fp-ruptela-tcp-5046" }
    eelink    = { port = 5064, tg_name = "fp-eelink-tcp-5064" }
    watch     = { port = 5093, tg_name = "fp-watch-tcp-5093" }
    t800x     = { port = 5094, tg_name = "fp-t800x-tcp-5094" }
  }

  gps_udp_listeners = {
    teltonika = { port = 5027, tg_name = "fp-teltonika-udp-5027" }
    h02       = { port = 5013, tg_name = "fp-h02-udp-5013" }
    calamp    = { port = 5082, tg_name = "fp-calamp-udp-5082" }
  }
}

resource "aws_lb" "gps_nlb" {
  count                             = var.enable_dualstack_nlb ? 1 : 0
  name                              = "fleetpulse-gps-dualstack-nlb"
  internal                          = false
  load_balancer_type                = "network"
  ip_address_type                   = "dualstack"
  enable_prefix_for_ipv6_source_nat = "on"
  subnets                           = [aws_subnet.public_a.id]
  enable_cross_zone_load_balancing  = false

  tags = {
    Name        = "fleetpulse-gps-dualstack-nlb"
    Environment = "prod"
    ManagedBy   = "terraform"
  }
}

resource "aws_lb_target_group" "gps_tcp" {
  for_each        = var.enable_dualstack_nlb ? local.gps_tcp_listeners : {}
  name            = each.value.tg_name
  port            = each.value.port
  protocol        = "TCP"
  target_type     = "ip"
  ip_address_type = "ipv6"
  vpc_id          = aws_vpc.main.id

  health_check {
    protocol = "TCP"
    port     = tostring(each.value.port)
  }
}

resource "aws_lb_listener" "gps_tcp" {
  for_each          = var.enable_dualstack_nlb ? local.gps_tcp_listeners : {}
  load_balancer_arn = aws_lb.gps_nlb[0].arn
  port              = each.value.port
  protocol          = "TCP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.gps_tcp[each.key].arn
  }
}

resource "aws_lb_target_group" "gps_udp" {
  for_each        = var.enable_dualstack_nlb ? local.gps_udp_listeners : {}
  name            = each.value.tg_name
  port            = each.value.port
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

resource "aws_lb_listener" "gps_udp" {
  for_each          = var.enable_dualstack_nlb ? local.gps_udp_listeners : {}
  load_balancer_arn = aws_lb.gps_nlb[0].arn
  port              = each.value.port
  protocol          = "UDP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.gps_udp[each.key].arn
  }
}
