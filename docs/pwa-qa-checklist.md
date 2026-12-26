# FleetPulse PWA — Production QA Checklist

## Phase 1 — Core PWA Infrastructure
- [x] `public/manifest.json` served as `application/manifest+json` (`display: standalone`, `theme_color: #0B1E3B`, `start_url: /?source=pwa`, `orientation: any`).
- [x] Real PNG icons generated: `icon-192.png`, `icon-512.png`, `icon-maskable-192.png`, `icon-maskable-512.png`, `apple-touch-icon.png` (180×180).
- [x] Native Next.js 16 Turbopack `next.config.ts` headers (`Service-Worker-Allowed: /`, `no-cache` on `/sw.js`) — avoided webpack-only `@ducanh2912/next-pwa` incompatibility.
- [x] `public/sw.js` multi-strategy caching: Assets (Cache First + SWR), Map Tiles (Cache First, 30-day TTL, 500-entry LRU trim), `/api/*` (Network First), Pages (SWR → `/offline` fallback).
- [x] `/offline` fallback page with **Retry Connection** + **View Cached Dashboard**.

## Phase 2 — Mobile-First Native UX
- [x] Desktop (`≥1024px`): existing `#0B1E3B` deep navy left sidebar retained untouched (`hidden lg:flex`).
- [x] Mobile (`<1024px`): fixed 5-tab `BottomNav` (`Dashboard`, `Tracking`, `Alerts`, `Reports`, `Profile`) + `MobileDrawer` hamburger menu for secondary modules.
- [x] Safe areas (`viewportFit: "cover"`, `env(safe-area-inset-top/bottom/left/right)`), `min-h-[44px]` touch targets, `touch-action: manipulation`, `-webkit-overflow-scrolling: touch`, `overscroll-behavior-y: none` on map.
- [x] iOS meta tags: `appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "FleetPulse" }`.

## Phase 3 — Offline & Background Sync
- [x] Persistent `OfflineBanner` via `navigator.onLine` + `online`/`offline` window events + queued count.
- [x] IndexedDB queue (`fleetpulse_offline_db`) + Background Sync tag `sync-fleetpulse` (`lib/offline-sync.ts`).
- [x] MapLibre graceful offline badge (`Offline Map · Showing Cached Tiles`).

## Phase 4 — Web Push Notifications (VAPID)
- [x] `web-push` installed in backend; VAPID keys generated cleanly (`VAPID_PRIVATE_KEY` in `backend/.env`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in `frontend/.env.local`).
- [x] Endpoints: `GET /api/notifications/vapid-public-key`, `POST /api/notifications/subscribe`, `DELETE /api/notifications/subscribe`, `POST /api/notifications/test-push`.
- [x] Alert engine dispatches Web Push alongside Email/SMS for HIGH priority alerts (`SOS_PANIC` → `/alerts`, others → `/tracking`).
- [x] `PushNotificationManager.tsx` mounted on `/alerts`.
- [x] `sw.js` `notificationclick` deep-links directly to alert/vehicle URL.

## Phase 5 — Pre-Deploy Manual Device Verification
- [ ] Run Chrome DevTools Lighthouse on deployed HTTPS staging URL (note: standalone PWA badge was retired in Lighthouse v12+; verify Installability + SW + Performance/A11y/BP ≥95).
- [ ] Test Chrome/Edge desktop **Install App** prompt and Android maskable icon adaptive crop & splash screen.
- [ ] Test iOS Safari **Add to Home Screen** standalone launch (no URL bar) + iOS 16.4+ Web Push permission.
- [ ] Deploy a bumped `SW_VERSION` in `public/sw.js` and verify the **"New version available — Click to update"** toast triggers clean cache busting & reload.
