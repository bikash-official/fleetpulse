# FleetPulse — GPS & IoT Scalability Design

**Branch / HEAD:** `feat/branded-tracking-domain-multitenant-saas` @ `984da5d`  
**Important Honesty Notice:** All numbers for `100` to `100,000` devices below are **engineering sizing calculations and load-test targets**, **NOT** measured FleetPulse benchmark results. Current verified DB state in `fleetdb` is `957` vehicles, `959` GPS devices, `1,238` position rows, and `0` pending outbox events.

---

## 1. Current GPS Ingestion Architecture (Verified in Source)

```text
Physical GPS Tracker (IPv4/IPv6 cellular)
  ├── Teltonika Codec 8/8E  ──▶ TCP :5027 (native `teltonika-codec8.adapter.ts`)
  ├── Concox GT06           ──▶ TCP :5023 (native `concox-gt06.adapter.ts`)
  ├── JT/T 808-2013/2019    ──▶ TCP :5015 (native `jt808.adapter.ts`)
  └── OsmAnd HTTP           ──▶ HTTP :5055 (`osmand-http.adapter.ts`)
  (+ Optional Traccar 6.18.1 bridge profile: 12 extra ports in `docker-compose.prod.yml`)
        │
        ▼
  GatewayService (`gateway.module.ts`)
    - Never trusts packet tenantId; resolves IMEI via `fp_resolve_device_by_imei()` / DB lookup
    - Dedupe guard (`deviceId:ts:lat:lon` + `telemetry_outbox.dedupeKey @unique`)
    - Single DB transaction: insert `positions` + update `gps_devices`/`vehicles` + insert `telemetry_outbox`
        │
        ▼
  OutboxWorkerService (`outbox-worker.service.ts`, Redis mutex, `MAX_OUTBOX_ATTEMPTS=5`)
    - Calls `discoverPendingEvents(limit)` (private helper; single-node `findMany`, NOT `SKIP LOCKED`)
    - Dispatches BullMQ job (`geofence` + `alerts` + `trip`) & publishes Redis `fleetpulse:positions`
        │
        ▼
  PositionsWsService (`positions-ws.service.ts`) -> `/ws/positions` (HS256 JWT + `sid` revoc.)
```

### Current Bottlenecks Preventing >5,000–10,000 Concurrent Devices
1. **Unpartitioned `positions` heap table (`schema.prisma:434-459`):** 4 secondary btree indexes updated on every single row insert; no time partitioning, no TimescaleDB compression, no retention drop-chunk job (`DELETE` causes heavy bloat/VACUUM lag).
2. **Synchronous per-packet PostgreSQL writes in gateway:** At high concurrency, 1 TCP packet = 1 DB tx across 3+ tables (`positions`, `vehicles`, `gps_devices`, `telemetry_outbox`).
3. **No PgBouncer:** Direct Prisma pools saturate RDS `max_connections` quickly when gateway + API + workers scale horizontally.
4. **Single-worker outbox polling (`setInterval` + single Redis lock):** `OutboxWorkerService` serializes batch draining across **one** replica at a time instead of parallel `FOR UPDATE SKIP LOCKED` workers.
5. **Single-AZ NLB skeleton (`dualstack-gps-nlb.tf`):** `enable_dualstack_nlb = false`, `subnets = [aws_subnet.public_a.id]`, zero `aws_lb_target_group_attachment` resources.
6. **Device authentication:** Standard IMEI-only framing (Teltonika/GT06/JT808 hardware standard!) has **no** mTLS/PSK credential on raw TCP; requires IP/APN private-tunnel allowlisting (e.g., Telstra IoT private APN / IPsec where contracted), rate-limiting per socket/IMEI, and strict unknown-IMEI throttling + anomaly alerts to deter spoofing.
7. **Device command delivery:** Currently relies on Traccar proxy (`telemetry-engine.service.ts`) when `traccarDeviceId != null` and device online; native gateway downlink queues (for Teltonika GPRS commands / GT06 / JT808 `0x8300`/`0x8105` while device is connected) should be explicitly designed per protocol.
8. **Hardware verification status:** Naturelink NL01/NL02 remain `UNVERIFIED_ON_BENCH`; no physical Australian tracker test has been verified inside this audit.

---

## 2. Explicit Capacity & Cost Calculations (Design Targets, Not Benchmarks)

### Core Sizing Assumptions (Stated Explicitly)
- **Average reporting interval:** 1 packet / `30s` active (`10s` peak driving burst, `5 min` parked heartbeat). Blended fleet average = **1 packet / `60s`** (`0.0167 pkt/s/device` = `1,440 pkt/day/device`), **peak burst = 1 packet / `10s`** (`0.1 pkt/s/device`, e.g., 50% fleet moving concurrently = `0.05 pkt/s/device` sustained peak!).
- **Raw wire payload:** ~`180 bytes/packet` avg incl. TCP/IP overhead (`~260 KB/day/device`).
- **PostgreSQL hot row + 4 btree indexes:** ~`550 bytes/row` uncompressed (TimescaleDB/Parquet compressed cold ≈ **10–12%**: ~`60 bytes/row`).
- **Hot retention:** `90 days` online in PostgreSQL; **cold retention:** `2–7 years` in S3 Parquet (AU compliance).
- **AWS Sydney (`ap-southeast-2`) indicative order-of-magnitude list prices** (compute + RDS + ElastiCache + NLB + S3; excludes SMS, maps, engineering labor — verify exact AWS Calculator quotes before committing!).

