# FleetPulse — Operational Launch Checklist (Australia · Sydney `ap-southeast-2`)

## (a) Terraform Apply Steps
```bash
cd deploy/terraform
terraform init
terraform plan \
  -var="admin_ip_cidr=<YOUR_PUBLIC_IP>/32" \
  -var="db_password=<STRONG_RANDOM_SECRET>" \
  -out=tfplan
terraform apply tfplan
```
**Expected outputs / resources:** VPC `10.20.0.0/16`, public route table + IGW, RDS PostgreSQL 15 (`db.t4g.medium`, private subnet, 100GB gp3, 7d backups), ElastiCache Redis 7 (`cache.t4g.small`), S3 buckets `fleetpulse-docs-ap-southeast-2` & `fleetpulse-backups-ap-southeast-2` (SSE, versioning, public blocked), EC2 `t4g.large` + Elastic IP (SG allows `22` admin IP only, `80/443`, `5000-5150 tcp+udp`, `5055`; **`8082` never public**), ACM TLS cert, IAM instance profile.

## (b) AWS SES Production Access Request Text
> **Subject:** Production SES Access — FleetPulse Australia (`ap-southeast-2`)  
> **Use case:** Transactional operational emails for commercial fleet operators in Australia: real-time GPS alert notifications (overspeed, power cut, SOS panic), scheduled PDF/XLSX fleet compliance reports, AU GST tax invoices, and password reset emails.  
> **Volume:** ~2,500 emails/day at launch, growing to ~25,000/day. Opt-in business accounts only; bounces/complaints handled via SNS suppression list.

## (c) Stripe Australia Business Verification Steps
1. Create Stripe AU account (`ABN` + ASIC certificate + director ID + AU bank BSB/Account).
2. Enable **Stripe Tax** for Australia (`GST 10%`, SaaS tax code `txcd_10103001`).
3. Create 4 recurring prices: Starter `A$49`, Growth `A$149`, Business `A$499`, Enterprise `A$1,499` (ex/incl GST documented clearly).
4. Add webhook endpoint `https://app.fleetpulse.com.au/api/billing/webhook` listening to `checkout.session.completed`, `invoice.payment_succeeded`, `invoice.payment_failed`.
5. Store `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in AWS Secrets Manager (`fleetpulse/prod/env`).

## (d) Twilio AU Alphanumeric Sender ID (`FleetPulse`)
1. Upgrade Twilio account to AU region, register Regulatory Bundle (Australian Pty Ltd ACN/ABN).
2. Submit Alphanumeric Sender ID **`FleetPulse`** under AU ACMA Sender ID Registry rules (note: alphanumeric sender IDs are one-way outbound only — use dedicated AU mobile number for two-way replies if needed).
3. Store `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` in Secrets Manager.

## (e) Domain `fleetpulse.com.au` + Route53 + ACM
1. Register `fleetpulse.com.au` (auDA ABN eligibility required).
2. Create Route53 Hosted Zone and update registrar NS records.
3. Add DNS CNAME validation record from `aws_acm_certificate.app_tls` to issue TLS cert.
4. Point `A` record for `app.fleetpulse.com.au` → EC2 Elastic IP (or ALB DNS).

## (f) Teltonika FMB920 Bench Procedure (with 1NCE SIM)
1. Insert 1NCE IoT SIM (`APN: iot.1nce.net`). Power bench rig at `12V DC`.
2. Connect USB to **Teltonika Configurator** (or send SMS commands):
   - `  setparam 2001:iot.1nce.net;2004:<EC2_EIP>;2005:5027;2006:0`
   - `  setparam 10050:30;10051:10;10150:120`
   - `  cpureset`
3. Bind IMEI via **Settings → Objects → Add Device** wizard (`protocol: teltonika`).
4. Verify TCP packets arrive on port `5027`, live marker updates on `/tracking` within 5–10s.
5. **Relay bench test:** Trigger **Immobilize ON (`D002`)** on `/commands` with a multimeter/LED on `DOUT1` (`setdigout 1`), verify toggle, then **Resume Engine** (`setdigout 0`). Never test cut-engine while driving!

## (g) Concox / Jimi JM-LL01 Backup Procedure
1. SMS `APN,iot.1nce.net#`
2. SMS `SERVER,0,<EC2_EIP>,5023,0#`
3. SMS `TIMER,10,300#`
4. Bind IMEI with `protocol: concox` (port `5023`). Verify `STATUS#` returns `GPRS: Link Up`.

## (h) Go-Live DNS Cutover & Rollback
- Lower Route53 TTL to `60s` 24h before cutover.
- Run `docker compose -f deploy/docker-compose.prod.yml up -d`, verify `GET /api/health` returns `200`, verify `https://app.fleetpulse.com.au/login`.
- **Rollback:** Point Route53 `A` record back to previous EIP or roll container `IMAGE_TAG` to last green SHA (automated inside `deploy/ci-cd.yml` on health-gate failure).
