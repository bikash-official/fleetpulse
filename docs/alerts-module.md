# Alerts Module (`AlertsModule` & `/alerts`)

Supports 11 rule types: `OVERSPEED`, `GEOFENCE_IN`, `GEOFENCE_OUT`, `IGNITION_ON`, `IGNITION_OFF`, `POWER_CUT`, `TOW`, `IDLE`, `BATTERY_LOW`, `DISCONNECTED`, `SOS`.

## Endpoints
- `GET /api/alerts?priority&ack` — Filtered tenant alerts with delivery history.
- `GET /api/alerts/counts` — Live High / Medium / Low unacknowledged counts powering the topbar bell.
- `POST /api/alerts/:id/ack` — Marks alert acknowledged with operator identity & timestamp.
- `GET/POST/PATCH/DELETE /api/alerts/rules` — Manages alert thresholds & notification channels (`EMAIL`/`SMS`/`PUSH`).

## Queue Processing
When Redis is available, incoming positions from the 5s poller enqueue jobs onto the BullMQ queue `fleetpulse-alerts` for asynchronous rule evaluation and `AlertDelivery` persistence.

## Delivery Adapters (Task 3)
- **Email (`SesEmailAdapter`)**: AWS SES (`ap-southeast-2`), writes every send to `email_logs`, uses local mock mode when `AWS_SES_REGION` / `AWS_SES_FROM` are unset.
- **SMS (`TwilioSmsAdapter`)**: Twilio AU with sender ID `"FleetPulse"`, uses local mock mode when `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` are unset.
- **Push (`PushStubAdapter`)**: SNS/FCM interface stub.
- **Test Send Endpoint**: `POST /api/alerts/rules/:id/test-send` triggers multi-channel delivery and returns per-channel receipts.
