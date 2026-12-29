# FleetPulse — Test A Execution Runbook: Naturelink NL02 (Global Cat-M1 / NB2)

**Hardware:** Naturelink **NL02** GNSS Tracker — Global **Cat-M1 / Cat-NB2** (includes **Band 28**; LTE-FDD B1/B2/B3/B4/B5/B8/B12/B13/B14/B18/B19/B20/B25/B26/B27[M1]/B28/B66/B71[NB2]/B85; EGPRS B2/B3/B5/B8)
**SIM / APN:** **Telstra IoT** Nano SIM — APN: `telstra.iot` *(verify IPv4/IPv4v6 context with Telstra — see §2.1 below)*
**Source Manual:** *Naturelink User Manual — Application Model: NL02 GNSS Tracker, Version 1.01 (March 12, 2025)*
**Ingestion Path:** Local TCP tunnel (`ngrok tcp 6015`) -> Local FleetPulse NestJS JT/T 808 listener (`:6015`) -> `fleetdb` (`:5432`) -> Local UI (`http://localhost:3000`)

> **Bench Verification Status:** NL02 is currently **`UNVERIFIED_ON_BENCH`** / `PENDING_PROTOCOL_CONFIRMATION`. Test A is specifically intended to prove whether this physical NL02 firmware emits standard **JT/T 808 (`0x7e…0x7e`)** frames or requires a dedicated Naturelink protocol adapter.
>
> **Architecture Reminder:** Vercel + Supabase alone **cannot** receive raw TCP GPS packets. Keep the local FleetPulse backend running with `GATEWAY_ENABLED=true` and `ngrok tcp 6015` active during Test A.

---

## 0. Pre-Flight Checklist (Before Powering On)

1. Confirm Docker services (`fleetpulse-postgres`, `fleetpulse-redis`) are running.
2. Start the FleetPulse backend on the active branch (`chore/two-persona-pair-device-local` or current test branch) and log output so you can grep handshakes:

```powershell
Set-Location C:\Users\yadav\Downloads\TrackingSoftware\backend
$env:GATEWAY_ENABLED = 'true'
$env:GATEWAY_JT808_PORT = '6015'
$env:PORT = '3011'
node --env-file=.env dist/main.js 2>&1 | Tee-Object -FilePath .\nl02-test-a.log
```

Confirm startup prints:
```text
FleetPulse native jt808 TCP gateway listening on :6015
```

3. Pair the physical NL02's exact **15-digit IMEI** in FleetPulse **before** connecting it:
   - Log in at `http://localhost:3000/login` as **Owner / Platform Admin** (`super@fleetpulse.com.au`).
   - Open **Vehicles & Assets → Pair Device** (`/pair-device`).
   - Create or select a test vehicle, choose protocol **`jt808`**, model **Naturelink NL02**, and enter the tracker's 15-digit IMEI from the device label.
   - *(Unregistered IMEIs are rejected by `GatewayService` and increment `authFailures`.)*

4. Start `ngrok` in a second PowerShell window *(install once via `winget install Ngrok.Ngrok` if not installed)*:

```powershell
ngrok config add-authtoken <YOUR_NGROK_AUTHTOKEN>
ngrok tcp 6015
```

Record the **exact** forwarding output shown on screen, for example:
```text
Forwarding   tcp://0.tcp.ngrok.io:17429 -> localhost:6015
```

- **Host:** `0.tcp.ngrok.io`
- **Port:** `17429` *(example only — use your actual live port)*
- **Ephemeral warning:** Free `ngrok` changes host and/or port **every time ngrok restarts**. Re-apply §2.2 whenever ngrok restarts.

---

## 1. Exact Physical Wiring — Naturelink NL02 (§3.3, §4.1, §4.2, §5.4)

The NL02 uses a **single extension I/O harness** (1 m cable, **13 wire rows** including **2 separate Black `GND` wires**). Open the enclosure with a **hex wrench** (§5.1–§5.2), insert the **Nano SIM** (§5.3), close carefully to preserve IP67 seal, and attach the extension cable (§5.4).

### 1.1 Minimum Safe Bench Test Wiring (Test A)

