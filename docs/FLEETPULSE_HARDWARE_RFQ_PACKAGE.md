# FleetPulse — Hardware RFQ Package (Phase 13)

> **Status: `DOCUMENT PREPARED — NOT SENT`.** Zero emails sent, zero purchase orders placed.  
> **`FTM927-Q5AB0` remains `SUPPLY_UNCONFIRMED` until written distributor confirmation is received.**

## 1. Requested Hardware
- **Primary Pilot SKU (Qty: 1–2 samples):** **Teltonika `FTM927-Q5AB0`**
- **Approved Alternatives (only if FTM927 unavailable):** **Teltonika `FMC130-ME3`** or **Teltonika `FMC130-MCIB0`**
- **Explicitly Excluded:**
  - `FMC130-ME1` — **DO NOT substitute** (lacks LTE Band 28 / 700 MHz).
  - `FMB920` — **DO NOT quote** (2G GSM only; incompatible with Australian networks).

## 2. Mandatory 20-Point Distributor Confirmation Table
| # | Requirement | Status |
|---|---|---|
| 1 | Exact SKU confirmation (`FTM927-Q5AB0`) | Pending written reply |
| 2 | Current physical Australian warehouse stock | Pending |
| 3 | Quantity availability (1–2 pilot, future 50–100) | Pending |
| 4 | Hardware revision | Pending |
| 5 | Shipped firmware version | Pending |
| 6 | Quectel `BG95-M6` modem confirmation | Pending |
| 7 | `AG3335` GNSS receiver confirmation | Pending |
| 8 | LTE Cat-M1 and Cat-NB2 support | Pending |
| 9 | **LTE Band 28 (700 MHz)** confirmation | Pending |
| 10 | **IPv6** single-stack and **IPv4v6** dual-stack PDP support | Pending |
| 11 | **Codec 8 Extended (`0x8E`)** support | Pending |
| 12 | TCP and UDP transport support | Pending |
| 13 | TLS v1.2 / DTLS capability | Pending |
| 14 | **Australian RCM** compliance declaration PDF | Pending |
| 15 | Australian carrier compatibility (Telstra / Optus / 1NCE) | Pending |
| 16 | Warranty period & local AU RMA process | Pending |
| 17 | Lead time (dispatch & transit) | Pending |
| 18 | Shipping cost to Sydney NSW, Australia | Pending |
| 19 | Manufacturer support / Teltonika Configurator / FOTA / RMS access | Pending |
| 20 | Unit price, MOQ, currency (AUD/USD), and GST breakdown | Pending |

## 3. Ready-to-Send Email Draft *(DO NOT SEND WITHOUT OWNER APPROVAL)*

```text
Subject: RFQ — Teltonika FTM927-Q5AB0 (Pilot Qty 2) — Technical & RCM Confirmation (Australia)

Hello Sales / Technical Team,

We are preparing a controlled Australian GPS telematics pilot in Sydney and would like a formal written quotation for 1–2 pilot sample units of:

  Primary SKU: Teltonika FTM927-Q5AB0
  Approved alternatives (only if FTM927-Q5AB0 is unavailable): FMC130-ME3 or FMC130-MCIB0
  (Please DO NOT substitute FMC130-ME1 or FMB920.)

Before we raise a purchase order, please confirm in writing:
1. Exact SKU, current physical AU stock, quantity availability, and lead time
2. Hardware revision and shipped firmware version
3. Modem module (Quectel BG95-M6) and GNSS receiver (AG3335)
4. LTE Cat-M1 / Cat-NB2 and LTE Band 28 (700 MHz) support
5. PDP context support for IPv6 single-stack and IPv4v6 dual-stack
6. Codec 8 Extended (0x8E), TCP, UDP, and TLS/DTLS support
7. Australian RCM compliance certificate PDF (ACMA)
8. Compatibility with Australian carriers (Telstra IoT / Optus IoT / 1NCE)
9. Warranty terms, AU RMA process, and Teltonika RMS/FOTA/Configurator access
10. Unit price (AUD), GST, MOQ, and shipping to Sydney NSW (2000)

Thank you,
Bikash Kumar Yadav / FleetPulse
```
