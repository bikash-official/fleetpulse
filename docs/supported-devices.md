# Supported GPS Devices — FleetPulse Compatibility Matrix

> **Phase 8 Honesty Update:** Do NOT assume all `FMC130` SKUs support Band 28 — `FMC130-ME1` lacks Band 28. `FMB920` is 2G-only and unusable in Australia. See [AUSTRALIA_PRODUCTION_READINESS_2026.md](./AUSTRALIA_PRODUCTION_READINESS_2026.md) for exact modem variants (`FMC130-ME3`, `FMC130-MCIB0`), Telstra's July 2026 IPv6 Single-Stack mandate, and the 6-stage verification model.

| Manufacturer | Model / Variant | Protocol | Transport | Port | Cellular / Band 28 (AU Note) | Verification Stages |
|---|---|---|---|---|---|---|
| Teltonika | `FMC130-ME1` (SLM320-E1) | `teltonika` | TCP / UDP | `5027` | **NO Band 28** — NOT suitable for AU | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` |
| Teltonika | `FMC130-ME3` (SLM320-E2) | `teltonika` | TCP / UDP | `5027` | **4G Cat-1 Band 28 ✅** (no native 464XLAT) | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` |
| Teltonika | `FMC130-MCIB0` (SLM320-LA) | `teltonika` | TCP / UDP | `5027` | **4G Cat-1 Band 28 ✅** (no native 464XLAT) | `SPECIFICATION_VERIFIED`, `SERVER_PROTOCOL_VERIFIED` |
| Teltonika | `FMB140` | `teltonika` | TCP / UDP | `5027` | Verify 4G Band 28 SKU | `SPECIFICATION_VERIFIED` |
| Teltonika | `FMB920` | `teltonika` | TCP / UDP | `5027` | **2G ONLY — NOT usable in AU** (use `FMC920`/`FMM920`) | `SPECIFICATION_VERIFIED` |
| Jimi IoT / Concox | `JM-LL01` (Global) | `concox` | TCP | `5023` | **Cat-M1 / NB2 Band 28 ✅** (sleeping asset; verify SKU/FW) | `SPECIFICATION_VERIFIED` |
| Concox | `GT06` | `concox` | TCP | `5023` | Verify Band 28 + protocol docs (many 2G clones) | `SPECIFICATION_VERIFIED` |
| Queclink | `GV75` | `queclink` | TCP / UDP | `5004` | 4G Cat-1 (via Traccar 6.18.1 bridge) | `SPECIFICATION_VERIFIED` |
| CalAmp | `LMU-3030` | `calamp` | UDP / TCP | `5013` | 4G Cat-M1 OBD-II (via Traccar bridge) | `SPECIFICATION_VERIFIED` |
| Ruptela | `FM-Eco4` | `ruptela` | TCP / UDP | `5046` | 4G Cat-1 (via Traccar bridge) | `SPECIFICATION_VERIFIED` |

**Long-Tail Protocols:** FleetPulse preserves the isolated **Traccar 6.18.1** container (`Apache 2.0`) supporting 200+ protocol decoders across ports `5000–5150` (TCP/UDP) and `5055` (OsmAnd HTTP).

## Recommended AU IoT Carriers & APNs
| Carrier | Default APN | Notes |
|---|---|---|
| Telstra IoT | `telstra.m2m` | Widest regional/outback AU coverage (Band 28) |
| Optus IoT | `yesinternet` | Strong metro & highway redundancy |
| Vodafone IoT | `live.vodafone.com` | Cost-effective metro Sydney/Melbourne fleets |
| 1NCE | `iot.1nce.net` | Global flat-rate 500MB/10yr roaming pilot SIM |
