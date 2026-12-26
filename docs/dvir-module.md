# DVIR Module (AU HVNL Schedule 4)
- **Model:** `DvirReport` (`dvir_reports`), seeded with **60 reports** (`40 PASS`, `15 CONDITIONAL`, `5 FAIL`).
- **Endpoints:** `GET /api/dvir/components`, `GET /api/dvir`, `GET /api/dvir/vehicle/:id/history`, `GET /api/dvir/defects/summary`, `POST /api/dvir`, `POST /api/dvir/:id/submit` (locks report; `CRITICAL` defect auto-creates `HIGH` alert & immobilizes vehicle), `POST /api/dvir/:id/review` (`clearImmobilize`).
- **UI:** `/dvir` with component defect heatmap and review/unlock controls.
- **Mobile:** `apps/driver` integrates offline queue (`src/offlineQueue.ts`); native camera/signature (`expo-image-picker`, `react-native-signature-canvas`) attach in EAS Build.
