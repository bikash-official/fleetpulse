# Customer Device Onboarding Guide

Follow these 8 steps in FleetPulse **`/onboarding`**:
1. **Select Device Model** (e.g., Teltonika FMC130 4G for Australia).
2. **Enter IMEI & Serial Number** (15-digit IMEI printed on the box/label).
3. **Select or Add SIM Card** (choose an active SIM from `/sim-management`; carrier auto-detects).
4. **Configure APN & Reporting Interval** (auto-filled from carrier defaults; `30s` moving recommended).
5. **Assign to Vehicle** (binds tracker 1:1 with the vehicle registration).
6. **Review & Register** (writes `GpsDevice`, links SIM/vehicle, creates audit log entry).
7. **Download Installation Card PDF** (printable QR code, APN settings, server host/port, SMS commands, and SVG wiring diagram). Optionally schedule a technician.
8. **Verify Device Online** (polls `/api/onboarding/verify-device` until the first valid heartbeat & GPS fix arrives).


## Phase 8 Security & Hardware Notice
- Downloadable installation PDFs and QR codes **never** embed raw APN passwords. Retrieve passwords only via the audited reveal endpoint (`POST /api/sim/cards/:id/reveal-apn-password`).
- Verify exact **hardware variant** before installation (`FMC130-ME3` or `FMC130-MCIB0` for AU Band 28 — NOT `FMC130-ME1` and NOT 2G-only `FMB920`).
- SMS provisioning commands printed on cards are manufacturer references only — verify against installed firmware and never auto-send.
