# Local Physical GPS Device Testing Guide (Naturelink NL02 & JT/T 808)

This guide explains how to connect a physical **Naturelink NL02** (or any JT/T 808 tracker) to your **local** FleetPulse backend using a public TCP tunnel — with **no AWS deployment** and **no router port-forwarding** required.

> **Honest Data Path (Mandatory Architecture Fact)**
> ```text
> Physical Tracker (NL02)
>   ── TCP (JT/T 808 binary, 0x7e…0x7e) ──▶ Public TCP Tunnel (ngrok / cloudflared)
>   ── TCP ──▶ Local NestJS Backend (localhost:6015 gateway · :3011 HTTP API)
>   ── SQL ──▶ Local PostgreSQL (fleetdb, 957-vehicle benchmark)
>   ── HTTPS (separate HTTP API tunnel if testing live UI) ──▶ Vercel Frontend
> ```
> **Vercel + Supabase alone CANNOT receive raw TCP GPS packets.** Serverless Vercel functions only accept HTTP/HTTPS requests, and Supabase does not run a JT/T 808/Teltonika/GT06 socket listener. For this test, **the local FleetPulse backend exposed over a TCP tunnel is mandatory**.
>
> *Status note:* Naturelink NL01 and NL02 remain **`UNVERIFIED_ON_BENCH`** / `PENDING_PROTOCOL_CONFIRMATION` until raw hex frames (`0x0100`, `0x0002`, `0x0200`) are captured from physical hardware against FleetPulse.

---

## 1. Prerequisites & Local Backend Startup

1. Ensure local Docker services (`fleetpulse-postgres`, `fleetpulse-redis`) are running.
2. Start the FleetPulse backend with the native JT/T 808 listener enabled (default dev port **`6015`** via `GATEWAY_JT808_PORT`):

```powershell
Set-Location C:\Users\yadav\Downloads\TrackingSoftware\backend
$env:GATEWAY_ENABLED = 'true'
$env:GATEWAY_JT808_PORT = '6015'
$env:DISABLE_POLLER = 'true'
$env:DISABLE_TELEMETRY_ENGINE = 'true'
$env:PORT = '3011'
node --env-file=.env dist/main.js
```

Confirm startup prints:
```text
FleetPulse native jt808 TCP gateway listening on :6015
```

> **Note:** Pair the test tracker's exact 15-digit IMEI inside `/pair-device` (or `/vehicles`) first so `persistNormalizedPacket()` matches an existing `gps_devices` row. Unknown IMEIs are rejected (`authFailures` counter increments).

---

## 2. Expose Local TCP Port `6015`

### Option A — `ngrok` (Free Tier, Recommended for Local TCP Testing)
*Local machine check:* `ngrok` is **not** currently installed on this workstation. Install once via `winget` (or download from `https://ngrok.com/download`), authenticate with your free ngrok account token, then start the TCP tunnel:

```powershell
winget install Ngrok.Ngrok
ngrok config add-authtoken <YOUR_NGROK_AUTHTOKEN>
ngrok tcp 6015
```

Example forwarding output:
```text
Forwarding   tcp://0.tcp.ngrok.io:17429 -> localhost:6015
```

- Enter **`0.tcp.ngrok.io`** as Server Host and **`17429`** as Server Port inside NCT (Section 3 below).
- **Ephemeral warning:** On the free ngrok plan, both host and port change **every time ngrok restarts**. You must re-point the physical tracker after every restart unless you upgrade to a reserved/fixed TCP address.

### Option B — `cloudflared` (Already Installed — Paid TCP Requirement)
*Local machine check:* `cloudflared` **is installed** at:
```text
C:\Program Files (x86)\cloudflared\cloudflared.exe   (version 2026.12.2)
```

> **Plan caveat:** Cloudflare Quick Tunnels (`*.trycloudflare.com`) support **HTTP/HTTPS only** (usable for exposing `:3011` to Vercel as `NEXT_PUBLIC_API_URL`, **not** raw GPS TCP). Raw TCP tunnels (`tcp://localhost:6015`) via Cloudflare Spectrum / Access-free named TCP routing require a **paid Cloudflare plan / Zero Trust TCP configuration**, and clients normally need `cloudflared access tcp` unless Spectrum routes public raw TCP directly to a `gps` subdomain.

