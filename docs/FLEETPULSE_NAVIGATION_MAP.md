# FleetPulse — Target Navigation & Submenu Architecture Map

This document defines the canonical, permission-aware, hierarchical navigation structure (`A`–`AF`) to replace the current flat `Sidebar.tsx` (`5` primary links + `18` flat links under `MORE`).

**Architecture Rules:**
1. A single typed config (`fleet-platform/frontend/lib/navigation.ts`, planned in Phase 1) drives Desktop `Sidebar`, Mobile `BottomNav`, `MobileDrawer`, `CommandPalette (⌘K)`, `Breadcrumbs`, and module landing cards.
2. Clicking a module opens its landing page or expands its submenu; every submodule maps to a dedicated App Router route.
3. Existing routes are **reused** wherever they already serve the business function. No duplicate implementations with conflicting logic.
4. Navigation items declare `requiredRoles` / `featureFlag` / `tenantScope` (`platform | reseller | tenant`).

---

## Current vs. Target Sidebar Comparison

- **Current (`Sidebar.tsx`, 178 lines):** `5` primary links (`Dashboard`, `Tracking`, `Reports`, `Charts`, `Settings`) + `18` ungrouped links under `MORE`. Missing `/admin`, `/vehicles`, `/expenses`, `/trips`, `/parts`, `/vendors`, `/obd`, `/temperature`, `/sim`, `/shipments`, `/bulk`, and **all** Fuel sub-routes.
- **Target (`A`–`AF`):** Organized top-level domains with expandable submenus matching the exact structure below.

---

## Full Module & Submenu Route Map

### A. Dashboard (`phase: 2`)
| Submenu Item | Route | Action |
|---|---|---|
| Executive Dashboard | `/dashboard` | Reuse existing |
| Fleet Overview | `/dashboard/overview` | New nested |
| Fleet Health | `/dashboard/health` | New nested |
| Vehicle Status | `/dashboard/vehicle-status` | New nested |
| Device Health Overview | `/dashboard/device-health` | New nested (shared widget w/ `/devices/health`) |
| Recent Activities | `/dashboard/activities` | New nested |
| Alert Summary | `/dashboard/alerts` | New nested |
| Revenue Summary | `/dashboard/revenue` | New nested |
| My Dashboard | `/dashboard/my` | New nested |
| Custom Dashboard | `/dashboard/custom` | New nested |
| Dashboard Layout Settings | `/dashboard/layouts` | New nested |

### B. Live Tracking (`phase: 4`)
| Submenu Item | Route | Action |
|---|---|---|
| Live Tracking | `/tracking` | Reuse existing |
| All Vehicles / Running / Idle / Stopped / Inactive / No Data | `/tracking?status=ALL|RUNNING|IDLE|STOPPED|INACTIVE|NO_DATA` (or `/tracking/[status]`) | Reuse w/ URL filter state |
| SIM-Based Tracking | `/tracking/sim` | New nested (clearly labeled approximate cell accuracy) |
| GPS Tracker Tracking | `/tracking/gps` | New nested |
| Smartphone Tracking | `/tracking/smartphone` | New nested |
| Historical Playback | `/tracking/playback` | New nested |
| Route History | `/tracking/route-history` | New nested |
| Location History | `/tracking/location-history` | New nested |
| Tracking Groups | `/tracking/groups` | New nested |

### C. Vehicles / Object Management (`phase: 3`)
- Module landing: `/vehicles` (New — extracted from `settings/page.tsx`)
- Submenus: `/vehicles/new`, `/vehicles/[id]`, `/vehicles/groups`, `/vehicles/categories`, `/vehicles/assignments`, `/vehicles/device-assignments`, `/vehicles/sim-assignments`, `/vehicles/documents`, `/vehicles/status`, `/vehicles/bulk-import`, `/vehicles/bulk-update`, `/vehicles/history`, `/vehicles/archived`.

### D. Driver Management (`phase: 3`)
- Module landing: `/drivers` (Reuse existing as All Drivers or Driver Dashboard)
- Submenus: `/drivers/dashboard`, `/drivers/new`, `/drivers/[id]`, `/drivers/assignments`, `/drivers/attendance`, `/drivers/activity`, `/drivers/behaviour`, `/drivers/scores`, `/drivers/documents`, `/drivers/licence-expiry`, `/drivers/rfid`, `/drivers/sos`, `/drivers/reports`.

### E. Alert Management (`phase: 5`)
- Module landing: `/alerts` (Reuse existing)
- Submenus: `/alerts/live`, `/alerts/all`, `/alerts/priority/high`, `/alerts/priority/medium`, `/alerts/priority/low`, `/alerts/history`, `/alerts/rules`, `/alerts/rules/new`, `/alerts/recipients`, `/alerts/channels`, `/alerts/acknowledgements`, `/alerts/escalations`, `/alerts/resolved`, `/alerts/reports`, `/alerts/logs/email`, `/alerts/logs/push`.

