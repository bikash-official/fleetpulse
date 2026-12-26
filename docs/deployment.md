# Deployment Overview

FleetPulse ships production-ready configurations for three hosting patterns:

1. **AWS Sydney (`ap-southeast-2`) — Primary Production:** Terraform stack under `deploy/terraform/main.tf`, `deploy/docker-compose.prod.yml`, `deploy/nginx.conf`, and `deploy/ci-cd.yml`. See [deployment-aws-sydney.md](deployment-aws-sydney.md) for cost tables and security checklist.
2. **Docker Compose (Self-Hosted):** Multi-stage `node:22-alpine` non-root Dockerfiles for backend and Next.js standalone frontend behind TLS Nginx.
3. **Hybrid Cloud Frontend:** Optional frontend hosting via Vercel with `NEXT_PUBLIC_API_URL` targeting your hardened API gateway.
