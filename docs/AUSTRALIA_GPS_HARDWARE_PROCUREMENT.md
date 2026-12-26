# Australia GPS Hardware Procurement Package (Phase 12)

> **Status: `SUPPLY_UNCONFIRMED` / `PHYSICAL_BENCH_UNVERIFIED` — Zero purchase orders placed.**  
> Do **not** rely solely on website stock badges. Require written confirmation from an authorized Australian distributor before ordering 1–2 pilot units.

## 1. Primary Candidate — Teltonika `FTM927-Q5AB0`
- **Verified Manufacturer Specs:** Quectel `BG95-M6` modem (LTE Cat-M1 / Cat-NB2), `AG3335` 75-ch GNSS + Dead Reckoning, BLE 5.4 LE, `10–30V DC` + `170 mAh` backup, **Codec 8 Extended**, TCP/UDP, TLS/DTLS, RCM listed, Band 28 (`700 MHz`) on Cat-M1 & NB2.
- **Australian Distribution Channels Researched (Web):**
  - **Leader Systems** — official Teltonika master distributor / Diamond Partner in Australia (trade-only).
  - **Techtonika Autolink** — AU telematics reseller listing `FTM927` (~A\$110–\$150 indicative range — request written quote).
  - **Mouser Australia / RS Components** — fluctuate between stock and factory backorder.

## 2. Written Distributor RFQ Verification Checklist (All 15 Items)
- [ ] 1. Exact SKU: **`FTM927-Q5AB0`**
- [ ] 2. Confirmed physical warehouse stock & dispatch lead time
- [ ] 3. Hardware revision number
- [ ] 4. Shipped firmware version
- [ ] 5. Warranty duration & AU RMA process
- [ ] 6. Manufacturer support / Teltonika RMS / FOTA access
- [ ] 7. Official **RCM** supplier declaration PDF (ACMA)
- [ ] 8. AU **LTE-M (Cat-M1)** compatibility confirmation
- [ ] 9. **Band 28 (700 MHz)** confirmation on exact unit
- [ ] 10. **IPv6** single-stack PDP context configuration confirmation
- [ ] 11. **IPv4v6** dual-stack PDP context configuration confirmation
- [ ] 12. Protocol confirmation (TCP / UDP)
- [ ] 13. **Codec 8 Extended (`0x8E`)** mode confirmation
- [ ] 14. **TLS v1.2 / DTLS** server configuration steps
- [ ] 15. Approved Australian carrier compatibility (Telstra / Optus / 1NCE)

## 3. Approved Alternative Candidates (Do NOT Substitute `FMC130-ME1` or `FMB920`!)
| Alternative SKU | Modem | Band 28 | Notes |
|---|---|---|---|
| **`FMC130-ME3`** | MeiG SLM320-E2 | **Yes** | Cat-1; **no native 464XLAT** — verify IPv4v6 APN or native IPv6 endpoint |
| **`FMC130-MCIB0`** | MeiG SLM320-LA | **Yes** | Cat-1; **no native 464XLAT** — verify IPv4v6 APN or native IPv6 endpoint |
| *`FMC130-ME1`* | MeiG SLM320-E1 | **No** | **DO NOT ORDER for regional AU** |
| *`FMB920`* | 2G GSM only | **No** | **DO NOT ORDER for AU (2G shut down 2016–2018)** |
