-- Additive-only Phase 8 migration: data provenance, canonical 4-dimension device status, telemetry outbox
-- Zero DROP / TRUNCATE / destructive changes.

ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "dataSource" TEXT NOT NULL DEFAULT 'LIVE';
ALTER TABLE "positions" ADD COLUMN IF NOT EXISTS "dataSource" TEXT NOT NULL DEFAULT 'LIVE';
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "dataSource" TEXT NOT NULL DEFAULT 'LIVE';
ALTER TABLE "sim_data_usage" ADD COLUMN IF NOT EXISTS "dataSource" TEXT NOT NULL DEFAULT 'LIVE';

ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "reportingIntervalSec" INTEGER NOT NULL DEFAULT 60;
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "gpsStaleThresholdSec" INTEGER NOT NULL DEFAULT 300;
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "deviceProfile" TEXT NOT NULL DEFAULT 'CONTINUOUS';
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "communicationStatus" TEXT NOT NULL DEFAULT 'NEVER_CONNECTED';
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "gpsStatus" TEXT NOT NULL DEFAULT 'NEVER_RECEIVED';
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "powerStatus" TEXT NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "cellularStatus" TEXT NOT NULL DEFAULT 'UNKNOWN';
ALTER TABLE "device_heartbeats" ADD COLUMN IF NOT EXISTS "dataSource" TEXT NOT NULL DEFAULT 'LIVE';

CREATE INDEX IF NOT EXISTS "device_heartbeats_tenantId_communicationStatus_idx"
  ON "device_heartbeats"("tenantId", "communicationStatus");

CREATE TABLE IF NOT EXISTS "telemetry_outbox" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "dedupeKey" TEXT,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "processedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telemetry_outbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "telemetry_outbox_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "telemetry_outbox_dedupeKey_key" ON "telemetry_outbox"("dedupeKey");
CREATE INDEX IF NOT EXISTS "telemetry_outbox_status_createdAt_idx" ON "telemetry_outbox"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "telemetry_outbox_tenantId_status_idx" ON "telemetry_outbox"("tenantId", "status");
