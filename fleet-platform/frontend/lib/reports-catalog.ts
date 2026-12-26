export interface ReportCatalogItem {
  slug: string;
  name: string;
  live: boolean;
  description: string;
}

export interface ReportCategoryDef {
  id: string;
  name: string;
  items: ReportCatalogItem[];
}

function stub(slug: string, name: string, description: string): ReportCatalogItem {
  return { slug, name, live: false, description };
}

function live(slug: string, name: string, description: string): ReportCatalogItem {
  return { slug, name, live: true, description };
}

/**
 * Exact 17-category FleetPulse report catalog matching backend LIVE_REPORT_TITLES:
 * Activity (22), Geofence (7), Sensor (7), Alerts (5), Reminders (2), Expense (5),
 * Fuel (22), RPM (2), Temperature (7), Driver (7), OBD (6), Trip (1), Billing (3),
 * Logs (9), Technical (3), Documents (2), E-Log (8).
 */
export const REPORT_CATEGORIES: ReportCategoryDef[] = [
  {
    id: "activity",
    name: "Activity & Inactivity",
    items: [
      live("total-activity", "Total Activity", "Fleet-wide running, idle, stopped hours, distance, and alerts."),
      live("travel", "Travel", "Active travel distance, average/peak speed, and duration per vehicle."),
      live("travel-history", "Travel History", "Chronological journey breadcrumbs and hub transfers."),
      live("trip", "Trip", "Origin-to-destination trip breakdown with timestamps and mileage."),
      live("stoppage", "Stoppage", "Stopped vehicles, immobilizer status, and dwell coordinates."),
      live("idling", "Idling", "Engine-on zero-speed idling events and estimated fuel burn."),
      live("inactive", "Inactive", "Offline devices categorized by >7d, >30d, and >90d thresholds."),
      live("object-status", "Object Status", "Complete status matrix across all tenant fleet objects."),
      live("device-distance", "Device Distance", "Per-IMEI GPS distance calculated from position telemetry."),
      live("device-work-hour", "Device Work Hour", "Device uptime and active ignition run-time."),
      live("speed-vs-distance", "Speed vs Distance", "Peak and average corridor speed correlated with distance."),
      live("vehicle-location", "Vehicle Location", "Current Sydney coordinates, heading, speed, and hub."),
      live("overspeed-summary", "Overspeed Summary", "Vehicles exceeding corridor speed thresholds and event counts."),
      live("work-hour-summary", "Work Hour Summary", "Engine-on vs. productive vs. idle hours per vehicle."),
      live("utilization-report", "Utilization", "Branch-level availability and active fleet utilization percentages."),
      live("live-metrics", "Live Metrics", "Snapshot of real-time speed, ignition, and device health."),
      live("vehicle-battery-status", "Vehicle Battery Status", "Backup battery % and external voltage health."),
      live("ignition-analysis", "Ignition", "Ignition ON/OFF transition timeline per vehicle."),
      live("immobilized", "Immobilized", "Active remote starter-relay immobilized objects."),
      stub("night-driving", "Night Driving", "After-hours movement outside standard dispatch shifts."),
      stub("route-deviation", "Route Deviation", "Corridor adherence exceptions against planned routes."),
      stub("weekly-fleet-digest", "Weekly Fleet Digest", "Executive multi-day comparative utilization rollup."),
    ],
  },
  {
    id: "geofence",
    name: "Geofence",
    items: [
      live("geofence-summary", "Geofence Visit Summary", "Aggregate visits and transitions per Sydney geofence."),
      live("parking-duration", "Parking Location", "Long-term yard parking duration and coordinates."),
      live("address-visit-log", "Address", "Saved depot and customer site address directory."),
      stub("geofence-in-out", "Geofence Entry & Exit", "Timestamped boundary crossing audit log."),
      stub("geofence-dwell", "Geofence Dwell Time", "Time spent inside depot and port zones."),
      live("geofence-to-geofence", "Geofence to Geofence Trip", "Point-to-point transit times between hubs."),
      live("pu-return", "PU Return (Pickup-Return)", "Same-hub pickup-and-return pairs within SLA window."),
      stub("zone-occupancy", "Zone Occupancy", "Concurrent vehicle count inside each yard perimeter."),
    ],
  },
  {
    id: "sensor",
    name: "Sensor",
    items: [
      live("analog-sensor", "Analog Data", "Voltage and analog channel telemetry log."),
      live("rfid-data", "RFID Data", "Driver cabin RFID badge check-in and check-out scans."),
      live("digital-io-log", "Digital Ports", "Ignition and relay digital I/O port status matrix."),
      stub("door-sensor", "Door Open/Close Log", "Cargo bay door state changes with coordinates."),
      live("ac-status", "AC / Refrigeration Status", "Auxiliary cooling compressor run-time & AC misuse (>10m ign-off)."),
      live("ac-misuse", "AC Misuse Log", "Air conditioner running while ignition is OFF for >10 minutes."),
      stub("pto-activity", "PTO / Hydraulics Activity", "Power take-off engagement cycles and duration."),
      live("load-weight", "Axle & Load Weight", "Payload weight compliance readings & overload alerts."),
    ],
  },
  {
    id: "alerts",
    name: "Alerts",
    items: [
      live("alert-summary", "Alert Summary", "Breakdown of triggered alerts by priority and rule."),
      live("alert-detail-log", "Alert Detail Log", "Chronological list of all fleet rule notifications."),
      live("sos-panic", "SOS / Panic Button Log", "Emergency driver distress events and response times."),
      stub("battery-tamper", "Power Cut & Tamper Alerts", "Main battery disconnect and device tamper alerts."),
      stub("immobilizer-audit", "Immobilizer Command Audit", "Remote engine stop/resume execution history."),
    ],
  },
  {
    id: "reminders",
    name: "Reminders",
    items: [
      live("maintenance-due", "Maintenance Due Schedule", "Upcoming odometer and date-based service reminders."),
      stub("compliance-reminder", "Compliance Reminder History", "Acknowledged service reminder audit trail."),
    ],
  },
  {
    id: "expense",
    name: "Expense",
    items: [
      live("expense-summary", "Expense Summary", "Total fleet spend grouped by expense classification."),
      live("budget-variance", "Budget vs. Actual", "Monthly operational spend against branch budgets."),
      stub("cost-per-km", "Cost per Kilometer", "Operating cost efficiency per vehicle and branch."),
      stub("maintenance-spend", "Maintenance Spend Log", "Workshop invoices and parts cost history."),
      stub("toll-expenditure", "Toll Corridor Expenditure", "Motorway toll cost rollup by vehicle."),
    ],
  },
  {
    id: "fuel",
    name: "Fuel",
    items: [
      live("fuel-summary", "Fuel", "Complete fuel ledger across non-EV fleet vehicles."),
      live("fuel-trend", "Fuel Trend", "Time-series refill and consumption trend."),
      live("fuel-economy-rank", "Fuel Economy", "Fuel efficiency ranking in L/100km."),
      live("fuel-consumption", "Fuel Consumption", "Consumption readings by source (CAN / Analog / Manual)."),
      live("trip-fuel-cost", "Trip Fuel Cost", "Estimated fuel cost per journey in AUD."),
      live("fuel-dashboard", "Fuel Dashboard", "Aggregate refill volumes and spend summary."),
      stub("fuel-fill", "Fuel Refill Log", "Detected tank refills with volume and location."),
      stub("fuel-drain", "Fuel Drain / Theft Alerts", "Sudden tank level drops indicating potential siphoning."),
      stub("fuel-level-chart", "Fuel Level Timeline", "Continuous tank percentage trace over time."),
      stub("idle-fuel-loss", "Idle Fuel Loss", "Fuel wasted during stationary engine idling."),
      live("can-fuel-used", "CAN-Bus & Digital Port Fuel", "ECU-reported fuel burn, fuel rate, and analog port fallback."),
      live("fuel-shift-economy", "Fuel Shift-wise Economy", "Shift-bucketed fuel economy (Morning 06-14, Evening 14-22, Night 22-06)."),
      stub("fuel-card-reconcile", "Fuel Card Reconciliation", "Pump receipts matched against GPS tank sensor volume."),
      stub("co2-emissions", "CO2 Emissions Estimate", "Carbon footprint estimation from diesel/petrol usage."),
      stub("adblue-level", "AdBlue / DEF Level", "Diesel exhaust fluid tank monitoring."),
      stub("tank-calibration", "Tank Calibration Audit", "Sensor voltage-to-litre calibration check."),
      stub("fuel-cost-branch", "Fuel Cost by Branch", "Branch-level diesel and petrol expenditure."),
      stub("fuel-cost-driver", "Fuel Cost by Driver", "Driver fuel efficiency comparison."),
      stub("refill-frequency", "Refill Frequency", "Average days and km between tank refills."),
      stub("unauthorized-refill", "Off-Route Refills", "Fuel card purchases away from vehicle GPS fix."),
      stub("reserve-tank-alerts", "Low Fuel Reserve Log", "Instances of vehicles operating below 15% tank."),
      stub("dual-tank-balance", "Dual Tank Balance", "Primary vs. secondary heavy-truck tank levels."),
      stub("reefer-fuel", "Refrigeration Unit Fuel", "Auxiliary trailer reefer fuel burn."),
    ],
  },
  {
    id: "rpm",
    name: "RPM",
    items: [
      live("rpm-summary", "RPM Status", "Engine RPM telemetry snapshots from OBD-II."),
      stub("over-rev-events", "Over-Revving Events", "High-RPM threshold violations by driver and vehicle."),
    ],
  },
  {
    id: "temperature",
    name: "Temperature",
    items: [
      live("temp-summary", "Temperature Status", "Cold-chain probe readings and excursions."),
      live("temp-timeline", "Temperature Dashboard", "Multi-probe refrigeration monitoring rollup."),
      stub("temp-excursions", "Temperature Excursion Log", "Duration outside approved cold-chain thresholds."),
      stub("humidity-summary", "Humidity & Ambient Log", "Cargo compartment relative humidity audit."),
      stub("haccp-compliance", "HACCP Cold-Chain Certificate", "Compliance-ready delivery temperature report."),
      stub("reefer-defrost", "Defrost Cycle Log", "Scheduled defrost events vs. real excursions."),
      stub("probe-connectivity", "Sensor Battery & Signal", "BLE temperature probe link uptime."),
    ],
  },
  {
    id: "driver-behavior",
    name: "Driver Behavior",
    items: [
      live("driver-scorecard", "Driver Performance", "Weighted safety scorecards across all drivers."),
      live("rag-score", "RAG Score", "Red / Amber / Green driver risk classification."),
      live("driver-work-hour", "Driver Work Hour", "Cumulative driving and on-duty hours per driver."),
      live("perfection-score", "Perfection Score", "Composite 100 - (harshBrake×2 + overspeed×3 + idlingMin/10)."),
      stub("harsh-acceleration", "Harsh Acceleration Log", "Rapid acceleration g-force events."),
      stub("harsh-braking", "Harsh Braking Log", "Sudden braking incidents with map coordinates."),
      stub("harsh-cornering", "Harsh Cornering Log", "Excessive lateral g-force turn events."),
      stub("green-driving", "Eco / Green Driving Index", "Combined idle, speed, and braking efficiency."),
    ],
  },
  {
    id: "obd",
    name: "OBD",
    items: [
      live("dtc-fault-codes", "OBD Health", "Active OBD-II / J1939 diagnostic trouble codes."),
      live("coolant-temp", "Engine Temperature", "Coolant and engine block temperature telemetry."),
      live("battery-voltage", "Battery Voltage", "Cranking and charging voltage health logs."),
      stub("odometer-can", "True CAN Odometer", "ECU-verified odometer readings across fleet."),
      stub("mil-status", "Check Engine (MIL) Status", "Vehicles with illuminated malfunction lamps."),
      stub("service-interval", "OBD Service Interval", "Remaining km until next OEM engine service."),
    ],
  },
  {
    id: "trip-classification",
    name: "Trip Classification",
    items: [
      live("business-private-trips", "Business vs. Private Trips", "FBT-ready classification of commercial and personal travel."),
    ],
  },
  {
    id: "billing",
    name: "Billing",
    items: [
      live("invoice-ledger", "Payment Details", "AU GST (10%) tax invoices and payment ledger."),
      live("compliance-expiry", "Object Expiry Log", "Vehicles and drivers with upcoming document expiry."),
      stub("sim-data-usage", "SIM Data Consumption", "Monthly cellular telemetry megabyte usage."),
    ],
  },
  {
    id: "system-logs",
    name: "System Logs",
    items: [
      live("user-login-audit", "User Access", "Portal WEB vs. MOBILE login timestamps and IP history."),
      live("device-health-matrix", "Device Log", "Hardware error code diagnostics log."),
      live("command-dispatch-log", "Send Command Log", "Immutable audit trail of remote engine commands."),
      live("device-communication", "Device Communication", "Online/offline communication heartbeat audit."),
      stub("role-changes", "Permission & Role Changes", "Audit trail of RBAC updates."),
      stub("object-edits", "Vehicle Configuration Audit", "History of vehicle and IMEI edits."),
      stub("geofence-audit", "Geofence Modification Log", "Created, edited, and archived geofence zones."),
      stub("api-access-log", "Developer API Access Log", "REST API token usage and rate limits."),
      stub("webhook-delivery", "Webhook Delivery Log", "Outbound telemetry webhook status codes."),
    ],
  },
  {
    id: "technical",
    name: "Technical",
    items: [
      stub("device-firmware", "Device Health & Firmware", "GPS fix accuracy, satellite count, and firmware version."),
      stub("technician-jobs", "Technician Job Completion", "Installation and repair SLA performance."),
      stub("signal-strength", "GSM / LTE Signal Strength", "Cellular RSSI coverage across Sydney corridors."),
    ],
  },
  {
    id: "documents",
    name: "Documents",
    items: [
      live("vehicle-certificates", "Object Document Status", "Registration, insurance, and roadworthy expiry status."),
      live("driver-license-vault", "Driver Document Status", "Heavy vehicle licenses and medical certificate status."),
    ],
  },
  {
    id: "e-log",
    name: "E-Log",
    items: [
      live("nhvr-work-diary", "E-Log Status", "NHVR electronic work diary compliance overview."),
      live("hos-violations", "Violation Summary", "Auto-detected 12h drive / 14h work / 8h rest breaches."),
      live("log-unlock-summary", "Log Unlock Summary", "Driver amendment & supervisor unlock approvals."),
      live("elog-chart-cycle", "E-Log Chart Cycle", "24h / 7d / 28d fatigue cycle rollup."),
      stub("unassigned-drive-time", "Unassigned Driving Time", "Movement recorded without an authenticated driver."),
      stub("pre-start-checklist", "Pre-Start Inspection Log", "Daily driver walk-around vehicle defect reports."),
      stub("shift-handover", "Shift Handover Log", "Multi-driver vehicle handover signatures."),
      stub("fatigue-breach-risk", "Fatigue Breach Forecast", "Drivers approaching weekly work-hour caps."),
    ],
  },
];
