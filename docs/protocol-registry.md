# FleetPulse — Protocol Registry Reference

**Updated:** 2026-12-27 | **Migration:** `20270102_protocol_registry` | **Seed:** `backend/prisma/seed-protocol-registry.mjs`

## 1. API Endpoints

| Method | Path | Query Filters | Purpose |
|---|---|---|---|
| `GET` | `/api/protocols` | `engine=NATIVE\|TRACCAR_BRIDGE\|PENDING`, `env=PROD\|DEV` | Returns all 15 `ProtocolFamily` rows with active `IngestionEndpoint[]` and model counts. |
| `GET` | `/api/protocols/:code` | — | Looks up canonical `code` **or** legacy alias (`concox` → `gt06`, `queclink` → `gl200`, `huabao` → `jt808`). |
| `GET` | `/api/device-models` | `brand`, `protocol`, `auBand28=true\|false`, `lifecycleStatus`, `search` | Returns `GpsDeviceModel` rows joined with `protocolFamily.endpoints`. |

## 2. Canonical 15 Protocol Families

| Code | Aliases | Engine | Default Transport | PROD Port | DEV Port | Verification Note |
|---|---|---|---|---|---|---|
| `teltonika` | — | `NATIVE` | `TCP` | `5027` | `6027` | Codec 8 / 8E, CRC-16/IBM; excluded from Traccar |
| `gt06` | `concox` | `NATIVE` | `TCP` | `5023` | `6023` | `0x7878`/`0x7979`, CRC-ITU X.25; excluded from Traccar |
| `jt808` | `huabao`, `jt/t808` | `NATIVE` | `TCP` | `5015` | `6015` | `0x7e…0x7e`, XOR-8; native adapter in `backend/src/gateway/protocols/jt808/` |
| `osmand` | `fp-http` | `NATIVE` | `HTTP` | `5055` | `3011` | `POST /api/gateway/ingest/osmand` (`GATEWAY_OSMAND_TOKEN` required in prod) |
| `gl200` | `queclink` | `TRACCAR_BRIDGE` | `TCP` (+UDP) | `5004` | — | Traccar `6.18.1` verified |
| `calamp` | `lmdirect` | `TRACCAR_BRIDGE` | **`UDP`** | **`5082`** | — | **UDP-only** in Traccar `6.18.1` (NOT `5013`!) |
| `ruptela` | — | `TRACCAR_BRIDGE` | `TCP` | `5046` | — | Traccar `6.18.1` verified |
| `meitrack` | — | `TRACCAR_BRIDGE` | `TCP` (+UDP) | `5020` | — | Traccar `6.18.1` verified |
| `h02` | `sinotrack` | `TRACCAR_BRIDGE` | `TCP` (+UDP) | **`5013`** | — | Traccar `6.18.1` verified (`*HQ...#`) |
| `gps103` | `coban`, `tk103` | `TRACCAR_BRIDGE` | `TCP` (+UDP) | `5001` | — | Traccar `6.18.1` verified (verify 4G SKU) |
| `suntech` | — | `TRACCAR_BRIDGE` | `TCP` | `5011` | — | Traccar `6.18.1` verified |
| `galileo` | `galileosky` | `TRACCAR_BRIDGE` | `TCP` | `5034` | — | Traccar `6.18.1` verified |
| `t800x` | `topflytech` | `TRACCAR_BRIDGE` | `TCP` (+UDP) | `5094` | — | Traccar `6.18.1` verified |
| `eelink` | — | `TRACCAR_BRIDGE` | `TCP` (+UDP) | `5064` | — | Traccar `6.18.1` verified |
| `watch` | `tk911` | `TRACCAR_BRIDGE` | `TCP` | `5093` | — | Traccar `6.18.1` verified |

## 3. Honesty Policy (No Fabricated 311-Row Catalog)

Only verified models (`12` existing + `2` Naturelink `UNVERIFIED_ON_BENCH`) are seeded. Additional models are added organically as physical hardware specifications or raw packet captures are confirmed.

## 4. CalAmp Port Verification Note

Earlier internal notes mistakenly assigned `5013` to CalAmp. Verification against both `traccar.org` documentation and live `traccar/traccar:6.18.1` sockets (`/proc/net/tcp6` & `/proc/net/udp6`) confirmed:
- `calamp` (`calamp.port`) = **`5082` (UDP-only)**
- `h02` (`h02.port`) = **`5013` (TCP + UDP)**
