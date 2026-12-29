# FleetPulse — Branded Domain & White-Label Architecture Design

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Core Invariant:** **The `Host` header NEVER authorizes access to tenant data.** Hostnames select portal surface and (optionally) **public, non-sensitive login branding only**; tenant identity and authorization come exclusively from verified JWT + `UserMembership` + PostgreSQL RLS.

---

## 1. Existing Implementation Audit (Verified in Source)

| Component | File | What Already Exists | What Is Missing |
|---|---|---|---|
| **Backend Host Guard** | [host-guard.middleware.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/src/common/host-guard.middleware.ts) | Strict hostname normalization, control-char/CRLF rejection, `TRUST_PROXY`-gated `X-Forwarded-Host`, `421 Misdirected Request` on unknown hosts in strict mode, `isAllowedWsOrigin()` | Only knows static `BASE_DOMAIN` (`api.*`, `tracking.*`, `app.*`, `admin.*`, `support.*`) + `ALLOWED_HOSTS`/`STAGING_HOSTS` env vars — **no dynamic DB-backed lookup** for verified customer custom domains |
| **Frontend Proxy** | [proxy.ts](file:///c:/Users/yadav/Downloads/TrackingSoftware/fleet-platform/frontend/proxy.ts) | Next.js 16 hostname routing: `421` unknown hosts, `/traccar` `404` block, open-redirect sanitizer (`sanitizeReturnPath`), rewrites `admin.*` `/` → `/admin`, `support.*` `/` → `/help` | Static platform host resolution (`lib/domains.ts`) only; **does not fetch verified customer branding from `tenant_domains`** |
| **Database Schema** | [schema.prisma:3056-3105](file:///c:/Users/yadav/Downloads/TrackingSoftware/backend/prisma/schema.prisma#L3056-L3105) | `tenant_domains` (`domain @unique`, `domainType`, `verificationStatus`, `verificationTokenHash`, `activationStatus`, `tlsStatus`, `tlsCertRef`, `tlsExpiresAt`) + append-only `tenant_domain_events` + **`FORCE RLS`** (`disp.`) + `fp_resolve_verified_domain()` RPC (`3A T13` PASS) | Not yet applied to `fleetdb`; no NestJS HTTP controller / DNS TXT worker / ACME/TLS integration / admin UI |
| **Nginx Proxy** | [nginx.conf](file:///c:/Users/yadav/Downloads/TrackingSoftware/deploy/nginx.conf) | `default_server return 444`, HTTP→HTTPS 301, TLSv1.2/1.3, HSTS, `/traccar/ 404`, `/ws/` upgrade proxy | Static PEM certs (`/etc/nginx/certs/fullchain.pem`) and hardcoded `server_name` list — cannot dynamically terminate TLS for arbitrary customer domains |
| **Platform Subdomains** | Placeholder `YOUR-COMPANY-DOMAIN.com` | Deliberately no invented domain or purchase | Replace at deploy time with FleetPulse-owned fallback domains (e.g., `<slug>.app.<platform-domain>` or `tracking.<platform-domain>`) |

---

## 2. Target Hostname Taxonomy

| Hostname Pattern | Purpose | Auth / Portal Surface | Custom Customer Allowed? |
|---|---|---|---|
| `www.<platform-domain>` / `www.customer-domain.com` | Marketing site (`marketing/` — 7 routes) | Public (zero SaaS cookies/JWT) | Optional customer marketing site pointing separately (never onto SaaS API!) |
| `tracking.<platform-domain>` | FleetPulse default shared tracking portal | Customer SaaS app | FleetPulse fallback always works |
| **`tracking.customer-domain.com`** | White-label customer tracking login & portal | Same Next.js deployment; fetches public theme (logo/title/color) via `fp_resolve_verified_domain()` | **Yes** (verified DNS TXT + active TLS) |
| **`admin.<platform-domain>`** | FleetPulse Platform Super Admin console | Control Plane (`SUPER_ADMIN` + mandatory MFA + IP allowlist) | **No** (default block `admin.customer-domain.com` unless explicitly approved enterprise silo — never expose Super Admin on customer domains!) |
| **`api.<platform-domain>`** / `api.customer-domain.com` | REST API + `/ws/positions` TLS WebSocket | JWT-authenticated API (same origin avoids CORS preflight complexity) | Optional (`api.customer-domain.com` via CNAME + edge TLS; CORS & `isAllowedWsOrigin` dynamically allowlist only verified active domains) |
| `gps.<platform-domain>` | Raw L4 TCP/UDP GPS tracker ingestion (`5027/5023/5015/5055`) | Dual-stack NLB (NOT HTTP/Nginx/Cloudflare proxy!) | Optional white-label DNS CNAME **DNS-only** (grey cloud, **never** proxied through HTTP CDN!) |

> **Critical GPS Rule:** Raw TCP/UDP trackers (Teltonika/GT06/JT808) **cannot** traverse standard HTTP CDNs (Vercel/Cloudflare HTTP proxy). `gps.*` records MUST be DNS-only pointing directly to the dual-stack AWS NLB.

---

## 3. Complete Lifecycle, Security & Takeover Protections

1. **Registration (`PENDING`):** Tenant admin (`COMPANY_OWNER` / `SUPER_ADMIN`) submits `domain` → normalize IDNA/punycode + lowercase → **reject**: platform-owned domains, `localhost`/IPs/wildcards, PSL apex domains without explicit DNS mode, and any domain already claimed in `tenant_domains` (`UNIQUE(domain)` collision check — return generic conflict message that does **not** reveal which other tenant owns it!).
2. **Ownership Verification (DNS TXT):** Generate CSPRNG token; store **SHA-256 hash only** (`verificationTokenHash`) + TXT record name `_fleetpulse-verify.<domain>`. Background worker checks authoritative DNS over DoH/DNS with timeout & exponential backoff (rate-limited). Only mark `VERIFIED` after token matches **and** no competing active binding exists.
3. **Subdomain Takeover Protection:**
   - Require **re-verification** before activating if DNS target changes or `verifiedAt` ages past grace period.
   - On tenant offboarding or domain deactivation, remove edge custom hostname + TLS cert **first**, set `activationStatus = 'INACTIVE'`, keep historical row in quarantine cooldown (e.g., `30 days`) before allowing transfer to another tenant (logged in `tenant_domain_events` via existing `fp_prevent_domain_reassign` trigger!).
   - Unknown/unverified hosts **always return `421`** (never fall back to default tenant!).
4. **Automated TLS Provisioning & Renewal (Recommended Choice):**
   - **Option 1 (Recommended — Lowest Ops & Cost): Cloudflare for SaaS (Custom Hostnames).** Customer points `CNAME tracking.customer.com -> custom.fleetpulse-edge.<domain>`. Cloudflare automates HTTP/TXT DCV + Let's Encrypt/Google Trust Services certs + renewal + WAF/DDoS + WebSocket passthrough. Free for first 100 hostnames (~`$0.10/hostname/mo` thereafter).
   - **Option 2 (AWS Native):** ALB + ACM (note AWS ALB SNI cert limit ~25–100+ per ALB depending on quota increase — requires multi-ALB sharding past quota).
   - **Option 3 (Self-Managed Caddy):** Caddy on-demand TLS with `ask` endpoint calling `fp_resolve_verified_domain()` — cheap, zero third-party CDN, but puts cert rate-limits/HA/WAF burden on your ops team.
5. **Caching, CDN & WebSocket Routing:**
   - Cache `fp_resolve_verified_domain(hostname)` in Redis with short TTL (`60s` positive, `15s` negative) + **explicit pub/sub invalidation** on verify/deactivate/transfer.
   - **NEVER cache authenticated API responses or HTML with tenant session data at the CDN** (`Cache-Control: private, no-store` on authenticated routes). Cache only immutable `/_next/static/*` assets and public logo URLs.
   - Set session cookies scoped to the exact host (`Host-Only`, **no** broad `Domain=.platform-domain` wildcard cookie!) with `HttpOnly`, `Secure`, `SameSite=Lax`.
   - `isAllowedWsOrigin()` dynamically validates `Origin` against the verified active domain cache (`Redis`), rejecting unknown origins with `4403`.
6. **Login-Page Tenant Branding Constraint:** If a user visits `tracking.acme.com` and signs in with an account belonging to **Beta Corp**, the backend **still issues Beta Corp's JWT (or refuses login if tenant-locked mode is enabled)** — **never** grants Acme Corp access based on the URL!
