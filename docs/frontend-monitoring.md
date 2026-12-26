# FleetPulse Frontend Monitoring (`@nestjs/observe-browser`)

## 1. Overview & Why

To give the FleetPulse engineering team real-user visibility into client-side performance, Core Web Vitals (LCP, INP, CLS, FCP, TTFB), page views, fetch/XHR latency, and uncaught runtime errors—correlated with backend NestJS traces—we integrated the `@nestjs/observe-browser` SDK into the Next.js App Router frontend (`fleet-platform/frontend`).

This integration is **strictly non-visual**: it renders no DOM nodes, preserves all existing layouts and Tailwind styles, and executes exclusively in the browser.

---

## 2. How It Works

### 2.1 Package Installation
- Installed `@nestjs/observe-browser` (`^0.1.2`) in `fleet-platform/frontend/package.json`.

### 2.2 Client-Only Initializer (`fleet-platform/frontend/components/ObserveInit.tsx`)
- Marked with `'use client'` so Next.js App Router keeps `app/layout.tsx` as a Server Component while running browser telemetry solely on the client.
- Uses `useEffect` guarded by `typeof window !== 'undefined'` to initialize the singleton SDK via `observe.init(...)` (the SDK itself ignores duplicate calls per page, making it safe under React Strict Mode).
- Configuration passed to `observe.init(...)`:
  - `publicKey`: `pk_U0NzUgG1VHXf3Pt3nb7gm5I9yTuxJH46` (overrideable via `NEXT_PUBLIC_OBSERVE_KEY` in environment files).
  - `enabled`: Enforced against `ALLOWED_ORIGINS` (`["http://localhost:3000"]`) using `window.location.origin`, mirroring the NestJS Observe dashboard's **Allowed Origins** setting.
  - `allowUrls`: `["http://localhost:3000"]` so captured script errors are scoped to FleetPulse's allowed origin rather than browser extensions or third-party scripts.
  - `environment`: `process.env.NODE_ENV`.
- Logs `✅ FleetPulse Observe initialized successfully.` in the browser console upon activation on an allowed origin.
- Returns `null` (renders no UI).

### 2.3 Root Layout Wiring (`fleet-platform/frontend/app/layout.tsx`)
- Imported `ObserveInit` and rendered `<ObserveInit />` directly before the closing `</body>` tag inside `RootLayout`, ensuring telemetry runs on every FleetPulse route (`/dashboard`, `/tracking`, and future routes).

---

## 3. SDK Note: `allowedOrigins` vs. `allowUrls` & Cross-Origin Tracing

In `@nestjs/observe-browser` (`0.1.2`), the typed `ObserveOptions` interface does not define a literal `allowedOrigins` property—**Allowed Origins** is validated server-side by the NestJS Observe ingestion API using your Browser App configuration. On the client, `ObserveInit.tsx` enforces `ALLOWED_ORIGINS = ["http://localhost:3000"]` via both:
1. `enabled: ALLOWED_ORIGINS.includes(window.location.origin)` (prevents beacons from firing on disallowed origins), and
2. `allowUrls: ALLOWED_ORIGINS` (restricts captured stack traces to scripts served from allowed origins).

### Optional Future Enhancement: End-to-End Frontend → Backend Trace Propagation
Because the FleetPulse NestJS API currently runs on a separate local origin (`http://localhost:3001`), enabling distributed trace header propagation (`traceparent`, `tracestate`) across origins later requires two coordinated steps:
1. Add `"traceparent"` and `"tracestate"` to `allowedHeaders` in `backend/src/main.ts` (`app.enableCors(...)`) so browser CORS preflight checks succeed.
2. Add `tracePropagationTargets: ["http://localhost:3001"]` to `observe.init(...)` in `ObserveInit.tsx`.

---

## 4. Verification Checklist

1. Start the Next.js dev server on `http://localhost:3000`.
2. Open DevTools → **Console** and confirm:
   ```text
   ✅ FleetPulse Observe initialized successfully.
   ```
3. Navigate between `/dashboard` and `/tracking` and verify zero runtime errors, zero hydration mismatches, and unchanged FleetPulse UI layout.
