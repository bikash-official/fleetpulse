# FleetPulse — Phase 14 Performance & Scalability Report

- **Date:** 2026-12-27
- **Environment:** Local Windows Docker Desktop (`postgres:15-alpine`, `redis:7-alpine`, Node.js `v24.13.1`)
- **Database Safety:** Zero synthetic rows written to `fleetdb` (`957` benchmark vehicles intact).

## 1. Isolated Large-Scale Telemetry Decode Benchmark (`phase14-telemetry-bench.mjs`)

Pipeline measured: **Teltonika Codec 8 binary frame decode + CRC-16/IBM verify + `PacketReliabilityGuard.evaluate()` + `normalizeFromPacket()` (23-field provenance envelope)**.

| Simulated Devices | Accepted | Total Time | Throughput | p50 Latency | p95 Latency | p99 Latency | Heap Delta | RSS | CPU Time |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `100` | `100` | `22.50 ms` | `4,445 pkt/s` | `0.0545 ms` | `0.5709 ms` | `8.4517 ms` | `+0.41 MB` | `55.7 MB` | `78 ms` |
| `500` | `500` | `50.41 ms` | `9,919 pkt/s` | `0.0388 ms` | `0.2620 ms` | `1.2968 ms` | `+1.18 MB` | `60.3 MB` | `62 ms` |
| `1,000` | `1,000` | `55.09 ms` | `18,154 pkt/s` | `0.0376 ms` | `0.0949 ms` | `0.3237 ms` | `+0.48 MB` | `60.3 MB` | `47 ms` |
| `5,000` | `5,000` | `307.73 ms` | **`16,248 pkt/s`** | `0.0343 ms` | `0.1164 ms` | `0.4157 ms` | **`+3.36 MB`** | `75.2 MB` | `501 ms` |

> **Honesty Caveat:** These benchmarks measure **in-process CPU decode/validation/normalization only**. Full end-to-end TCP-socket + PostgreSQL transaction + Redis pub/sub + WebSocket broadcast throughput at 1,000–5,000 concurrent live sockets remains **`UNVERIFIED`** until staged load testing runs on dedicated infrastructure (e.g., AWS Sydney).

## 2. Live API Response Latency (`fleetdb`, `957` vehicles, 3 samples each)

| Endpoint | Samples (ms) | Notes |
|---|---|---|
| `GET /api/dashboard/metrics` | `[22.1, 27.8, 19.6]` | Indexed `groupBy` / `count` |
| `GET /api/dashboard/vehicles` (`957` rows) | `[541.2, 491.4, 455.4]` | Includes device + SIM relations + masking |
| `GET /api/admin/system-health` | `[187.0, 142.0, 126.7]` | Live PG (`10.14 ms`), Redis (`3.34 ms`), Traccar HTTP probe |

## 3. Scale Architecture Notes
- **Bounded playback:** `GET /api/trips/playback` caps results at `5,000` points with explicit `truncated` flag.
- **Map rendering:** `LiveMap.tsx` renders unclustered vehicles on WebGL canvas (`symbol` layer) with clustering below zoom `12` — zero DOM marker bloat.
- **Historical growth recommendation:** Partition `positions` monthly by `fixTime` once row counts exceed ~10M rows and retain hot partitions in PostgreSQL with cold S3 archival.
