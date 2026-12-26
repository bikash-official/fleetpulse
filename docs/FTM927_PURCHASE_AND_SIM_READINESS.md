# FTM927-Q5AB0 Procurement & Australian SIM Readiness (Phase 11)

> **Status: `SUPPLY_UNCONFIRMED` / `PHYSICAL_BENCH_UNVERIFIED`**  
> Do **not** purchase bulk units or advertise Australian certification before obtaining written distributor confirmation and completing Bench Test A.

## 1. Written Distributor Confirmation Checklist (Before Ordering 1–2 Pilot Units)
- [ ] Exact SKU / Order Code: **`FTM927-Q5AB0`**
- [ ] Current Australian stock & lead time + warranty terms
- [ ] Hardware revision & shipped firmware release (Codec 8 Extended mode)
- [ ] Modem confirmed: **Quectel `BG95-M6`** (LTE Cat-M1 / Cat-NB2) + **AG3335** GNSS
- [ ] **LTE Band 28 (700 MHz)** confirmed for AU Cat-M1 / NB2
- [ ] **IPv6 / IPv4v6** PDP context behavior confirmed on target firmware
- [ ] **TCP / UDP / TLS** transport configuration confirmed via Teltonika Configurator
- [ ] **RCM** supplier declaration PDF (ACMA compliance)

## 2. Written SIM Provider / APN Confirmation Checklist
- [ ] Confirm exact SIM product (Telstra IoT / Optus IoT / Vodafone IoT / 1NCE)
- [ ] Written APN assignment: **`telstra.iot`** (LTE-M / NB-IoT LPWAN) vs **`telstra.m2m`** (enterprise M2M) — **do NOT guess** and **never use `telstra.internet`**
- [ ] Confirm IP stack assigned on SIM (`IPv6 Single-Stack` vs `IPv4v6 Dual-Stack` vs `IPv4`)
- [ ] Confirm data plan size, roaming steering, and SMS-provisioning capability (optional)
- [ ] **Note:** AU 2G and 3G networks are permanently shut down; GSM fallback is NOT viable in Australia.
