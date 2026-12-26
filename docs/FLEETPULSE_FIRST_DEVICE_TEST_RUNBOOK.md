# FleetPulse — First Physical Device Test Runbook (Phase 13)

> **Status: `READY FOR EXECUTION — ALL 21 PHYSICAL CASES UNVERIFIED`.**  
> **Never send remote vehicle commands or mark cases passed without redacted packet/DB/screenshot evidence.**

## 1. Approved Native-Only Pilot Configuration
```bash
NODE_ENV=production
STRICT_AUTH=true
ALLOW_HEADER_TENANT=false
DISABLE_POLLER=true            # Bypasses Traccar (:8082 HTTP 401 tracked separately)
GATEWAY_ENABLED=true           # Starts native TCP listeners independently
GATEWAY_TELTONIKA_PORT=6027
GATEWAY_CONCOX_PORT=6023
GATEWAY_OSMAND_TOKEN=<managed-secret>
JWT_SECRET=<64-char-random-hex>
DATA_ENCRYPTION_KEY=<64-char-random-hex>
```

## 2. Step-by-Step Commissioning Sequence
1. Register the exact 15-digit IMEI + SIM ICCID (no password in docs!) in `/onboarding` under the pilot tenant.
2. Insert activated AU IoT SIM into **`FTM927-Q5AB0`** (or **`FMC130-ME3`/`MCIB0`**), connect 12V bench power outdoors with clear sky view.
3. Configure device via Teltonika Configurator: confirmed APN (`telstra.iot` or `telstra.m2m`), server `gps.<domain>`, port `6027`, TCP (or UDP if approved), **Codec 8 Extended**, `30s` moving / `300s` stopped, UTC clock.
4. Execute **21 Acceptance Cases** from [PHYSICAL_TEST_A_EXECUTION_REPORT.md](./PHYSICAL_TEST_A_EXECUTION_REPORT.md):
   - Connection, IMEI handshake, tenant auth, initial valid fix, multi-AVL frame, CRC-16/IBM, 4B ACK (`0x0000000N`), `positions` row, `vehicles.lastPositionAt`, `telemetry_outbox` = `PROCESSED`, WS event, map pin, history playback, cellular drop, auto-reconnect, buffered backlog, out-of-order safety, duplicate drop, server restart recovery, geofence ENTER/EXIT, overspeed alert.
5. Capture redacted logs, DB IDs, and dashboard screenshots into `PHYSICAL_TEST_A_EXECUTION_REPORT.md`.

## 3. Operational Incident & Recovery Procedure
| Incident | Immediate Action | Verification |
|---|---|---|
| Outbox `FAILED` dead-letters rising | `GET /api/gateway/outbox/stats`; inspect `lastError`; fix root cause; call `POST /api/gateway/outbox/replay-failed` (`limit <= 100`, audited) | `FAILED == 0`, `PROCESSED` climbing |
| Device stuck `OFFLINE` | Check `/gateway` (`lastCommunicationAt` vs `lastValidPositionAt`), SIM status, APN, DNS `A`/`AAAA`, sky view | State transitions `OFFLINE → ONLINE` |
| Redis outage | App stays up; outbox remains DB-authoritative; monitor `/api/health` and reconnect alerts | Redis ping OK; mutex acquired |
| Database outage / corruption | Pause ingestion (`GATEWAY_ENABLED=false`); restore from RDS PITR or S3 `pg_dump` | Row counts & checksums match |
| Suspected token/secret leak | Immediately revoke key in provider dashboard, rotate Secrets Manager values, inspect `audit_logs` | Old credential rejected `401` |
