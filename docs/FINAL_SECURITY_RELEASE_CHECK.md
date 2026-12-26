# Final Security Release Check (Phase 11)

| Control | Production Requirement | Status | Evidence |
|---|---|---|---|
| Default-deny AuthGuard | `NODE_ENV=production`, `STRICT_AUTH=true`, `ALLOW_HEADER_TENANT=false` | **`WORKING`** | `jwt-auth.guard.ts` + `phase9-auth-outbox.spec.ts` |
| Mandatory `GATEWAY_OSMAND_TOKEN` | Missing → `503` disabled; wrong → `401` (`timingSafeEqual`) | **`WORKING`** | `gateway.module.ts` + `phase10-validation.spec.ts` |
| APN password encryption at rest | AES-256-GCM (`enc:v1:...`), masked in API/PDF/QR, audited reveal | **`WORKING`** | `secret-box.ts` + `phase8-security-status.spec.ts` |
| CSV formula injection (`CWE-1236`) | Export sanitized, import rejected (E.164 `+61...` allowed) | **`WORKING`** | `secret-box.ts` + `sim-management.module.ts` |
| Outbox replay guard | Roles + `@Throttle(10/min)` + `limit<=100` + Redis mutex + `AuditLog` | **`WORKING`** | `phase11-replay-and-security.spec.ts` |
| Dependency vulnerabilities | `0` critical; `2` unreachable high (`exceljs`/`unzipper` export-only) | **`PARTIALLY_WORKING`** | `DEPENDENCY_SECURITY_REMEDIATION.md` |
| Vercel token rotation | Revoke previously disclosed token in Vercel Dashboard | **`MISSING`** | Manual provider action required (not verified) |
| Legacy TCP tracker TLS / VPN | Place `:6027`/`:6023` behind private APN / WireGuard VPN / SG allowlist | **`MISSING`** | Pending AWS Sydney staging deploy |
