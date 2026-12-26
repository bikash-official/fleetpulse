# Contributing to FleetPulse

1. **Branching:** Create feature branches off `main` (`feat/<scope>`, `fix/<scope>`).
2. **Code Standards:**
   - Backend (`backend/`): NestJS ESM, `.js` relative import extensions, strict `oxlint --type-aware` (**0 warnings/0 errors**), Vitest unit tests.
   - Frontend (`fleet-platform/frontend/`): Next.js 16 App Router, React 19, Tailwind v4, `eslint` (**0 warnings/0 errors**), Lucide React icons only, WCAG 2.1 AA contrast (`≥4.5:1`).
   - Database: **Additive migrations only** — never `DROP` columns or tables in place.
3. **Brand Hygiene:** Use FleetPulse-native terminology across UI, code comments, and docs.
4. **Pull Request Gate:** Run `npm run build && npm run lint && npm run test` in `backend/` and `npm run lint && npm run build` in `fleet-platform/frontend/`.