### F. Master Management (`phase: 5 / 8 / 9`)
- Module landing: `/master` (New — extracted from `settings/page.tsx`)
- Submenus: `/master/announcements`, `/master/announcements/new`, `/master/announcements/history`, `/master/reminders`, `/master/reminders/new`, `/master/reminders/categories`, `/master/reminders/history`, `/master/rules`, `/master/rules/builder`, `/master/rules/history`, `/master/utilization`, `/master/utilization/reports`, `/master/expense-classification`, `/commands` (reuse Send Device Command), `/commands/history`.

### G. Address & Geofence (`phase: 5`)
- Module landing: `/geofences` (New alias/landing; keep `/settings/geofences` redirecting to `/geofences` for backwards compatibility)
- Submenus: `/addresses`, `/addresses/book`, `/addresses/new`, `/addresses/categories`, `/geofences/all`, `/geofences/new`, `/geofences/new?shape=CIRCLE`, `/geofences/new?shape=POLYGON`, `/geofences/groups`, `/geofences/assignments`, `/geofences/entries`, `/geofences/exits`, `/geofences/dwell-time`, `/geofences/alerts`.

### H. Device & SIM Management (`phase: 3`)
- Module landing: `/devices` (New)
- Existing reused: `/device-health` (mapped under `/devices/health`), `/commands` (`/devices/commands`)
- Submenus: `/devices/all`, `/devices/new`, `/devices/provisioning`, `/devices/models`, `/devices/brands`, `/devices/protocols`, `/devices/capabilities`, `/devices/health`, `/devices/errors`, `/devices/commands`, `/devices/command-logs`, `/sim`, `/sim/all`, `/sim/new`, `/sim/carriers`, `/sim/carrier-api`, `/sim/assignments`, `/sim/consent`, `/sim/requests`, `/sim/usage`, `/sim/errors`.

### I. Fuel Management — REFERENCE IMPLEMENTATION (`phase: 6`, Build First!)
```text
/fuel                    → Fuel Dashboard (reuse & upgrade existing /fuel page)
/fuel/records            → Fuel Records (full CRUD, filters, void, export, audit)
/fuel/refuelling         → Refuelling (full/partial tank, receipt upload, duplicate detect)
/fuel/consumption        → Fuel Consumption (measured sensor vs estimated distance/refill)
/fuel/sensors            → Fuel Sensor Readings (hardware readings, calibration, health)
/fuel/adjustments        → Fuel Adjustment (approval workflow, preserves raw reading)
/fuel/trends             → Fuel Trend (daily/weekly/monthly, cost & consumption charts)
/fuel/economy            → Fuel Economy (km/L, L/100km, cost/km rankings)
/fuel/alerts             → Fuel Alerts (potential anomalies — never labeled proven theft)
/fuel/reports            → Fuel Reports (transaction, refuelling, consumption, economy, adjustment, cost)
```

### K. EV Battery Management — BMS (`phase: 7`)
- Reuse `/bms` as BMS Dashboard; add sub-routes: `/bms/overview`, `/bms/soc`, `/bms/soh`, `/bms/voltage`, `/bms/current`, `/bms/cell-diff`, `/bms/thermal`, `/bms/charger`, `/bms/history`, `/bms/alerts`, `/bms/reports`.

### L. OBD & Engine Diagnostics (`phase: 7`)
- New module `/obd`: `/obd/rpm`, `/obd/engine-temp`, `/obd/battery-voltage`, `/obd/dtc`, `/obd/can`, `/obd/diagnostics`, `/obd/history`, `/obd/reports`.

### M. Temperature Management (`phase: 7`)
- New module `/temperature`: `/temperature/live`, `/temperature/sensors`, `/temperature/assignments`, `/temperature/history`, `/temperature/charts`, `/temperature/thresholds`, `/temperature/alerts`, `/temperature/reports`.

### N / O. Expense Management & Analytics (`phase: 9`)
- New `/expenses`: `/expenses/all`, `/expenses/new`, `/expenses/categories`, `/expenses/classification`, `/expenses/vehicles`, `/expenses/drivers`, `/expenses/maintenance`, `/expenses/fuel`, `/expenses/approvals`, `/expenses/history`, `/expenses/reports`.
- New `/expenses/analytics`: `distribution`, `by-vehicle`, `by-driver`, `by-branch`, `by-category`, `by-time`, `monthly`, `annual`.

### P. Trip Management (`phase: 8`)
- New `/trips`: `/trips/all`, `/trips/new`, `/trips/assignments`, `/trips/planned`, `/trips/completed`, `/trips/cancelled`, `/trips/history`, `/trips/playback`, `/trips/reports`, `/trips/expenses`, `/trips/drivers`.

### Q. Route Management (`phase: 8`)
- Reuse `/routes`; add `/routes/planned`, `/routes/new`, `/routes/optimize`, `/routes/stops`, `/routes/etas`, `/routes/dispatch`, `/routes/history`, `/routes/reports`.

### R. Maintenance Management (`phase: 9`)
- Reuse `/maintenance`; add `/maintenance/schedule`, `/maintenance/preventive`, `/maintenance/corrective`, `/maintenance/requests`, `/maintenance/history`, `/maintenance/reminders`, `/maintenance/predictions`, `/maintenance/downtime`, `/maintenance/reports`.

