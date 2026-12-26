# Troubleshooting Device Connectivity (Field & Ops Checklist)

```text
GNSS Satellites ──► Tracker Receiver ──► SIM Auth (IMSI/ICCID) ──► Cellular Data (APN) ──► Firewall (:5027/:5023/:5055) ──► Traccar / Gateway ──► PostgreSQL ──► Redis ──► WS /ws/positions
```

Step-by-step isolation:
1. **No cellular LED / offline at carrier:** Check SIM activation, billing/data cap (`>80%` / `EXPIRED`), physical seating, and Band 28 (700 MHz) AU 4G coverage.
2. **Cellular LED blinking, server shows `NEVER_CONNECTED`:** Verify APN string, static server IP/DNS, firewall ingress rules, and TCP vs UDP setting.
3. **Server sees TCP/heartbeat (`ONLINE` comm), map doesn't move:** Inspect `/gateway` or `/device-health` — likely `STALE` / `GPS_UNAVAILABLE` (indoor parking, disconnected GNSS antenna, or cold start).
4. **Position timestamp jumps or rejects:** Check tracker clock is set to **UTC** (not local AEST/AEDT). `PacketReliabilityGuard` rejects far-future timestamps (`> 5 min` skew) and null-island `(0, 0)`.
5. **Backend logs show `HTTP 401` polling Traccar:** Resynchronize `TELEMETRY_ENGINE_USER` / `TELEMETRY_ENGINE_PASSWORD` in `backend/.env` with Traccar container credentials.


## Phase 8 AU Cellular & IPv6 Checklist
- **Band 28 (700 MHz):** Confirm `FMC130-ME3` / `FMC130-MCIB0` (NOT `FMC130-ME1`!).
- **2G/3G Shutdown:** Confirm device is 4G LTE Cat-1 / Cat-M1 / NB2 (`FMB920` will NEVER register in Australia).
- **Telstra IPv6 Single-Stack (Jul 2026):** If using `telstra.m2m`, verify either a native IPv6 server endpoint or a Dual-Stack (`IPv4v6`) APN — `FMC130` lacks native 464XLAT.
- **Asset Trackers:** Set `deviceProfile=SLEEPING_ASSET` for battery trackers (`JM-LL01`) so deep-sleep windows do not trigger false `OFFLINE` alerts.
