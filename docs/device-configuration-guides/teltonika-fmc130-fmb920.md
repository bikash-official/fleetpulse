# Teltonika FMC130 / FMB140 / FMB920 Configuration Guide

> **Australia Warning:** Australia shut down 2G (2018) and 3G (2024). Use **4G LTE Cat-1 (Band 28 / 700 MHz)** models (`FMC130`, 4G `FMB140`) in Australia.

## Server & APN Settings
- **Protocol:** `Codec 8` or `Codec 8 Extended (0x8E)`
- **TCP Port:** `5027` (Traccar bridge) or `6027` (native dev gateway)
- **Server Host:** Your static IP / DNS (e.g. `gps.fleetpulse.com.au` — never a temporary tunnel URL!)
- **APN:** `telstra.m2m` / `yesinternet` / `live.vodafone.com` / `iot.1nce.net`
- **Reporting Interval:** `30s` moving, `300s` stopped, `120s` heartbeat

## SMS Provisioning (Two Leading Spaces Required)
```text
  setparam 2001:<APN>;2004:<PUBLIC_HOST>;2005:5027;2006:0
  getver
  getinfo
  ggps
```

## Wiring Quick Reference
| Wire | Color | Vehicle Connection |
|---|---|---|
| VCC (+) | Red | Constant 12V/24V fused (5A) |
| GND (-) | Black | Clean chassis ground bolt |
| DIN1 (IGN) | Yellow | Switched ignition (ACC) |
| DOUT1 | Blue | Optional immobilizer relay coil |
