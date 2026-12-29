# FleetPulse Authentication Setup — Google OAuth & Password Reset

This guide covers configuring **Continue with Google** (OAuth 2.0) and **Forgot Password** (via Resend) for FleetPulse.

> **Honest Dev / Prod Gap:** Both Google OAuth callbacks and clickable password-reset emails require a **reachable HTTPS backend URL**.
> - **Local development:** run an HTTPS tunnel (`ngrok http 3011` for the backend callback and `ngrok http 3000` for the frontend link, or serve behind one reverse proxy).
> - **Production:** deploy the NestJS backend to a live HTTPS domain (e.g. `https://api.your-domain.com`) and point `NEXT_PUBLIC_API_URL` on Vercel to it.
> - **Live Vercel without a backend:** Google OAuth and Resend password-reset emails will **not** work until a reachable backend is deployed. Until then, email/password sign-in against a reachable backend is the working path.

---

## 1. Required Environment Variables (`backend/.env` or Secrets Manager)

| Variable | Example (Dev / Tunnel) | Example (Production) | Notes |
| :--- | :--- | :--- | :--- |
| `GOOGLE_CLIENT_ID` | `<client-id>.apps.googleusercontent.com` | `<client-id>.apps.googleusercontent.com` | From Google Cloud Console |
| `GOOGLE_CLIENT_SECRET` | `<secret>` | `<secret>` | Never commit; store in Secrets Manager |
| `AUTH_REDIRECT_BASE` | `http://localhost:3011` or `https://api-dev.ngrok-free.app` | `https://api.your-domain.com` | Origin serving `/api/auth/google/callback` |
| `FRONTEND_URL` | `http://localhost:3000` or `https://app-dev.ngrok-free.app` | `https://app.your-domain.com` | Origin for `/login` redirect and `/reset-password?token=...` |
| `RESEND_API_KEY` | `re_...` | `re_...` | Never hardcode. Missing key returns `"Email service not configured"` in prod |
| `RESEND_FROM_EMAIL` | `FleetPulse <noreply@your-verified-domain.com>` | `FleetPulse <noreply@your-verified-domain.com>` | Must match a verified Resend domain |
| `JWT_SECRET` | (dev fallback allowed when `NODE_ENV !== 'production'`) | 32+ random bytes from Secrets Manager | Required in production |

---

## 2. Google Cloud Console Setup (OAuth 2.0)

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select/create the FleetPulse project.
2. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or **Internal** for Google Workspace-only testing).
   - App name: **FleetPulse**.
   - Scopes: `openid`, `email`, `profile`.
   - While in Testing mode, add your test emails (e.g. `super@fleetpulse.test`) under **Test users**.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins:**
     - Dev: `http://localhost:3000` (and your ngrok HTTPS origin if used)
     - Prod: `https://app.your-domain.com`
   - **Authorized redirect URIs:**
     - Dev (localhost): `http://localhost:3011/api/auth/google/callback`
     - Dev (ngrok HTTPS): `https://<your-ngrok-host>/api/auth/google/callback`
     - Prod: `https://api.your-domain.com/api/auth/google/callback`
4. Copy **Client ID** → `GOOGLE_CLIENT_ID` and **Client secret** → `GOOGLE_CLIENT_SECRET`.

### Security Rules Enforced by FleetPulse
- CSRF `state` is HMAC-SHA256 signed with a 10-minute TTL and double-checked against an `HttpOnly; SameSite=Lax` cookie.
- Google's `email_verified` claim **must** be `true`.
- Only **existing** FleetPulse accounts can sign in via Google. Unknown emails receive HTTP `403`: `"No account for this email. Ask your admin to create one."`
- Existing `role` and `tenantId` are **always** preserved (no auto-promotion; `super@` stays `SUPER_ADMIN`, `admin@` stays `OWNER`).
- Once linked, a different Google `sub` cannot hijack the same email (`403`).
- JWTs are returned to `/login` in the URL `#` fragment (never query params) and validated with `GET /api/auth/me` before clearing the hash.

---

## 3. Resend Domain Verification (Password Reset Email)

1. Sign in to [Resend](https://resend.com/) and open **Domains → Add Domain**.
2. Add your sending domain (e.g. `your-domain.com` or `mail.your-domain.com`).
3. Publish the **SPF**, **DKIM**, and (recommended) **DMARC** DNS records provided by Resend.
4. Wait until Resend shows **Verified**.
5. Create an API key scoped to **Sending access** and set `RESEND_API_KEY` in `backend/.env` (prod: Secrets Manager).
6. Set `RESEND_FROM_EMAIL` to an address on that verified domain (e.g. `FleetPulse <noreply@your-domain.com>`).

### Missing Key Behavior
- **Production (`NODE_ENV=production`):** `POST /api/auth/forgot-password` returns HTTP `503` with `"Email service not configured"` **before** querying the database (zero user enumeration, zero fake success).
- **Local dev (`NODE_ENV !== 'production'`):** logs `"Email service not configured: RESEND_API_KEY is missing."`, returns HTTP `200` with `{ message: "If an account exists for that email, a reset link has been sent.", emailService: "NOT_CONFIGURED", note: "Email service not configured" }`, and prints the single-use dev token to the backend log so you can test `/reset-password?token=...` locally.

---

## 4. Database Migration Notice

The additive migration [`backend/prisma/migrations/20270103_google_oauth_password_reset/migration.sql`](../backend/prisma/migrations/20270103_google_oauth_password_reset/migration.sql) adds nullable columns on `users`:
- `googleId` (unique)
- `passwordResetTokenHash` (indexed; stores SHA-256 hash only, never raw token)
- `passwordResetExpiresAt` (15-minute expiry; cleared atomically on use)

This migration has been applied **only** to `fleetpulse_phase2_disposable` during verification. Production `fleetdb` remains untouched (`957` vehicles, `15` migrations).
