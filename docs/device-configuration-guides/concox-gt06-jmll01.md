# Concox GT06 / JM-LL01 Configuration Guide

## Server & APN Settings
- **Protocol:** Concox GT06 (`0x7878` / `0x7979`, CRC-ITU)
- **TCP Port:** `5023` (Traccar bridge) or `6023` (native dev gateway)
- **Server Host:** Your static IP / DNS (`gps.fleetpulse.com.au`)
- **APN:** `telstra.m2m` / `yesinternet` / `live.vodafone.com` / `iot.1nce.net`

## SMS Provisioning Commands
```text
APN,<APN>#
SERVER,1,<PUBLIC_HOST>,5023,0#
TIMER,30,120#
STATUS#
WHERE#
```

## Known Notes
- JM-LL01 magnetic asset trackers sleep aggressively; increase `expectedIntervalSec` in `DeviceHeartbeat` to avoid false `OFFLINE` alerts during stationary sleep windows.
- Confirm Band 28 4G firmware before ordering GT06 units for Australian deployment.
