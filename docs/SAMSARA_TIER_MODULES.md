# FleetPulse — Top-10 Enterprise Feature Suite

## Additive Migration (`20261226173000_samsara_tier_platform`)
- Pure additive (`0 DROP`, `11/11` migrations applied, `957` benchmark vehicles preserved).
- Extended models: `DashcamDevice` (`firmwareVersion`), `VideoEvent` (`driverId`, `coachingAssigned`), `Part` (`barcode`, `supplierId`, `lastOrderedAt`, `lastOrderQuantity`), `Vendor` (`paymentTerms`, `leadTimeDays`).
- New models (`21`): `CoachingSession`, `VideoStorage`, `WorkOrder`, `WorkOrderPart`, `PurchaseOrder`, `FuelCardMapping`, `CoachingProgram`, `CoachingAssignment`, `CoachingFeedback`, `Asset`, `AssetMovement`, `BLEBeacon`, `EmissionRecord`, `SustainabilityReport`, `ELDRecord`, `IFTARecord`, `HOSViolation`, `Yard`, `ParkingSpot`, `GateEvent`, `YardMove`.

## Modules, Routes & Honest Architecture Notes
| Phase | Backend Module | Frontend Page | Honest External Dependency / Note |
| --- | --- | --- | --- |
| 1 | `VideoTelematicsModule` (`/api/video/*`) | `/video-telematics` | Local heuristic + vendor webhook ingestion (`v1`); real computer vision requires NVIDIA Jetson edge AI or paid AI dashcam API; optional host `ffmpeg` for frame thumbnails |
| 2 | `RoutingModule` (`/api/routing/*`) | `/routes` | Adapter pattern supporting OSRM (default dev/self-hosted), Mapbox, Google Routes; graceful road-factor fallback (`×1.28`) when offline |
| 3 | `WorkOrdersModule` (`/api/work-orders/*`) | `/work-orders`, `/parts-inventory` | Full Kanban, parts stock deduction, reorder alerts, supplier POs |
| 4 | `FuelCardsModule` (`/api/fuel-cards/*`) | `/fuel-cards` | CSV preview/mapping/reconciliation for Ampol, BP, Caltex, Viva; WEX/Fuelman live API stubs |
| 5 | `CoachingModule` (`/api/coaching/*`) | `/coaching` | Programs, assignments, feedback loop, driver acknowledgement |
| 6 | `AssetTrackingModule` (`/api/assets/*`) | `/assets` | Trailers/generators/tools + BLE beacon scan ingestion |
| 7 | `EsgModule` (`/api/esg/*`) | `/sustainability` | AU NGA Scope 1 & 2 CO₂ factors, quarterly reports, CSV export |
| 8 | `PredictiveMaintenanceModule` (`/api/predictive-maintenance/*`) | `/maintenance` | Real pure-Node statistical z-score anomaly detection over `ObdReading`; v2 supervised ML needs 12+ months of labeled failure data |
| 9 | `EldModule` (`/api/eld/*`) | `/eld-logs` | US FMCSA 11h/14h/60h/8h rules + HOS violations + IFTA + CSV export |
| 10 | `YardManagementModule` (`/api/yards/*`) | `/yard-management` | Depot capacity, clickable parking/EV charging spots, gate logs |

## AU Commercial Launch GO/NO-GO & Revenue Projection (Illustrative)
| Tier / Add-on | Target Price (AUD / veh / mo, ex GST) | 100 Vehicles | 957 Vehicles (Pilot Scale) | 2,500 Vehicles |
| --- | --- | --- | --- | --- |
| Core GPS + Fuel + Compliance | A$22 | A$2,200/mo | A$21,054/mo | A$55,000/mo |
| + AI Video Telematics Add-on | +A$35 | +A$3,500/mo | +A$33,495/mo | +A$87,500/mo |
| + Maintenance / Assets / ESG Bundle | +A$15 | +A$1,500/mo | +A$14,355/mo | +A$37,500/mo |
| **Combined Blended ARPU** | **A$72/veh/mo** | **A$7,200/mo (A$86k ARR)** | **A$68,904/mo (A$827k ARR)** | **A$180,000/mo (A$2.16M ARR)** |

*(Illustrative pricing benchmarks only — actual conversion depends on hardware COGS, 1NCE/Telstra SIM costs, cloud hosting, and AI video vendor margins.)*
