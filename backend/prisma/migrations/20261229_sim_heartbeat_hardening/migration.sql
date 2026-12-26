-- Additive-only migration: SIM Management enhancements, SimDataUsage, DeviceHeartbeat, Position index
-- Zero DROP / TRUNCATE / destructive changes.

-- 1. Extend sim_carriers with metadata columns
ALTER TABLE "sim_carriers" ADD COLUMN IF NOT EXISTS "supportedTechnologies" JSONB;
ALTER TABLE "sim_carriers" ADD COLUMN IF NOT EXISTS "apnDefaults" JSONB;
ALTER TABLE "sim_carriers" ADD COLUMN IF NOT EXISTS "contactEmail" TEXT;
ALTER TABLE "sim_carriers" ADD COLUMN IF NOT EXISTS "website" TEXT;

-- 2. Extend sim_cards with phoneNumber, APN creds, vehicle link, notes, soft delete
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "phoneNumber" TEXT;
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "apnUser" TEXT;
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "apnPassword" TEXT;
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "assignedToVehicleId" TEXT;
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "sim_cards" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMPTZ(6);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sim_cards_assignedToVehicleId_fkey'
  ) THEN
    ALTER TABLE "sim_cards"
      ADD CONSTRAINT "sim_cards_assignedToVehicleId_fkey"
      FOREIGN KEY ("assignedToVehicleId") REFERENCES "vehicles"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "sim_cards_tenantId_deletedAt_idx" ON "sim_cards"("tenantId", "deletedAt");
CREATE INDEX IF NOT EXISTS "sim_cards_tenantId_expiresAt_idx" ON "sim_cards"("tenantId", "expiresAt");

-- 3. New table: sim_data_usage
CREATE TABLE IF NOT EXISTS "sim_data_usage" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "simCardId" TEXT NOT NULL,
  "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "bytesUsed" BIGINT NOT NULL DEFAULT 0,
  "bytesRemaining" BIGINT NOT NULL DEFAULT 0,
  "billingPeriodStart" TIMESTAMPTZ(6) NOT NULL,
  "billingPeriodEnd" TIMESTAMPTZ(6) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sim_data_usage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sim_data_usage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "sim_data_usage_simCardId_fkey" FOREIGN KEY ("simCardId") REFERENCES "sim_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "sim_data_usage_tenantId_simCardId_timestamp_idx"
  ON "sim_data_usage"("tenantId", "simCardId", "timestamp" DESC);

-- 4. New table: device_heartbeats
CREATE TABLE IF NOT EXISTS "device_heartbeats" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "expectedIntervalSec" INTEGER NOT NULL DEFAULT 180,
  "lastHeartbeatAt" TIMESTAMPTZ(6),
  "lastValidPositionAt" TIMESTAMPTZ(6),
  "missedHeartbeats" INTEGER NOT NULL DEFAULT 0,
  "batteryPct" DOUBLE PRECISION,
  "tcpConnected" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'NEVER_CONNECTED',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "device_heartbeats_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "device_heartbeats_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "device_heartbeats_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "gps_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "device_heartbeats_deviceId_key" ON "device_heartbeats"("deviceId");
CREATE INDEX IF NOT EXISTS "device_heartbeats_tenantId_status_idx" ON "device_heartbeats"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "device_heartbeats_tenantId_lastHeartbeatAt_idx"
  ON "device_heartbeats"("tenantId", "lastHeartbeatAt" DESC);

-- 5. Additive performance index on positions
CREATE INDEX IF NOT EXISTS "positions_vehicleId_fixTime_idx" ON "positions"("vehicleId", "fixTime" DESC);
