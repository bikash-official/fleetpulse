# FleetPulse AWS Sydney (ap-southeast-2) Production Infrastructure (Terraform)

terraform {
  required_version = ">= 1.9.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

provider "aws" {
  region = var.aws_region
}

data "aws_caller_identity" "current" {}

data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

variable "aws_region" { default = "ap-southeast-2" }
variable "app_domain" { default = "app.fleetpulse.com.au" }
variable "admin_ip_cidr" { description = "Your office/home IP CIDR for SSH (e.g. 203.0.113.10/32)" }
variable "db_password" { sensitive = true }

# 1. VPC & Subnets (dual-stack IPv4 + AWS-assigned /56 IPv6 for Telstra July 2026 IPv6 SS)
resource "aws_vpc" "main" {
  cidr_block                       = "10.20.0.0/16"
  assign_generated_ipv6_cidr_block = true
  enable_dns_hostnames             = true
  tags = {
    Name = "fleetpulse-sydney-vpc"
  }
}

resource "aws_subnet" "public_a" {
  vpc_id                          = aws_vpc.main.id
  cidr_block                      = "10.20.1.0/24"
  ipv6_cidr_block                 = cidrsubnet(aws_vpc.main.ipv6_cidr_block, 8, 1)
  assign_ipv6_address_on_creation = true
  availability_zone               = "ap-southeast-2a"
  map_public_ip_on_launch         = true
}

resource "aws_subnet" "private_a" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.20.10.0/24"
  availability_zone = "ap-southeast-2a"
}

resource "aws_subnet" "private_b" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.20.11.0/24"
  availability_zone = "ap-southeast-2b"
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main.id
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.igw.id
  }
  route {
    ipv6_cidr_block = "::/0"
    gateway_id      = aws_internet_gateway.igw.id
  }
  tags = {
    Name = "fleetpulse-public-rt"
  }
}

resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}

# 2. Security Groups (8082 is NEVER public!)
resource "aws_security_group" "app_ec2" {
  name   = "fleetpulse-app-sg"
  vpc_id = aws_vpc.main.id

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.admin_ip_cidr]
  }
  ingress {
    from_port        = 80
    to_port          = 80
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    from_port        = 443
    to_port          = 443
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  # Hardware GPS Device Protocol Ingest Ports
  # Native gateway production ports: Teltonika 5027, GT06 5023, JT/T 808 5015, OsmAnd 5055
  # Plus approved bridge range 5000-5150 TCP/UDP and legacy dev listener ports 6015/6023-6027.
  ingress {
    description      = "GPS bridge & native protocol range (TCP)"
    from_port        = 5000
    to_port          = 5150
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "GPS bridge & native protocol range (UDP)"
    from_port        = 5000
    to_port          = 5150
    protocol         = "udp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "Native JT/T 808 port (explicit)"
    from_port        = 5015
    to_port          = 5015
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "Native GT06 port (explicit)"
    from_port        = 5023
    to_port          = 5023
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "OsmAnd HTTP ingest port (explicit)"
    from_port        = 5055
    to_port          = 5055
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "Native JT/T 808 internal/legacy listener port"
    from_port        = 6015
    to_port          = 6015
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
  ingress {
    description      = "Native GT06/Teltonika internal/legacy listener ports"
    from_port        = 6023
    to_port          = 6027
    protocol         = "tcp"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }

  egress {
    from_port        = 0
    to_port          = 0
    protocol         = "-1"
    cidr_blocks      = ["0.0.0.0/0"]
    ipv6_cidr_blocks = ["::/0"]
  }
}

resource "aws_security_group" "rds" {
  name   = "fleetpulse-rds-sg"
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app_ec2.id]
  }
}

resource "aws_security_group" "redis" {
  name   = "fleetpulse-redis-sg"
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.app_ec2.id]
  }
}

# 3. RDS PostgreSQL 15 (db.t4g.medium, private subnet, 100GB gp3, 7d backup)
resource "aws_db_subnet_group" "db" {
  name       = "fleetpulse-db-subnets"
  subnet_ids = [aws_subnet.private_a.id, aws_subnet.private_b.id]
}

resource "aws_db_instance" "postgres" {
  identifier              = "fleetpulse-prod-pg"
  engine                  = "postgres"
  engine_version          = "15"
  instance_class          = "db.t4g.medium"
  allocated_storage       = 100
  storage_type            = "gp3"
  storage_encrypted       = true
  db_name                 = "fleetdb"
  username                = "fleetpulse"
  password                = var.db_password
  db_subnet_group_name    = aws_db_subnet_group.db.name
  vpc_security_group_ids  = [aws_security_group.rds.id]
  backup_retention_period = 7
  publicly_accessible     = false
  skip_final_snapshot     = false
}

# 4. ElastiCache Redis 7 (cache.t4g.small)
resource "aws_elasticache_subnet_group" "redis" {
  name       = "fleetpulse-redis-subnets"
  subnet_ids = [aws_subnet.private_a.id, aws_subnet.private_b.id]
}

resource "aws_elasticache_cluster" "redis" {
  cluster_id         = "fleetpulse-redis"
  engine             = "redis"
  engine_version     = "7.1"
  node_type          = "cache.t4g.small"
  num_cache_nodes    = 1
  subnet_group_name  = aws_elasticache_subnet_group.redis.name
  security_group_ids = [aws_security_group.redis.id]
}

# 5. S3 Buckets (SSE, Versioning, Block Public Access, account-ID suffixed for global uniqueness)
resource "aws_s3_bucket" "docs" {
  bucket = "fleetpulse-docs-ap-southeast-2-${data.aws_caller_identity.current.account_id}"
}
resource "aws_s3_bucket" "backups" {
  bucket = "fleetpulse-backups-ap-southeast-2-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "docs" {
  bucket                  = aws_s3_bucket.docs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "backups" {
  bucket                  = aws_s3_bucket.backups.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "docs" {
  bucket = aws_s3_bucket.docs.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_versioning" "docs" {
  bucket = aws_s3_bucket.docs.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_versioning" "backups" {
  bucket = aws_s3_bucket.backups.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "backups" {
  bucket = aws_s3_bucket.backups.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# 6. Secrets Manager & IAM Role (SSM / Secrets / CloudWatch)
resource "aws_secretsmanager_secret" "app_secrets" {
  name = "fleetpulse/prod/env"
}

resource "aws_iam_role" "ec2_role" {
  name = "fleetpulse-ec2-role"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy_attachment" "ssm" {
  role       = aws_iam_role.ec2_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy_attachment" "cw" {
  role       = aws_iam_role.ec2_role.name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_iam_instance_profile" "ec2_profile" {
  name = "fleetpulse-ec2-profile"
  role = aws_iam_role.ec2_role.name
}

# 7. EC2 App Host (t4g.large + Elastic IP, latest AL2023 ARM64 AMI via SSM)
resource "aws_instance" "app" {
  ami                    = data.aws_ssm_parameter.al2023_arm64.value
  instance_type          = "t4g.large"
  subnet_id              = aws_subnet.public_a.id
  vpc_security_group_ids = [aws_security_group.app_ec2.id]
  iam_instance_profile   = aws_iam_instance_profile.ec2_profile.name
  root_block_device {
    volume_type = "gp3"
    volume_size = 50
    encrypted   = true
  }
  tags = { Name = "fleetpulse-prod-app" }
}

resource "aws_eip" "app_ip" {
  instance = aws_instance.app.id
  domain   = "vpc"
}

# 8. ACM TLS Certificate
resource "aws_acm_certificate" "app_tls" {
  domain_name       = var.app_domain
  validation_method = "DNS"
}
