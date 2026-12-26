# FleetPulse CloudWatch Monitoring & Alerting (`ap-southeast-2`)

Route all alarms to SNS topic `fleetpulse-ops-alerts` (email + SMS paging).

| Alarm | Metric | Threshold | Action |
|---|---|---|---|
| High App CPU | `AWS/EC2 CPUUtilization` | `> 80%` for 5 min | Scale EC2 or inspect poller loop |
| RDS Low Storage | `AWS/RDS FreeStorageSpace` | `< 15%` (15 GB) | Expand gp3 volume |
| Telemetry Ingest Drop | Custom `FleetPulse/PositionsPerMin` | Drop `> 50%` vs 1h avg | Check port `5000-5150` SG / Traccar container |
| API 5xx Spike | `FleetPulse/Http5xxCount` | `> 10` in 5 min | Inspect Observe trace & rollback |
| BullMQ Queue Depth | Custom `FleetPulse/AlertQueueWaiting` | `> 500` jobs for 5 min | Scale alert worker concurrency |
