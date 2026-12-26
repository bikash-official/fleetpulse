# Changelog

## v2.0.0 — 2026-12-26 (Enterprise & PWA Release)
- Complete FleetPulse rebranding (`TelemetryModule`, `CargoSafetyModule`, `docs/telemetry-engine.md`).
- Centralized `HttpExceptionFilter` and `RequestIdMiddleware` (`x-request-id` correlation tracing).
- **Fleet Health Score (`0–100`)**, predictive maintenance alerts, driver coaching tips (`InsightsModule`).
- **PWA:** `manifest.json`, 5 real PNG icons (incl. maskable), multi-strategy `sw.js` (30d/500 map tile cache, Background Sync, cache-busting update toast), `/offline`, mobile `BottomNav` + `MobileDrawer`, safe areas, VAPID `web-push`.
- **Voice Search** (Web Speech API), **⌘K Command Palette**, count-up KPIs, and optional muteable sound feedback.
- **Enterprise Suite:** DVIR (HVNL Sch 4), Xero/MYOB, Video (`hls.js`), Customer Portal + ePOD, Route Optimization, SAML/OIDC SSO, AI Predictive Maintenance (`heuristic-v1`), Custom Report Builder, Onboarding Wizard.
- **WCAG 2.1 AA:** Verified `0` `axe-core` violations across core routes.
