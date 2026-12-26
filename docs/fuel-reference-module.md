# FleetPulse — Fuel Management Reference Module (`FuelModule`)

**Status:** `VERIFIED WORKING` (local backend + additive migration + seed + 10 Next.js pages + unit tests + live API + Playwright E2E)

## Submodules & Routes
| Submodule | Frontend Route | Key Backend Endpoints |
|---|---|---|
| Fuel Dashboard | `/fuel` | `GET /api/fuel/dashboard` |
| Fuel Records | `/fuel/records` | `GET/POST /api/fuel/records`, `GET/PATCH /api/fuel/records/:id`, `POST /api/fuel/records/:id/void` |
| Refuelling | `/fuel/refuelling` | `GET/POST /api/fuel/refuelling` (`multer` receipt upload, duplicate detection ±10 min / ±1L) |
| Fuel Consumption | `/fuel/consumption` | `GET /api/fuel/consumption` (`MEASURED_SENSOR` vs `ESTIMATED_REFILL`) |
| Fuel Sensor Readings | `/fuel/sensors` | `GET/POST /api/fuel/sensors`, `PATCH .../calibration`, `GET /api/fuel/sensors/:id/readings`, `POST /api/fuel/sensors/readings` |
| Fuel Adjustment | `/fuel/adjustments` | `GET/POST /api/fuel/adjustments`, `POST /api/fuel/adjustments/:id/review` |
| Fuel Trend | `/fuel/trends` | `GET /api/fuel/trends?granularity=daily\|weekly\|monthly` |
| Fuel Economy | `/fuel/economy` | `GET /api/fuel/economy` |
| Fuel Alerts | `/fuel/alerts` | `GET /api/fuel/alerts` |
| Fuel Reports | `/fuel/reports` | `GET /api/fuel/reports/:type`, `GET .../export?format=csv\|xlsx\|pdf` |

## Data Flow & Preservation Rules
- **FuelRecord:** Additive metadata (`driverId`, `fuelType`, `unit`, `unitPrice`, `paymentMethod`, `receiptUrl`, `notes`, `isFullTank`, `voidedAt/By/Reason`). Voiding preserves rows for compliance.
- **FuelSensorReading:** **Immutable raw telemetry** (`VALID`, `OUTLIER`, `ERROR`). Sudden drops `> 20%` flag `OUTLIER` without discarding raw samples.
- **FuelAdjustment:** Approval-gated (`PENDING → APPROVED / REJECTED`) corrections that **never overwrite** original `FuelRecord` or `FuelSensorReading` rows.
- **Fuel Alerts:** Always labeled `"Potential anomaly — not confirmed theft. Manual verification required."`

## Documented Formulas
- **Total Expenditure:** `Sum(costAud)` across non-voided `FuelRecord` rows.
- **Unit Price:** `costAud / liters` when omitted.
- **Measured Sensor Consumption:** Sum of positive volume drops (`<= 25L/step`) across consecutive `VALID` readings.
- **km/L:** `distanceKm / totalLiters` (`null` when distance missing — never fabricated).
- **L/100km:** `(totalLiters / distanceKm) * 100`.
- **Cost/km:** `totalCostAud / distanceKm`.

## Verification Snapshot (`2026-12-26`)
- Additive migration: `20261226120000_fuel_reference_module` (backup `fleetdb_pre_fuel.sql`, `2.9 MB`).
- Unit tests: `backend/src/fuel/fuel.spec.ts` (`4/4` tests; suite `8/8` files, `15/15` tests).
- Builds: `nest build` `0` errors, `oxlint` `0` warnings / `0` errors (`90` files), `eslint` `0` errors, `next build` `41/41` routes.
- Live E2E: `11/11` Playwright routes (`0` console errors, `0` HTTP `>=400`, `0` brand leaks), DetailDrawer + Sensor History drawer verified, CSV (`12,252B`), XLSX (`11,450B`), PDF (`45,111B`), cross-tenant isolation (`0` rows), WS invalid JWT closed `4401`.
