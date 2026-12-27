# Supported GPS Devices — FleetPulse Compatibility Matrix

> **Phase 1 Protocol Registry Update (2026-12-27):** Protocol names follow canonical Traccar `6.18.1` identifiers (`gt06` instead of `concox`, `gl200` instead of `queclink`; legacy names remain accepted as aliases). **CalAmp LM Direct is verified UDP-only on port `5082`** (port `5013` is `h02`, NOT `calamp`).
>
> **Honesty Rule:** Do NOT fabricate 311 rows. FleetPulse seeds **15 canonical protocol families**, the **12 existing verified models**, and **2 Naturelink models (`UNVERIFIED_ON_BENCH`)**. Do NOT assume all `FMC130` SKUs support Band 28 (`FMC130-ME1` lacks Band 28). `FMB920` is 2G-only and unusable in Australia.

| Manufacturer | Model / Variant | Protocol (Alias) | Transport | Port | Cellular / Band 28 (AU Note) | Lifecycle Status |
|---|---|---|---|---|---|---|
| Teltonika | `FTM927-Q5AB0` | `teltonika` | TCP / UDP | `5027` | **Cat-M1 / NB2 Band 28** (RCM; confirm stock) | `SUPPLY_UNCONFIRMED` |
| Teltonika | `FMC130-ME3` / `MCIB0` | `teltonika` | TCP / UDP | `5027` | **4G Cat-1 Band 28** (no native 464XLAT; **ME1 lacks B28**) | `SERVER_PROTOCOL_VERIFIED` |
| Teltonika | `FMM920` (BG95-M3) | `teltonika` | TCP / UDP | `5027` | **Cat-M1 / NB-IoT Band 28** | `UNVERIFIED_ON_BENCH` |
| Teltonika | `FMC920` | `teltonika` | TCP / UDP | `5027` | 4G Cat-1 (SKU-dependent Band 28) | `SPECIFICATION_ONLY` |
| Teltonika | `FTC961` | `teltonika` | TCP / UDP | `5027` | **4G Cat-1 10–90V IP69K Band 28** | `SUPPLY_UNCONFIRMED` |
| Teltonika | `FMB140` | `teltonika` | TCP / UDP | `5027` | Verify 4G Band 28 SKU (2G SKUs exist) | `SPECIFICATION_ONLY` |
| Teltonika | `FMB920` | `teltonika` | TCP / UDP | `5027` | **2G ONLY — NOT usable in AU** | `END_OF_LIFE` |
| Concox / Jimi IoT | `JM-LL01` (Global) | `gt06` (`concox`) | TCP | `5023` | **Cat-M1 / NB2 Band 28** (`SLEEPING_ASSET` profile) | `UNVERIFIED_ON_BENCH` |
| Concox | `GT06` | `gt06` (`concox`) | TCP | `5023` | Verify Band 28 + protocol docs (many 2G clones) | `SPECIFICATION_ONLY` |
| Queclink | `GV75` | `gl200` (`queclink`) | TCP / UDP | `5004` | 4G Cat-1 (via Traccar `6.18.1` bridge) | `SPECIFICATION_ONLY` |
| CalAmp | `LMU-3030` | `calamp` | **UDP** | **`5082`** | 4G Cat-M1 (via Traccar `6.18.1` bridge; NOT H02 `5013`) | `SPECIFICATION_ONLY` |
| Ruptela | `FM-Eco4` | `ruptela` | TCP | `5046` | 4G Cat-1 (via Traccar `6.18.1` bridge) | `SPECIFICATION_ONLY` |
| Naturelink | `NL01` | `jt808`* | TCP | `5015` | Confirm SKU/RCM (*manual defers to separate Protocol doc; pending hex capture) | `UNVERIFIED_ON_BENCH` |
| Naturelink | `NL02` | `jt808`* | TCP | `5015` | EU/LA/Global list Band 28 (RCM/IPv6 SS unverified; no camera; *pending hex capture) | `UNVERIFIED_ON_BENCH` |

### Additional Seeded Protocol Families (`TRACCAR_BRIDGE`, `269` Protocol Classes in Traccar `6.18.1`)
`h02` (`5013` TCP/UDP), `gps103` (`5001` TCP/UDP, aliases `coban`/`tk103`), `meitrack` (`5020` TCP/UDP), `suntech` (`5011` TCP), `galileo` (`5034` TCP, alias `galileosky`), `t800x` (`5094` TCP/UDP, alias `topflytech`), `eelink` (`5064` TCP/UDP), `watch` (`5093` TCP, alias `tk911`).

## Recommended AU IoT Carriers & APNs
| Carrier | Default APN | Notes |
|---|---|---|
| Telstra IoT | `telstra.m2m` | Widest regional/outback AU coverage (Band 28; IPv6 SS from Jul 2026) |
| Optus IoT | `yesinternet` | Strong metro & highway corridor redundancy |
| Vodafone IoT | `live.vodafone.com` | Cost-effective metro Sydney/Melbourne fleets |
| 1NCE | `iot.1nce.net` | Global flat-rate 500MB/10yr roaming pilot SIM |