| Target Fleet Size | Blended Avg PPS | Peak Burst PPS (50% @10s) | Events / Day (Blended) | Raw Wire Bandwidth (Peak) | Hot DB Growth / Day (Uncompressed) | 90-Day Hot Storage (incl. 30% headroom) | 90-Day Compressed (TimescaleDB ~10x) | Outbox/Queue Depth Target (p99) | Indicative Monthly AWS Infra (ap-southeast-2) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **100 devices** | `1.7 pkt/s` | `5 pkt/s` | `144K` | `~7 kbps` | `~79 MB` | `~9.2 GB` | `~0.9 GB` | `< 100` | `~$220–$380 / mo` (pilot/single-AZ) |
| **1,000 devices** | `17 pkt/s` | `50 pkt/s` | `1.44M` | `~72 kbps` | `~0.79 GB` | `~92 GB` | `~9.2 GB` | `< 1,000` | `~$650–$1,100 / mo` (Multi-AZ RDS t4g.med + Redis) |
| **10,000 devices** | `167 pkt/s` | `500 pkt/s` | `14.4M` | `~720 kbps` | `~7.9 GB` | `~924 GB` | `~92 GB` | `< 10,000` | `~$2,400–$4,200 / mo` (r6g/m6g RDS + 2-3 GW tasks + PgBouncer) |
| **50,000 devices** | `833 pkt/s` | `2,500 pkt/s` | `72M` | `~3.6 Mbps` | `~39.6 GB` | `~4.6 TB` | `~460 GB` | `< 50,000` | `~$7,500–$14,000 / mo` (partitioned/Timescale + Kafka/Kinesis/Streams + read replica) |
| **100,000 devices** | `1,667 pkt/s` | `5,000 pkt/s` | `144M` | `~7.2 Mbps` | `~79.2 GB` | `~9.2 TB` | `~920 GB` | `< 100,000` | `~$15,000–$28,000 / mo` (2+ deployment stamps or dedicated TSDB cluster + S3 tiering) |

*(Formula check: `100,000 * 1,440 = 144,000,000 rows/day`; `144M * 550 B = 79.2 GB/day`; `79.2 * 90 * 1.3 ≈ 9.27 TB` uncompressed. Peak BW = `5,000 * 180 B * 8 bits = 7.2 Mbps` — network ingress is tiny; **random IOPS, index bloat, WebSocket fan-out, and geofence CPU** are the real bottlenecks!)*

---

## 3. Scaling Evolution by Tier

### Tier 1: `100 – 2,500` Devices (Phase 6)
- Multi-AZ RDS PostgreSQL 15/16 + PostGIS + **PgBouncer transaction mode**.
- **Native PostgreSQL monthly range partitioning** on `positions` by `fixTime` (or TimescaleDB hypertable if extension supported in chosen RDS/self-managed Postgres; note standard **AWS RDS PostgreSQL does NOT bundle TimescaleDB** — verify managed TigerData/Timescale Cloud vs native Postgres declarative partitioning + `pg_partman`!).
- Replace single Redis mutex in `OutboxWorkerService` with `FOR UPDATE SKIP LOCKED` batched claims (`100` rows/claim).
- Live socket limits: cap max idle TCP sockets & bytes per connection, unknown-IMEI tarpit/drop + per-IP rate limit.

### Tier 2: `2,500 – 25,000` Devices (Phase 6–8)
- Decouple **GPS Gateway Pods** (stateless TCP/UDP listeners behind Multi-AZ dual-stack NLB) from **REST API Pods** — batch-write `positions` (`INSERT ... VALUES (...), (...)` every `100–250 ms` or `100` rows) rather than 1 transaction per packet.
- Introduce **durable stream buffer** (Amazon MSK/Kafka or Amazon SQS/Kinesis or Redis Streams with consumer groups) between Gateway ACK and heavy geofence/trip/alert evaluators so DB maintenance never drops device ACKs.
- Coalesce `vehicles.lastLatitude`/`lastPositionAt` hot-row updates in Redis (flush latest state to Postgres every `1–5s` or on ignition/status transition) to avoid MVCC dead-tuple amplification on `vehicles`!
- Keep cold telemetry (>90d) archived hourly/daily as **partitioned Parquet in S3** (`tenantId=/year=/month=/day=`), queryable on demand via Athena/DuckDB if ever needed.

### Tier 3: `25,000 – 100,000+` Devices (Multi-Stamp)
- Deploy **2+ regional / shard deployment stamps** (Azure Deployment Stamps pattern — max ~50k devices per stamp for blast-radius control).
- Separate **read replicas** for historical playback, reports, and executive dashboards so heavy analytical scans never starve ingestion primary IOPS.
- Use **spatial caching** (tile/R-tree geofence index in memory per tenant) instead of per-packet PostGIS SQL queries!

---

## 4. Load-Test Plan (Required Before Claiming Any Tier Capacity)

Using the existing `gps-simulator` / synthetic load generator in an **isolated staging environment** (NEVER `fleetdb`!):
- **Profiles:** Ramp `100 → 1,000 → 10,000 → 50,000 → 100,000` virtual devices across mixed Teltonika/GT06/JT808/OsmAnd frames, including `10%` malformed bytes, `5%` duplicate replays, `5%` out-of-order delayed bursts (simulating cellular dead-zone reconnect storms!), and concurrent WebSocket viewers.
- **Pass Thresholds:** Packet ACK p99 `< 250 ms`, ingest-to-WS latency p99 `< 2 s`, `0` lost ACKed packets, `0` cross-tenant events, outbox lag returns to `0` within `< 5 min` post-storm, DB CPU `< 70%`, zero OOM/connection-pool timeouts.
- **Device Security Tests:** Unknown-IMEI flood (must shed load cleanly without starving known devices), spoofed `tenantId` in HTTP/JSON packets (must ignore), offline/stale detection hysteresis, and reconnect-storm backoff validation.
