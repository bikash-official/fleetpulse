# FleetPulse Field Device Integration Guide

## 1. Supported Protocols & Ports (AWS Sydney `ap-southeast-2`)
| Hardware | Protocol | Port | Transport | Default APN |
|---|---|---|---|---|
| **Teltonika FMB920** (Primary) | `teltonika` | `5027` | TCP | `iot.1nce.net` |
| **Concox / Jimi JM-LL01** (Backup) | `concox` | `5023` | TCP | `iot.1nce.net` |
| **Queclink GV Series** | `queclink` | `5004` | TCP | `iot.1nce.net` |
| **Mobile FleetPulse Location Protocol Client / Simulator** | `FleetPulse Location Protocol` | `5055` | HTTP | Carrier |

> **Security:** Keep REST API port `8082` strictly internal (VPC-only). Expose only protocol ingest ports (`5000-5150` TCP+UDP and `5055` TCP) on the Security Group.

## 2. Teltonika FMB920 + 1NCE IoT SIM Field Setup
1. Provision the tracker in **Settings → General → Objects → Add Device** to register its 15-digit IMEI and generate the printable **Device Configuration Card**.
2. Insert the activated **1NCE IoT SIM** (no PIN lock). Connect constant `+12V/24V` (red), `GND` (black), `IGN` (yellow), and optional starter relay `DOUT1` (`D002` immobilizer).
3. Send the following SMS commands (keep two leading spaces if no SMS login/password is configured on the FMB920):
   ```text
     setparam 2001:iot.1nce.net;2004:{{PUBLIC_IP}};2005:5027;2006:0
     setparam 10050:30;10051:10;10150:120
     cpureset
     getinfo
   ```
4. Parameter reference:
   - `2001` = GPRS APN (`iot.1nce.net` for 1NCE global eSIM)
   - `2004` = FleetPulse EC2 Elastic IP (`{{PUBLIC_IP}}`)
   - `2005` = Teltonika Codec 8 / 8E port (`5027`)
   - `2006` = TCP (`0`)
   - `10050` = Moving send period (`30s`)
   - `10051` = Min turn angle / distance trigger (`10°`)
   - `10150` = Stopped heartbeat (`120s`)
5. Verify online status in **Device Health** (`/device-health`) and live coordinates in **Tracking** (`/tracking`).
6. Remote immobilizer test (**parked vehicle only**): use **Commands** (`/commands`) → **Immobilize ON** (`setdigout 1`) and verify relay cut + **Resume Engine** (`setdigout 0`).

## 3. Concox / Jimi JM-LL01 Backup Setup
```text
APN,iot.1nce.net#
SERVER,0,{{PUBLIC_IP}},5023,0#
TIMER,10,300#
STATUS#
```

## 4. End-to-End Local Simulator Test (FleetPulse Location Protocol `:5055`)
```powershell
Invoke-RestMethod -Method Post "http://localhost:5055/?id=864210060000001&lat=-33.8688&lon=151.2093&speed=32&bearing=90&ignition=true"
```
## 5. FleetPulse Telemetry Engine v6.18.1 First-Boot Note
FleetPulse Telemetry Engine v6.18+ does **not** seed a default `admin/admin` user (`newServer: true`). On a fresh container, create the first administrator via `POST http://localhost:8082/api/users` (locally `admin`/`admin`; in AWS production store a strong generated password in Secrets Manager).