### S. Technical Management (`phase: 9`)
- New `/technicians`: `/technicians/all`, `/technicians/new`, `/technicians/[id]`, `/technicians/tasks`, `/technicians/tasks/new`, `/technicians/tasks/calendar`, `/technicians/tasks/history`, `/technicians/leave`, `/technicians/leave/approvals`, `/technicians/reports`.

### T. Billing Management (`phase: 10`)
- Reuse `/invoices` under `/billing/invoices`; add `/billing`, `/billing/plans`, `/billing/tariffs`, `/billing/plans/new`, `/billing/entitlements`, `/billing/subscriptions`, `/billing/reseller-pricing`, `/billing/payments`, `/billing/payment-history`, `/billing/failed-payments`, `/billing/renewals`, `/billing/expiring`, `/billing/change-plan`, `/billing/reports`.

### U. Parts & Vendors (`phase: 9`)
- New `/parts` (`master`, `new`, `[id]/edit`, `categories`, `stock`, `purchases`, `usage`).
- New `/vendors` (`all`, `new`, `[id]`, `overview`, `purchases`, `payments`, `reports`).

### V. Bulk Operations (`phase: 3 / 9`)
- New `/bulk` (`vehicles/import`, `vehicles/update`, `drivers/import`, `device-assignments`, `sim-assignments`, `users/import`, `history`, `errors`, `failed`, `exports`).

### W. Reports & Analytics (`phase: 11`)
- Reuse `/reports`, `/charts`, `/custom-reports`; organize `/reports/[category]`, `/reports/saved`, `/reports/scheduled`, `/reports/exports`.

### X. Cloud Download (`phase: 11`)
- Reuse `/cloud-download`; add `/cloud-download/new`, `/cloud-download/status/[state]`, `/cloud-download/saved-filters`, `/cloud-download/history`.

### Y. CRM & Support (`phase: 12`)
- Reuse `/crm`; add `/crm/open`, `/crm/closed`, `/crm/total`, `/crm/mine`, `/crm/new`, `/crm/assignments`, `/crm/categories`, `/crm/priorities`, `/crm/comments`, `/crm/sla`, `/crm/escalations`, `/crm/history`, `/crm/reports`.

### Z. Developer & Integrations (`phase: 15`)
- Reuse `/developer`; add `/developer/docs`, `/developer/api-keys`, `/developer/scopes`, `/developer/usage`, `/developer/webhooks`, `/developer/webhook-events`, `/developer/deliveries`, `/developer/integrations`, `/developer/integrations/status`, `/developer/sandbox`, `/developer/users`, `/developer/audit-logs`.

### AA. Documents & Compliance (`phase: 13`)
- Reuse `/documents`; add `/documents/vehicles`, `/documents/drivers`, `/documents/upload`, `/documents/categories`, `/documents/expiry`, `/documents/history`, `/documents/reports`.

### AB. Driver Safety — E-Log & DVIR (`phase: 13`)
- Reuse `/elog` (`logs`, `driving-hours`, `rest-hours`, `violations`, `unlock-requests`, `approvals`) & `/dvir` (`inspections`, `defects`, `reviews`, `history`).

### AC. Video Telematics (`phase: 14`)
- Reuse `/video`; add `/video/devices`, `/video/events`, `/video/review`, `/video/downloads`, `/video/health`, `/video/ai-integration`, `/video/reports`.

### AD. Shipments & Customer Portal (`phase: 14`)
- New admin `/shipments` (`customers`, `all`, `planned`, `tracking`, `assignments`, `status`, `epod`, `signatures`, `photos`, `portal-users`).
- Standalone `fleet-platform/customer-portal/` (`:3002`): `/login`, `/shipments`, `/shipment/[id]`, `/profile`.

### AE. Administration & Settings (`phase: 2 / 16`)
- Refactor `app/settings/page.tsx` (`2,173` lines) into nested `/settings/*` routes:
  - `/settings/general/*` (company, branches, users, subusers, roles, permissions, security, sessions)
  - `/settings/customisation/*` (logo, colors, app name, domain, email branding, white-label)
  - `/settings/application/*` (default app, standard, premium, entitlements, terms -> reuse `/terms`)
  - `/settings/notifications/*` (email, sms, push, in-app, preferences)
  - `/settings/technical/*` (device config, provider config, api config, system logs, audit logs)
  - `/settings/regional/*` (country, timezone, language, currency, units, tax)

### AF. Super Admin (`phase: 16`)
- Reuse `/admin`; add `/admin/tenants`, `/admin/resellers`, `/admin/direct-customers`, `/admin/customers/[id]`, `/admin/subscriptions`, `/admin/usage/devices`, `/admin/usage/sim`, `/admin/usage/providers`, `/admin/billing`, `/admin/revenue`, `/admin/mrr`, `/admin/failed-payments`, `/admin/health`, `/admin/logs`, `/admin/security-events`, `/admin/api-usage`, `/admin/entitlements`, `/admin/config`.
