# Pilot Fleet Onboarding Guide (957-Device Australian Fleet)

## Step 1 — Tenant & Compliance Setup
1. Sign up at `/register` with company legal name, valid **ABN** (mod-89 validated), and GST-registered flag.
2. Upload company logo and brand color under **Settings → Profile / Customisation**.
3. Accept versioned **Terms & Privacy** (`/terms`, `v2.0-au-2026`). Confirm AU Privacy Act 1988 driver consent workflow.

## Step 2 — Bulk CSV Import of 957 Vehicles
1. Open **Settings → Bulk Action** and download the sample CSV template.
2. Populate columns: `registrationNumber,name,companyName,branchName,make,model,imei`.
3. Upload CSV (`POST /api/vehicles/bulk/upload` via multer). Preview parsed rows, confirm zero duplicate IMEIs, then commit.
4. For newly wired FMB920 trackers, run **Add Device** wizard to sync IMEIs with the telemetry engine and print each vehicle's **Device Configuration Card**.

## Step 3 — Branch Geofences (Sydney Example Hubs)
Create circles (300m–800m radius) or polygons under **Settings → Address & Geofence**:
- Port Botany Container Park, Sydney Airport Freight Terminal, Western Sydney Depot, Bankstown, Blacktown, Liverpool, Ryde, Penrith.

## Step 4 — Alert Rules & Scheduled Reports
1. Under **Settings → General → Alert Rules**, enable `OVERSPEED` (100 km/h), `POWER_CUT`, `TOW`, `ELOCK_FORCED_OPEN`, `SOS`, and `IDLE` (>15 min). Click **Test Send** to confirm SES/Twilio receipts.
2. Under **Settings → Master → Schedule Report**, configure a **Daily 07:00** PDF executive digest and click **Force Run** once to verify receipt.

## Step 5 — 5-Minute Operator Training Video Script
- **0:00–0:45** Dashboard tour: `957` benchmark, `81.19%` availability, multi-dashboard layouts (`Overview 15` / custom drag-reorder).
- **0:45–2:00** Live Tracking: Company→Branch→Vehicle tree, status bar (`144/22/611/173/7`), search, map clusters, EV BMS/Fuel/OBD drawer.
- **2:00–3:15** Alerts & Remote Commands: High/Medium/Low triage, red SOS banner, safe confirmed immobilizer (`D002`) & E-Lock toggle.
- **3:15–4:15** Reports & NHVR E-Log: Running live reports (`geofence-to-geofence`, `fuel-shift-economy`, `perfection-score`), PDF/XLSX/CSV export, Fuel Event correction.
- **4:15–5:00** Driver Mobile App: RFID check-in, long-press SOS, 24h fatigue cycle.
