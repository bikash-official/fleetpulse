# Teltonika FTM927-Q5AB0 — Australia Hardware Preparation Checklist (Phase 10)

> **Status: `SPECIFICATION_VERIFIED` / `SERVER_PROTOCOL_VERIFIED` / `SUPPLY_UNCONFIRMED` / `PHYSICAL_BENCH_UNVERIFIED`**  
> Do **not** purchase bulk units or claim Australian commercial readiness until distributor stock, firmware, APN, and Bench Test A pass on a physical sample.

## 1. Verified Hardware Profile
- **Order Code:** `FTM927-Q5AB0`
- **Cellular Modem:** Quectel `BG95-M6` (Cat-M1 / NB2 / legacy GSM EGPRS — **note: AU 2G & 3G are shut down; GSM fallback is NOT usable in Australia**)
- **GNSS Receiver:** `AG3335` 75-channel (GPS/GLONASS/Galileo/BeiDou + Dead Reckoning)
- **Band 28 (700 MHz):** Supported on **LTE FDD Cat-M1** (`B1/2/3/4/5/8/12/13/18/19/20/25/26/27/B28/66/85`) and **Cat-NB2** (`B1/2/3/4/5/8/12/13/18/19/20/25/B28/66/71/85`)
- **Power:** 10–30V DC input + 170 mAh Li-Ion 3.7V backup battery
- **Protocol / Security:** **Codec 8 Extended**, TCP/UDP, TLS/DTLS, Teltonika FOTA Web / RMS
- **Regulatory:** RCM (Australia/New Zealand) compliance listed in manufacturer docs — request official RCM supplier declaration before bulk deployment

## 2. Telstra APN & July 2026 IPv6 Transition Verification
- **`telstra.iot`** vs **`telstra.m2m`**: Telstra positions `telstra.iot` specifically for LTE-M / NB-IoT LPWAN plans, while `telstra.m2m` is the broader enterprise M2M APN. **`telstra.internet` is NOT recommended / blocked on IoT plans.** **Never hardcode an APN** — confirm the exact APN printed on the SIM contract/portal before configuring devices.
- **IPv6 Single-Stack (July 1, 2026):** Do **not** assume 464XLAT is needed where native IPv6 works, and do **not** assume IPv6 works solely because the chipset supports it. Verify on the physical `FTM927-Q5AB0` sample:
  1. PDP context `IPV6` vs `IPV4V6` acquisition.
  2. DNS `AAAA` resolution for `gps.<your-domain>`.
  3. TCP handshake + Codec 8E ACK over native IPv6.
  4. Automatic reconnection after cellular drop.

## 3. Pre-Purchase Confirmation Questions for Australian Distributor
1. Confirm exact order code `FTM927-Q5AB0`, stock lead time, and MOQ.
2. Confirm shipped hardware revision and supported Teltonika Configurator / firmware release.
3. Confirm Australian RCM certificate PDF for the exact unit SKU.
4. Confirm whether the Telstra/Optus/1NCE pilot SIM supports `IPv4v6` dual-stack or `IPv6` single-stack on `telstra.iot` / `telstra.m2m`.
