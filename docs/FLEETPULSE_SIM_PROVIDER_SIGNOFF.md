# FleetPulse — SIM Provider Sign-Off Packet (Phase 13)

> **Status: `DOCUMENT PREPARED — NOT SENT`.** Zero SIMs ordered or activated, zero charges incurred, zero passwords stored.  
> **Note:** Ordinary GPS packet ingestion does **not** require live carrier M2M APIs; FleetPulse carrier API adapters remain `MOCK` (`providerExecuted: false`).

## 1. Providers to Contact (Independent Confirmation)
- **Telstra IoT** (primary AU Band 28 benchmark; confirm **`telstra.iot`** for LTE-M/NB-IoT vs **`telstra.m2m`** for enterprise M2M — **never `telstra.internet`**)
- **Optus IoT** (alternative; confirm `yesinternet` or enterprise M2M APN)
- **1NCE** (global roaming pilot alternative; `iot.1nce.net`, 500 MB / 10 yr flat rate — confirm AU operator steering & latency)

## 2. Written Provider Confirmation Sheet (12 Items)
| # | Confirmation Item | Reply |
|---|---|---|
| 1 | SIM form factor & eSIM/industrial temperature rating (`-40°C` to `+85°C`) | Pending |
| 2 | Supported technology (`LTE Cat-M1` / `NB2` / `LTE Cat-1`) | Pending |
| 3 | Band 28 (`700 MHz`) requirement & AU coverage footprint | Pending |
| 4 | Exact assigned **APN** *(no passwords in docs/git!)* | Pending |
| 5 | PDP context type (`IPv4` / `IPv6 Single-Stack` / `IPv4v6 Dual-Stack`) | Pending |
| 6 | Native IPv6 address assignment & DNS64/NAT64 behavior (Telstra Jul 2026) | Pending |
| 7 | Device compatibility confirmation (`FTM927-Q5AB0` / `FMC130-ME3`) | Pending |
| 8 | Monthly data allowance (estimate: **~7–12 MB/vehicle/mo** at `30s` moving) | Pending |
| 9 | Monthly price, SIM fee, setup fee, GST | Pending |
| 10 | Roaming / domestic network steering rules | Pending |
| 11 | Activation / suspension / cancellation terms & minimum commitment | Pending |
| 12 | *(Optional)* Live M2M API access terms (separate from GPS ingestion) | Pending |

## 3. Ready-to-Send Provider Inquiry Draft *(DO NOT SEND WITHOUT OWNER APPROVAL)*

```text
Subject: Technical Confirmation — Australian IoT Pilot SIM (1–2 SIMs, Cat-M1 / Band 28)

Hello IoT Connectivity Team,

We are commissioning a small Australian GPS vehicle-tracking pilot (1–2 units, Teltonika FTM927-Q5AB0 on Quectel BG95-M6; alternative FMC130-ME3). Before activating any SIM, please confirm in writing:

1. Recommended industrial IoT SIM product & form factor
2. Supported radio technologies (LTE Cat-M1 / NB2 / Cat-1) and Band 28 (700 MHz)
3. Exact APN to configure (e.g., telstra.iot vs telstra.m2m) and whether auth credentials apply (please share securely post-order only)
4. PDP context stack assigned to new activations (IPv4, IPv6 single-stack, or IPv4v6 dual-stack)
5. Post-July 2026 IPv6 requirements and compatibility with our target tracker hardware
6. Monthly data allowance, pricing (AUD ex/inc GST), minimum term, and cancellation/suspension terms
7. Domestic roaming/steering rules and expected latency within Sydney/regional NSW

Expected pilot usage: ~7–12 MB/SIM/month at 30-second reporting intervals.

Thank you,
Bikash Kumar Yadav / FleetPulse
```
