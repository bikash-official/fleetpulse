# FleetPulse — JT/T 808 Native Adapter & Naturelink NL01 / NL02 Status

**Updated:** 2026-12-27 | **Adapter:** `backend/src/gateway/protocols/jt808/jt808.adapter.ts`

## 1. Native JT/T 808-2013 & 2019 Adapter (`PORT 5015 PROD / 6015 DEV`)

FleetPulse implements a native binary TCP adapter for standard **JT/T 808** terminals (used widely across Chinese fleet hardware ecosystems such as Huabao, Kingwo, SeeWorld, and compatible terminals):

- **Framing:** `0x7e…0x7e` delimiters, stray-byte discarding, partial TCP chunk buffering, consecutive delimiter realignment.
- **Escaping:** `0x7d 0x01` ↔ `0x7d`, `0x7d 0x02` ↔ `0x7e` (invalid sequences dropped cleanly).
- **Checksum:** Single-byte XOR over unescaped header + body.
- **Headers:** Supports both JT/T 808-2013 (12-byte header, 6-byte BCD) and JT/T 808-2019 (17-byte header, 10-byte BCD via `bodyProps & 0x4000`).
- **Messages & ACKs:**
  - `0x0100` Terminal Registration → `LOGIN` + `0x8100` response (`result=0`, authCode `FP01`).
  - `0x0102` Terminal Authentication → `LOGIN` + `0x8001` ACK.
  - `0x0002` Heartbeat → `HEARTBEAT` (no fake GPS fix) + `0x8001` ACK.
  - `0x0001` Terminal General Response → `HEARTBEAT` refresh.
  - `0x0200` Location Report → S/W signs, altitude, `0.1 km/h` speed, heading, **UTC+8 → UTC timestamp normalization**, alarm labels (`SOS`, `OVERSPEED`, `FATIGUE`, `LOW_POWER`, `POWER_CUT`, `COLLISION`, `ROLLOVER`), TLV extensions (`0x01` mileage, `0x02` fuel, `0x03` tachograph speed, `0x30` GSM, `0x31` satellites) + `0x8001` ACK.
  - `0x0212` Extended Alarm Report → embedded `0x0200` location block when `>= 28` bytes; short event-only frames emit `ALARM` with `gpsValid: false` (no fake coordinates) + `0x8001` ACK.
- **Verification:** `backend/src/gateway/protocols/jt808/jt808.spec.ts` (`7/7` tests including full TCP loopback split-chunk & malformed-byte resilience).

## 2. Naturelink `NL01` vs `NL02` — Verified Hardware Differences (Manuals v1.01, Mar 12, 2025)

| Spec / Interface | Naturelink `NL01` | Naturelink `NL02` |
|---|---|---|
| Lifecycle Status | **`UNVERIFIED_ON_BENCH`** | **`UNVERIFIED_ON_BENCH`** |
| Protocol Status | **`PENDING_PROTOCOL_CONFIRMATION`** | **`PENDING_PROTOCOL_CONFIRMATION`** |
| RS232 Ports | **2× RS232** (`RS232-1` default RFID; `RS232-2` default ultrasonic fuel) | **1× RS232** (default RFID) |
| RS485 / CANBUS | **Yes** (Pin 11 `RS485-A/CANL`, Pin 12 `RS485-B/CANH`; SKU variant) | **No** |
| GNSS Antenna | **External** (`-167dBm` tracking) | **Internal** (`-162dBm` tracking) |
| 3.5mm Audio (Mic/Speaker) | **Yes** (Cat-1 audio port) | **No** |
| Camera Snapshot | **Yes** | **No** |
| Digital Inputs / Outputs | `4` DIN (up to `7`), `2` DOUT (up to `7`), `2` AIN (`0–30V`) | `3` DIN (up to `6`), `1` DOUT (up to `2`), `2` AIN (`0–30V`) |
| 1-Wire & BLE | `1-Wire` (temp/iButton), `BLE 5.0` | `1-Wire` (max `8` temp or iButton), `BLE 5.0` |
| Backup Battery / Enclosure | `3.7V 500mAh`, `99×66×19mm`, `103g` | `3.7V 200mAh`, `80×44×14mm`, `133g`, `IP67` |
| Cellular Band 28 (SKU) | EU (Cat-1), LA (Cat-1), Global (Cat-M1/NB2) all list `B28` (RCM unverified) | EU (Cat-1), LA (Cat-1), Global (Cat-M1/NB2) all list `B28` (RCM unverified) |
| Seeded Wiring Rows | **18 rows** (`NATURELINK_NL01_WIRING`) | **12 rows** (`NATURELINK_NL02_WIRING`) |

## 3. CRITICAL HONESTY NOTE — `PENDING_PROTOCOL_CONFIRMATION`

Both Naturelink manuals (`v1.01`, Mar 12, 2025) explicitly state *"SMS Configuration (please refer to Naturelink Protocol)"* and **do not** document JT/T 808 framing, checksum, or a fixed TCP port. **JT/T 808 (`5015`/`6015`) is assumed based on third-party Traccar integration reports only**, pending:

1. Official **Naturelink Communication Protocol PDF** from `info@naturelinktech.com`.
2. **Raw TCP hex capture** from one physical `NL01` or `NL02` unit (login, heartbeat, location, alarm, ACK).
3. Australian **RCM certification** and Telstra `telstra.m2m` IPv6 Single-Stack confirmation.