| Wire Color | Pin Label | Bench Connection | Notes |
| --- | --- | --- | --- |
| **Red** | `VCC` | **+12V DC** bench supply (fused `1A`–`5A`) | Device supports **10–90V DC / 1A** (§4.1, §4.2). Typical draw: `60 mA` @ 12V working, `8.5 mA` @ 12V sleep. |
| **Black** *(GND #1)* | `GND` | **0V / Negative (`-`)** of bench supply | Required reference ground. |
| **Grey** *(optional on bench)* | `DIN2` | Tie to **+12V** to simulate **Ignition ON (`ACC ON`)** | Default **ACC detection** wire (§3.3). Keeps device awake instead of entering Smart Sleep (§5.6.1.2). Input threshold: `2.5V` (§4.2). |

*Keep all unused harness wires insulated (heat-shrink / tape) during bench testing so nothing shorts to `+12V` or `GND`.*

### 1.2 Complete NL02 Harness Pinout (Manual §3.3, Page 7)

| # | Wire Color | Definition | Configurable | Application | Manual Remarks |
| ---: | --- | --- | --- | --- | --- |
| 1 | **Red** | `VCC` | N/A | Power | Constant 10–90V DC (fused) |
| 2 | **Black** | `GND` | N/A | Ground | Negative / chassis ground (#1) |
| 3 | **Green** | `1 Wire` | Yes (`DIN6` or `DOUT2`) | Temperature sensor / iButton / Door sensor / Buzzer | Up to 8 temp sensors (§5.6.3.7) |
| 4 | **Yellow** | `DOUT1` | N/A | Buzzer / Relay / LED Light | Open-collector `0.1–0.5A` max (§4.2) |
| 5 | **Blue** | `AIN1` | Yes (`DIN4`) | Fuel sensor / Door sensor | Analog `0–30V` (`100 kΩ`) |
| 6 | **Orange** | `AIN2` | Yes (`DIN5`) | Fuel sensor / Door sensor | Analog `0–30V` (`100 kΩ`) |
| 7 | **White** | `DIN1` | Yes (`AIN3`) | ACC / Door / SOS button | Default: negative trigger |
| 8 | **Grey** | `DIN2` | Yes (`AIN4`) | ACC / Door / SOS button | **Default: ACC detection** |
| 9 | **Brown** | `DIN3` | N/A | ACC / Door / SOS / Rotation sensor | Default: negative trigger |
| 10 | **Black** | `GND` | N/A | Ground | Second Black GND wire (#2) |
| 11 | **Black-white** | `RS232-RX` | N/A | RS232 data line | RFID reader / ultrasonic fuel sensor |
| 12 | **Purple** | `RS232-TX` | N/A | RS232 data line | RFID reader / ultrasonic fuel sensor |
| 13 | **Pink** | `5V` | N/A | 5V Power Supply output | `< 500 mA` max load |

> **NL02 vs NL01:** NL02 has an **internal** GNSS antenna, **internal** LTE antenna, **3.7V 200 mAh** backup battery, **IP67** rating, **no** camera/snapshot support (§5.6.6.2), **no** 3.5mm audio port, and **no** RS485/CANBUS.

---

## 2. Naturelink Configuration Tool (NCT) Step-by-Step Setup (§5.1–§5.6)

### 2.1 Prerequisites & Telstra IoT APN Check
- **Tools (§5.1):** Hex wrench, **data-capable** Micro-USB cable (charge-only cables will fail — see §6.3), Nano SIM (**PIN lock disabled**), NCT desktop software + USB driver from Naturelink.
- **Telstra IoT IPv4/IPv6 check:** `ngrok tcp 6015` exposes a public **IPv4** TCP address (`0.tcp.ngrok.io:<PORT>`). Confirm with Telstra / your SIM portal that **`telstra.iot`** provides an **IPv4** or **IPv4v6 dual-stack** PDP context on this SIM. *(If the SIM is IPv6-only Single-Stack, it cannot reach an IPv4-only ngrok endpoint without NAT64/DNS64 or a dual-stack AWS NLB.)*

### 2.2 Step-by-Step NCT Configuration

1. **Connect via USB & Authenticate (§5.6.1.1, p. 14):**
   - Plug the NL02 into your PC using the data-capable Micro-USB cable (with 12V bench power connected so the modem is awake).
   - Launch **NCT** and connect using the default device password: **`0000`** *(change after Test A)*.
   - Confirm time zone matches PC time (or explicitly set UTC / Australia/Sydney).

2. **Set Sleep Mode for Bench Test (§5.6.1.2, p. 14):**
   - Default is **`Smart sleep`** (sleeps when `ACC` is OFF, no vibration, and external supply `< 11.4V`).
   - For Test A on the bench, temporarily select **`No sleep`** (or tie **Grey `DIN2`** to `+12V`) so the tracker keeps transmitting continuously. *(Revert to `Smart sleep` before vehicle installation.)*

3. **Set Server Host, Port & Protocol (§5.6.2.1 *Server setting*, p. 16):**
   - **Server 1 IP / Host:** `<NGROK_HOST>` (e.g. `0.tcp.ngrok.io`)
   - **Server 1 Port:** `<NGROK_PORT>` (exact port printed by `ngrok tcp 6015`, e.g. `17429`)
   - **Communication Mode:** **`TCP`** *(NL02 supports TCP/UDP to up to 2 servers; leave Server 2 blank for Test A)*

4. **Set APN (§5.6.2.2 *APN setting*, pp. 16–17):**
   - **APN:** **`telstra.iot`**
   - Leave Username / Password blank unless Telstra supplied private APN credentials.

5. **Set GPRS Reporting Mode & Interval (§5.6.2.3 *GPRS setting*, p. 17):**
   - **GPRS Mode:** `Default time` *(reports by interval regardless of ACC state — simplest for Test A)*
   - **GPRS Upload Mode:** `Real time data first` *(keeps FIFO offline buffer)*
   - **GPRS Interval:** **`10`** seconds *(manual default; unit = 1 second)*
   - **GPRS Interval (ACC OFF):** Set **`30`** seconds temporarily on bench *(manual default is `600` seconds — restore to `600` after Test A to save SIM data)*

6. **Keep Socket Data Complete (§5.6.1.6 *GPS Socket data setting*, pp. 15–16):**
   - Keep the **default** recommendation (all socket parameters enabled).

7. **Save / Write Configuration & Verify Power Cycle:**
   - Write/Save parameters in NCT, disconnect USB, and power-cycle the **Red (`VCC`)** lead briefly.
   - Move the NL02 **outdoors or right next to a window with clear sky view** for at least **5 minutes** for first cold GNSS fix (§6.2, p. 27; typical cold start `32s`, §4.1).

---

## 3. SMS Configuration Commands (Manual §5.5 — Important Gap)

> **HONEST DISCLOSURE — DO NOT SEND GUESSED SMS COMMANDS**
>
> Page 14 of the official **Naturelink NL02 User Manual v1.01** (§5.5 *Configuration*) states verbatim:
> > *"NL02 GNSS Tracker can support to configure via below 2 methods.*
> > *• **SMS Configuration (please refer to Naturelink Protocol)***
> > *• **Naturelink configuration tool (NCT).***"
>
> The 27-page User Manual **does NOT publish SMS command syntax anywhere in the document** — no server command, APN command, interval command, or password command appears in the PDF. Guessing syntax from unrelated trackers (e.g., Teltonika `setparam`, Concox `SERVER,1,...`) will fail silently or cause unpredictable behavior.

### What To Do If You Cannot Use NCT Over USB
1. **Primary path for Test A:** Use **NCT over a data-capable Micro-USB cable** (§5.6). If Windows does not recognize the unit, see **§6.3** (cable data wires + Naturelink USB driver).
2. **Request the SMS / Wire Protocol PDF from Naturelink** (support email on manual p. 27: **`info@naturelinktech.com`**). Ask specifically for:
   - The **Naturelink Communication Protocol & SMS Command Specification for NL02 (Global Cat-M1/NB2)**, including:
     1. Set Server 1 host / port / TCP mode command
     2. Set APN (`telstra.iot`), username, password command
     3. Set GPRS upload mode & interval (`10s`) command
     4. Set sleep mode (`No sleep` / `Smart sleep`) command
     5. Query device status / signal / GNSS / server link / firmware version command
     6. Change device password (default `0000`, §5.6.1.1) and remote reboot commands
     7. Confirmation of whether NL02 firmware emits **standard JT/T 808 (`0x7e…0x7e`)** or a proprietary Naturelink binary framing format (plus a sample hex packet for `0x0100` login and `0x0200` location report).
3. Once Naturelink sends the official SMS command document, add the verified commands here and into `docs/LOCAL_DEVICE_TESTING.md` before running SMS provisioning.

---

## 4. Verify First Connection & Position Row in `fleetdb`

### 4.1 Watch the Gateway Log (PowerShell)
```powershell
Select-String -Path C:\Users\yadav\Downloads\TrackingSoftware\backend\nl02-test-a.log -Pattern 'jt808.*listening|IMEI handshake|Malformed frame|Gateway persistence failed'
```

Expected lines (IMEI is masked automatically):
```text
FleetPulse native jt808 TCP gateway listening on :6015
[jt808] IMEI handshake identified: ••••1234
```

*Also confirm live gateway counters via authenticated `GET http://localhost:3011/api/gateway/status` or `GET http://localhost:3011/api/gateway/metrics` (`SUPER_ADMIN`).*

### 4.2 Exact SQL Query Against `fleetdb` (Read-Only Verification)
Replace `<TEST_IMEI>` with your NL02's exact 15-digit IMEI:

```sql
SELECT
  d.imei,
  d.model,
  d.protocol,
  d."isOnline",
  d."lastCommunicationAt",
  v."registrationNumber",
  p.id AS position_id,
  p.latitude,
  p.longitude,
  p.altitude,
  p."speedKmh",
  p.course,
  p.ignition,
  p.valid,
  p."dataSource",
  p."fixTime",
  p."createdAt"
FROM gps_devices d
LEFT JOIN vehicles v ON v.id = d."vehicleId"
LEFT JOIN positions p ON p."gpsDeviceId" = d.id
WHERE d.imei = '<TEST_IMEI>'
ORDER BY p."fixTime" DESC
LIMIT 5;
```

Run directly via Docker from PowerShell:

```powershell
$imei = '<TEST_IMEI>'
$sql = "SELECT d.imei, d.protocol, d.""isOnline"", d.""lastCommunicationAt"", p.latitude, p.longitude, p.""speedKmh"", p.ignition, p.valid, p.""dataSource"", p.""fixTime"" FROM gps_devices d LEFT JOIN positions p ON p.""gpsDeviceId"" = d.id WHERE d.imei = '$imei' ORDER BY p.""fixTime"" DESC LIMIT 5;"
$sql | docker exec -i fleetpulse-postgres psql -U postgres -d fleetdb
```

**Pass criteria for Test A:**
- `d."isOnline"` = `true` and `d."lastCommunicationAt"` updates every ~10 seconds.
- At least 1 row returned from `positions` with realistic `latitude`, `longitude`, `valid = true`, and current UTC `fixTime`.
- Vehicle pin renders live on `http://localhost:3000/tracking`.

### 4.3 If `[jt808] Malformed frame:` Appears Instead
If TCP bytes arrive from `ngrok` into `:6015` but `GatewayService` logs `[jt808] Malformed frame: ...`:
- Capture the raw TCP hex payload on loopback port `6015` (e.g., Wireshark `Npcap Loopback Adapter`, filter `tcp.port == 6015`).
- Check whether frames begin and end with `0x7e` (standard JT/T 808) or a different preamble.
- Save the hex sample + firmware version (shown in NCT) and confirm with `info@naturelinktech.com` so we can implement a dedicated decoder if NL02 uses proprietary framing.

---

## 5. Troubleshooting Checklist (LED States & Manual §6)

### 5.1 LED Indicator Matrix (Manual §3.4, Page 8)

| Blink Pattern | **Blue LED (`GNSS`)** | **Green LED (`GSM` / Cellular)** | Action |
| --- | --- | --- | --- |
| **Fast blinking** | GNSS initialization | GSM initialization | Wait 30–60s after power-on while modules boot. |
| **Every 1 second** | Positioning (searching satellites) | Registering network **or weak signal** | **Blue:** Move outdoors with clear sky view (top side facing up, §5.8) for >= 5 min. **Green:** Move away from metal shielding; verify Nano SIM is seated, unlocked (no PIN), active on Telstra **Band 28 Cat-M1/NB2**, and APN = `telstra.iot`. |
| **Every 5 seconds** | **Normal working (GNSS fix OK)** | **Normal working (cellular connected)** | **Healthy.** If still no rows in `fleetdb`, check `ngrok tcp 6015` host/port match, Telstra IPv4/IPv4v6 context, IMEI registration in `/pair-device`, and `nl02-test-a.log`. |
| **Every 20 seconds** | GNSS Sleeping | GSM Sleeping | Device entered Smart Sleep / Deep Sleep (§5.6.1.2). Shake unit (vibration wake), toggle **Grey (`DIN2`)** to `+12V`, or switch NCT to `No sleep` for bench testing. |
| **OFF** | GNSS OFF | GSM OFF | Check **Red (`VCC`)** `10–90V DC` supply, fuse (`1A`–`5A`), and **Black (`GND`)** continuity. Measure voltage right at the harness connector. |

### 5.2 Offline / Cannot Come Online Checklist (§6.1, pp. 26–27)
1. **SIM card issue:** Power off, re-seat Nano SIM securely (§5.3), confirm active Telstra IoT data plan, confirm no SIM PIN lock, and confirm **`telstra.iot`** APN (and check whether the SIM is IPv4v6 or IPv6-only).
2. **Power off:** Verify `10–90V DC` on **Red (`VCC`)** and clean ground on **Black (`GND`)**; reconnect power to restart.
3. **Wrong IP or port:** Compare NCT **§5.6.2.1** against the **current** `ngrok tcp 6015` line (`0.tcp.ngrok.io:<PORT>`). Remember free ngrok changes port on every restart.
4. **Weak GSM / metal shielding:** Move tracker away from metal enclosures, desks, or vehicle pillars until **Green LED blinks every 5 seconds**.
5. **Server / tunnel reachability:** From another terminal, test TCP connectivity to the live ngrok endpoint:
   ```powershell
   Test-NetConnection 0.tcp.ngrok.io -Port <NGROK_PORT>
   ```
   Confirm `TcpTestSucceeded : True`. *(Also check `Get-NetTCPConnection -LocalPort 6015 -State Listen` confirms Node is listening on `:6015`.)*
6. **Sleep mode:** Wake by shaking or applying `+12V` to **Grey (`DIN2`)**.

### 5.3 GNSS Location Checklist (§6.2, p. 27)
1. Place outdoors with clear sky view, **top side facing up** (§5.8), for **at least 5 minutes** for cold start.
2. Wake device if Blue LED is blinking every 20 seconds or OFF.
3. *Manual footnote:* §6.2 includes a generic bullet mentioning "check the connection of external GNSS antenna" — **disregard for NL02**, which has an **internal** GNSS antenna only (§4.1, p. 11).

### 5.4 PC USB / NCT Connection Checklist (§6.3, p. 27)
1. Swap to a known **data-capable** Micro-USB cable (many charging cables omit D+/D- pins).
2. Install the Naturelink USB driver on Windows and confirm a COM/USB device appears in Device Manager.
3. Ensure external `12V` bench power is connected and the device is awake (not in sleep mode).

---

## 6. Post-Test A Cleanup / Restore Defaults
Once Test A passes (position row verified + live pin on `/tracking`):
- Restore NCT **Sleep Mode** (§5.6.1.2) from `No sleep` back to `Smart sleep` (or `Deep sleep` per fleet policy) before vehicle installation.
- Restore **GPRS Interval (ACC OFF)** (§5.6.2.3) from `30s` back to `600s` (or desired data-budget interval).
- Change default NCT device password from **`0000`** (§5.6.1.1) to a strong unique password before field deployment.
- Record raw frame outcome and screenshot/SQL output in [PHYSICAL_GPS_HARDWARE_ACCEPTANCE_REPORT.md](file:///c:/Users/yadav/Downloads/TrackingSoftware/docs/PHYSICAL_GPS_HARDWARE_ACCEPTANCE_REPORT.md).
