# FleetPulse — Production Security Verification (Phase 10)

## 1. Authentication & Gateway Enforcement Matrix
| Check | Enforcement | Status |
|---|---|---|
| Global default-deny `JwtAuthGuard` (`APP_GUARD`) | Fails closed on `NODE_ENV=production`, `STRICT_AUTH=true`, or `ALLOW_HEADER_TENANT=false` | `WORKING` (Unit tested) |
| Minimal public allowlist (`@Public()`) | `/api/health`, `/api/auth/{login,register,refresh}`, `/api/gateway/{health,ingest/osmand}` | `WORKING` |
| Expired / wrong-signature / malformed JWT | Rejected `HTTP 401` by `JwtAuthMiddleware` (HS256 enforced) | `WORKING` (Unit tested) |
| Role-based access (`@Roles(...)`) | Blocks unauthorized roles (e.g. `DRIVER` on `reveal-apn-password`, `replay-failed`) | `WORKING` (Unit tested) |
| `GATEWAY_OSMAND_TOKEN` mandatory in prod/strict | Missing token returns **`HTTP 503`** (ingestion disabled); wrong token returns **`HTTP 401`** (constant-time `timingSafeEqual`) | `WORKING` (Unit tested) |
| APN password encryption at rest | AES-256-GCM (`enc:v1:...`), masked in ordinary APIs/PDF/QR, audited reveal | `WORKING` (Unit tested) |
| CSV formula injection (`CWE-1236`) | Neutralized on export; rejected on import (preserving E.164 `+61...`) | `WORKING` (Unit tested) |
| Cross-tenant WS isolation | JWT required in prod; close `4401` if missing/invalid | `WORKING` (Code inspected) |
| Plaintext Vercel token revocation | **Manual action required in Vercel Dashboard** (cannot confirm from CLI) | `MISSING` |
| CI dependency gate | `.github/workflows/ci.yml` fails on `critical` (`npm audit --audit-level=critical`) | `WORKING` (File ready) |

## 2. Manual Vercel Token Revocation Procedure
1. Open Vercel Dashboard → **Account Settings → Tokens**.
2. Locate the token created/pasted during earlier chat sessions and click **Delete / Revoke**.
3. Create a fresh scoped token only if CI/CLI automation is needed; store strictly in secrets manager (never chat/git).