Named tunnel command sequence for a `gps` subdomain (when using a paid TCP-enabled Cloudflare setup):

```powershell
$cf = 'C:\Program Files (x86)\cloudflared\cloudflared.exe'
& $cf tunnel login
& $cf tunnel create fleetpulse-gps-local
& $cf tunnel route dns fleetpulse-gps-local gps.fleetpulse.com.au
& $cf tunnel run --url tcp://localhost:6015 fleetpulse-gps-local
```

*(Never commit tunnel credentials JSON or `~/.cloudflared/*.json` to Git.)*

---

## 3. Naturelink NL02 Configuration (NCT & Hardware Reference)

Citations below match the **Naturelink NL02 GNSS Tracker User Manual v1.01**.

### 3.1 NCT Software Setup (§5.6.2 Connectivity)
Connect NL02 via a data-capable Micro-USB cable (§5.1 / §6.3), open **Naturelink Configuration Tool (NCT)**, log in with default device password `0000` (§5.6.1.1 — change after bench test), and apply:

| Manual Section | Setting | Value for Local Test |
| --- | --- | --- |
| **§5.6.2.1 Server setting** | Server 1 IP / Host | `0.tcp.ngrok.io` (from ngrok output) |
| **§5.6.2.1 Server setting** | Server 1 Port | `<NGROK_PORT>` (e.g. `17429`) |
| **§5.6.2.1 Server setting** | Communication Mode | **`TCP`** (NL02 supports TCP/UDP to 2 servers) |
| **§5.6.2.2 APN setting** | APN | **`telstra.iot`** (Telstra AU IoT — confirm SIM carrier APN; e.g. `telstra.m2m`, `internet`, or 1NCE APN if different) |
| **§5.6.2.3 GPRS setting** | GPRS Mode | `Default time` (or `ACC on/off interval`) |
| **§5.6.2.3 GPRS setting** | GPRS Upload Mode | `Real time data first` (FIFO backup buffer) |
| **§5.6.2.3 GPRS setting** | **GPRS Interval** | **`10` seconds** (manual default, unit = 1s) |
| **§5.6.2.3 GPRS setting** | GPRS Interval (ACC OFF) | `600` seconds (manual default; lower to `30`–`60`s temporarily on bench if testing stationary) |

> **NL02 vs NL01 Reminder:** NL02 does **not** support camera/snapshot (§5.6.6.2 notes camera is NL01 only), has **no** 3.5mm audio port, **no** RS485/CANBUS, **internal** GNSS antenna, **200 mAh** battery, **IP67** rating, and uses a **single 12-pin harness**.

### 3.2 §3.3 Wiring Reference (NL02 Single Extension Harness — 13 Wire Rows, 2× GND)

