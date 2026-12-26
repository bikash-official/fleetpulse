# Australian IoT SIM & APN Commissioning Checklist (Phase 12)

> **Status: `UNVERIFIED` — Zero SIMs activated, zero carrier spending incurred, zero passwords stored.**  
> All FleetPulse carrier API adapters remain strictly `MOCK` (`executionMode: 'MOCK'`, `providerExecuted: false`).

## 1. APN & Radio Distinction Matrix
| APN / Service | Typical Technology | IP Stack Caution | Rule |
|---|---|---|---|
| **`telstra.iot`** | **LTE-M (Cat-M1) / NB-IoT** | Verify IPv6 SS vs IPv4v6 on SIM contract | Primary Telstra candidate for `FTM927-Q5AB0` |
| **`telstra.m2m`** | Enterprise M2M / Cat-1+ | Telstra Jul 2026 IPv6 SS mandate applies to new activations | Confirm before using on `FMC130-ME3`/`MCIB0` |
| *`telstra.internet`* | Consumer broadband | Blocked / unsupported on IoT plans | **Never use for FleetPulse trackers** |
| **`yesinternet`** | Optus IoT / enterprise | Confirm M2M IPv4/IPv6 context in writing | Verify rural corridor coverage |
| **`live.vodafone.com`** | TPG / Vodafone IoT | Confirm Band 28 & metro coverage | Best for metro-only fleets |
| **`iot.1nce.net`** | Multi-IMSI roaming (500MB/10yr) | Verify AU carrier steering & latency | Lowest-friction pilot alternative |

## 2. Written SIM Provider Sign-Off Record (Complete Per Pilot SIM)
- Provider / SIM Product / ICCID *(masked in shared docs)* / Plan / Data Allowance
- Confirmed APN & Authentication Method *(never write raw APN password into docs or git!)*
- Radio Technology (`Cat-M1` / `NB2` / `Cat-1`) & Band (`B28`)
- PDP Context (`IPv4` / `IPv6` / `IPv4v6`) & Roaming Rules
- Activation Date & Billing Alert Threshold (`>80%` in `/sim-management`)

## 3. Data Usage Estimate (Teltonika Codec 8/8E, ~65–120 B/packet + TCP/TLS overhead)
*(Assumes 12 hrs active driving/day, 30 days/mo, ~1.5× safety factor for TLS + heartbeats + reconnects.)*

| Reporting Interval | Packets/Vehicle/Day | Est. MB/Vehicle/Month (Plain TCP) | Est. MB/Vehicle/Month (TLS + Overhead) | 5 Vehicles/Mo | 100 Vehicles/Mo | 957 Vehicles/Mo |
|---|---|---|---|---|---|---|
| **10s moving** | ~4,320 | ~20 MB | ~35 MB | ~175 MB | ~3.5 GB | ~33.5 GB |
| **30s moving** *(Pilot Default)* | ~1,440 | ~7 MB | ~12 MB | ~60 MB | ~1.2 GB | ~11.5 GB |
| **60s moving** | ~720 | ~3.5 MB | ~6 MB | ~30 MB | ~0.6 GB | ~5.7 GB |

*Note: A 500 MB / 10-year roaming SIM (e.g., 1NCE) lasts ~4–7 years at **30s** plain TCP (~7 MB/mo) or ~1–2 years with TLS/frequent reconnects.*
