# Supported GPS Devices — FleetPulse Compatibility Matrix

> **Honesty Note:** Models marked `SIMULATOR_TESTED` pass automated framing, CRC, partial TCP chunk reassembly, and packet reliability tests. Physical hardware reception over live AU 4G cellular APNs remains `UNVERIFIED_ON_BENCH` until bench-tested with a real tracker and IoT SIM.

| Manufacturer | Model | Protocol | Transport | Port | Cellular (AU Note) | Verification Status |
|---|---|---|---|---|---|---|
| Teltonika | FMC130 | `teltonika` | TCP / UDP | `5027` | **4G LTE Cat-1 (Band 28)** — recommended for AU | `SIMULATOR_TESTED` / `UNVERIFIED_ON_BENCH` |
| Teltonika | FMB140 | `teltonika` | TCP / UDP | `5027` | 4G LTE Cat-1 / CAN adapter | `SIMULATOR_TESTED` / `UNVERIFIED_ON_BENCH` |
| Teltonika | FMB920 | `teltonika` | TCP / UDP | `5027` | **2G only** — NOT usable in AU post-shutdown | `SIMULATOR_TESTED` / `UNVERIFIED_ON_BENCH` |
| Concox | JM-LL01 | `concox` | TCP | `5023` | 4G LTE Cat-M1 / NB-IoT asset tracker | `SIMULATOR_TESTED` / `UNVERIFIED_ON_BENCH` |
| Concox | GT06 | `concox` | TCP | `5023` | 2G/4G variant dependent — confirm Band 28 | `SIMULATOR_TESTED` / `UNVERIFIED_ON_BENCH` |
| Queclink | GV75 | `queclink` | TCP / UDP | `5004` | 4G LTE Cat-1 (via Traccar 6.18.1 bridge) | `BRIDGE_SUPPORTED` / `UNVERIFIED_ON_BENCH` |
| CalAmp | LMU-3030 | `calamp` | UDP / TCP | `5013` | 4G LTE Cat-M1 OBD-II (via Traccar bridge) | `BRIDGE_SUPPORTED` / `UNVERIFIED_ON_BENCH` |
| Ruptela | FM-Eco4 | `ruptela` | TCP / UDP | `5046` | 4G LTE Cat-1 (via Traccar bridge) | `BRIDGE_SUPPORTED` / `UNVERIFIED_ON_BENCH` |

**Long-Tail Protocols:** FleetPulse preserves the isolated **Traccar 6.18.1** container (`Apache 2.0`) supporting 200+ protocol decoders across ports `5000–5150` (TCP/UDP) and `5055` (OsmAnd HTTP).

## Recommended AU IoT Carriers & APNs
| Carrier | Default APN | Notes |
|---|---|---|
| Telstra IoT | `telstra.m2m` | Widest regional/outback AU coverage (Band 28) |
| Optus IoT | `yesinternet` | Strong metro & highway redundancy |
| Vodafone IoT | `live.vodafone.com` | Cost-effective metro Sydney/Melbourne fleets |
| 1NCE | `iot.1nce.net` | Global flat-rate 500MB/10yr roaming pilot SIM |
