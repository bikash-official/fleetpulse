# Adding a New GPS Device to FleetPulse

This guide walks through onboarding a new GPS tracker model into the live **Protocol Registry** (`/settings/device-integration`) with **zero database migrations** and **zero restarts** for models that reuse an existing decoded protocol.

> **Decoder Boundary Warning (Honest Capability Rule)**
> Adding a row in **Protocol Families** registers metadata for installer cards and catalogs only. It does **not** compile a packet parser.
> - **Decoded immediately:** `teltonika` (`:5027` native), `gt06` (`:5023` native), `jt808` (`:5015` native), `osmand` (`:5055` HTTP), and the 12 Traccar 6.18.1 bridge protocols enabled in `deploy/traccar.dev.xml`.
> - **Requires engineering work:** Any brand-new protocol displays the amber badge **`Registered — requires native decoder or Traccar bridge for live parsing`** until a native adapter is added in `backend/src/gateway/` or a Traccar bridge port is enabled.

---

## Walkthrough: Adding "Super Tracker X1 Lite" (JT/T 808 · Port 5015)

### Prerequisites
- Signed in as **`SUPER_ADMIN`** (`RESELLER` has read-only access to `/settings/device-integration`).
- Target protocol already has a live decoder (here, `jt808` — TCP port `5015` in `PROD`, `6015` in local `DEV`).

### Step 1 — Open Device Integration Settings
1. Navigate to **Settings → Device Integration** (`/settings/device-integration`).
2. Confirm the **Protocol Families** tab shows `jt808` with the green badge **Native decoder active**.

### Step 2 — Add the Device Model
1. Switch to the **Device Models** tab and click **Add Device Model**.
2. Fill in:
   - **Brand:** `Super Tracker`
   - **Model:** `X1 Lite`
   - **Order Code / SKU:** `ST-X1L-AU`
   - **Protocol:** `jt808 — JT/T 808 (Huabao / China Standard) (:5015)` (auto-sets `protocol` and `defaultPort = 5015`)
   - **Cellular:** `4G LTE Cat-M1 / NB2`
   - **Bands:** toggle `B1`, `B3`, `B5`, `B7`, `B8`, `B20`, `B28` (toggling `B28` checks **AU Band 28 (700 MHz) supported** automatically)
   - **Lifecycle Status:** `UNVERIFIED_ON_BENCH` (never mark `PILOT_CERTIFIED` before physical bench + road verification)
   - **Hardware Features:** check `GPS`, `Relay / DOUT1`, set `RS232 Ports = 1`, `Backup Battery = 200`, `Cable Harness = Single 12-pin harness`, uncheck `Camera / Snapshot`
   - **Verification Note:** `Walkthrough model on JT808 — pending raw hex capture on physical bench.`
   - **Source URL:** link to the manufacturer datasheet / wiki page
3. Under **wiringDiagram JSON**, click **Insert 5-pin template** (or paste the verified manufacturer harness array of `{ "wire", "color", "connectTo", "note" }` objects).
4. Click **Save Model**.

### Step 3 — Verify Propagation Across FleetPulse
1. **Wiring SVG Preview:** On the **Device Models** table row, click **View** under **SVG** to confirm `/api/onboarding/device-models/:id/wiring-diagram` renders every wire color and label.
2. **Compatibility Catalog:** Open `/device-compatibility` and filter by protocol `jt808` (or enable **AU Band 28 only**) — **Super Tracker X1 Lite** appears immediately with `gps.fleetpulse.com.au:5015 (TCP)`, `NATIVE`, `AU Band 28`, and `UNVERIFIED_ON_BENCH`.
3. **Pair Device Wizard:** Open `/pair-device`:
   - Enter a valid 15-digit IMEI (Step 1).
   - Select protocol `jt808` (Step 2) — the **Hardware Model** dropdown lists **Super Tracker X1 Lite · Band 28 (UNVERIFIED_ON_BENCH)** with `PROD Endpoint: gps.fleetpulse.com.au:5015 (TCP)` and `DEV Listener: localhost:6015 (TCP)`.
   - Skip SIM (Step 3), assign a vehicle (Step 4), and click **Confirm & Pair Device**.
   - On Step 5, download **Install Card PDF** (`/api/onboarding/devices/:deviceId/config-card`) to confirm it shows `gps.fleetpulse.com.au` and port `5015` plus the model's exact wiring pin table, and click **Wiring Diagram SVG** to confirm the field harness renders.

### Step 4 — Clean Up (Optional Test Cleanup)
To remove a walkthrough/test model, return to **Settings → Device Integration → Device Models**, click the trash button on **Super Tracker X1 Lite**, and confirm inside the deletion dialog.

---

## Adding an Endpoint Only (No New Code)
The **Ingestion Endpoints** tab updates PostgreSQL `ingestion_endpoints` immediately for installer cards and catalogs. Note that live TCP/UDP sockets bind at backend startup from environment variables (`GATEWAY_TELTONIKA_PORT`, `GATEWAY_GT06_PORT`, `GATEWAY_JT808_PORT`), so changing a live wire port still requires updating env configuration and restarting the gateway process.

---

## Hardware Reference: Naturelink NL01 vs NL02 (Verified from User Manuals v1.01)

| Capability | Naturelink NL01 | Naturelink NL02 |
| --- | --- | --- |
| RS232 Ports | **2** (`RS232-1`, `RS232-2`) | **1** (`RS232-RX`/`TX`) |
| RS485 / CANBUS | Yes (SKU variant) | No |
| Audio (`3.5mm`) | Yes (Cat-1 audio) | No |
| Camera / Snapshot | Yes | **No** (`camera: false` — *"Camera/snapshot not supported on NL02 (NL01 only)"*) |
| GNSS Antenna | External | Internal |
| Backup Battery | 500 mAh | 200 mAh |
| Ingress Rating | Standard | IP67 |
| Cable Harness | **14-pin AND 12-pin cables (26 pins)** | **Single extension harness (13 wire rows, 2× GND)** |
| Lifecycle Status | `UNVERIFIED_ON_BENCH` | `UNVERIFIED_ON_BENCH` |

## Teltonika Pinouts (Official Wiki Sources — `UNVERIFIED_ON_BENCH`)
All four models share Teltonika's 5-pin power/data color code (`Red` = VCC, `Black` = GND, `Yellow` = DIN1/IGN, `Grey` = AIN1 or multi-function input, `White` = DOUT1 open collector max 0.5A):
- **FMC920** (10–30V DC) — `https://wiki.teltonika-gps.com/view/FMC920`
- **FMM920** (10–30V DC, Cat-M1/NB-IoT) — `https://wiki.teltonika-gps.com/view/FMM920`
- **FTC961** (10–90V DC high-voltage, IP69K) — `https://wiki.teltonika-gps.com/view/FTC961`
- **FTM927** (10–30V DC, `Grey` = DIN2/AIN1/DGS multi-function) — `https://wiki.teltonika-gps.com/view/FTM927`