| Wire Color | Definition | Configurable | Bench / Vehicle Connection |
| --- | --- | --- | --- |
| **Red** | `VCC` | N/A | Constant **10–90V DC** fused (`1A`–`5A`) |
| **Black** | `GND` (#1) | N/A | Negative / chassis ground |
| **Green** | `1 Wire` | `DIN6` or `DOUT2` | DS18B20 temp sensor (max 8) / iButton / Door / Buzzer |
| **Yellow** | `DOUT1` | N/A | Open-collector relay coil (`0.1–0.5A`, 12V/24V) / buzzer / LED |
| **Blue** | `AIN1` | `DIN4` | Analog fuel sensor (`0–30V`) / door sensor |
| **Orange** | `AIN2` | `DIN5` | Analog fuel sensor (`0–30V`) / door sensor |
| **White** | `DIN1` | `AIN3` | ACC / Door / SOS button (default negative trigger) |
| **Grey** | `DIN2` | `AIN4` | **Switched ignition (ACC detection default)** |
| **Brown** | `DIN3` | N/A | ACC / door / SOS / rotation sensor (default negative trigger) |
| **Black** | `GND` (#2) | N/A | Negative / chassis ground (separate second Black GND wire) |
| **Black-white** | `RS232-RX` | N/A | RS232 data line (RFID reader / ultrasonic fuel sensor) |
| **Purple** | `RS232-TX` | N/A | RS232 data line (RFID reader / ultrasonic fuel sensor) |
| **Pink** | `5V` | N/A | `5V` sensor power output (`<500 mA` max load) |

### 3.3 §3.4 LED Indicator States

| Blink Pattern | Blue LED (`GNSS`) | Green LED (`GSM`) |
| --- | --- | --- |
| Fast blinking | GNSS initialization | GSM initialization |
| Every **1 second** | Positioning (acquiring fix) | Registering network / weak signal |
| Every **5 seconds** | **Normal working (fix OK)** | **Normal working (connected)** |
| Every **20 seconds** | GNSS Sleeping | GSM Sleeping |
| **OFF** | GNSS OFF | GSM OFF |

### 3.4 §6.1 Device Offline / Cannot Come Online Troubleshooting
1. **SIM card issue:** Re-insert Nano SIM or test with a known-active Band 28 IoT SIM (confirm no PIN lock, active data plan, correct APN).
2. **Device power off:** Verify `10–90V DC` on **Red (`VCC`)** and clean ground on **Black (`GND`)** to restart.
3. **IP and port incorrect:** Re-check NCT §5.6.2.1 against the **current** `ngrok tcp 6015` output (remember ephemeral port changes!).
4. **Metal shielding / weak GSM:** Move device away from surrounding metal panels or enclosures until Green LED blinks every 5s.
5. **Server connectivity test:** Test reachability from another terminal (`Test-NetConnection 0.tcp.ngrok.io -Port <NGROK_PORT>` in PowerShell; manual also suggests pinging your configured host).
6. **Sleep mode:** Wake the device by shaking (vibration trigger) or toggling `ACC` (`Grey` `DIN2` wire).

*(Also check §6.2 for GNSS: move outdoors with clear sky view for at least 5 minutes for cold start; §6.3 for PC USB: confirm a data-capable USB cable and installed driver.)*

---

## 4. Verify IMEI Handshake & First Position Row

### 4.1 Log Grep (PowerShell local run & Docker deployment)
`GatewayService` (`backend/src/gateway/gateway.module.ts`) logs the boot banner, masked IMEI handshake, malformed frames, and persistence errors verbatim:

**Local PowerShell backend** (pipe output via `Tee-Object -FilePath backend-gw.log`):
```powershell
Select-String -Path .\backend-gw.log -Pattern 'jt808.*listening|IMEI handshake|Malformed frame|Gateway persistence failed'
```

Expected masked lines (raw IMEI is never printed):
```text
FleetPulse native jt808 TCP gateway listening on :6015
[jt808] IMEI handshake identified: ••••1234
```

**Docker deployment** (when backend runs inside a container):
```powershell
docker logs fleetpulse-backend 2>&1 | Select-String -Pattern 'jt808.*listening|IMEI handshake|Malformed frame|Gateway persistence failed'
```

You can also inspect live counters via authenticated `GET http://localhost:3011/api/gateway/status` (`connectedSockets`, `packetsReceived`, `malformedFrames`, `authFailures`, `duplicatesDropped`).

### 4.2 Confirm First Position Row in PostgreSQL (`fleetdb`)
Replace `<TEST_IMEI>` with your physical tracker's 15-digit IMEI:

```sql
SELECT
  d.imei,
  d.model,
  d.protocol,
  d."isOnline",
  d."lastCommunicationAt",
  p.latitude,
  p.longitude,
  p."speedKmh",
  p.ignition,
  p.valid,
  p."dataSource",
  p."fixTime"
FROM gps_devices d
LEFT JOIN positions p ON p."gpsDeviceId" = d.id
WHERE d.imei = '<TEST_IMEI>'
ORDER BY p."fixTime" DESC
LIMIT 5;
```

Run directly via Docker:
```powershell
'SELECT d.imei, d."isOnline", p.latitude, p.longitude, p."speedKmh", p."fixTime", p."dataSource" FROM gps_devices d LEFT JOIN positions p ON p."gpsDeviceId" = d.id WHERE d.imei = ''<TEST_IMEI>'' ORDER BY p."fixTime" DESC LIMIT 5;' | docker exec -i fleetpulse-postgres psql -U postgres -d fleetdb
```

If `[jt808] Malformed frame:` appears instead of an accepted position row, capture the raw TCP hex payload (e.g. Wireshark on loopback port `6015`) — this confirms whether the NL02 firmware emits standard JT/T 808 (`0x7e…0x7e`) or requires a separate Naturelink Protocol adapter.
