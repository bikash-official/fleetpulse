-- Additive migration: Enterprise Device & Vehicle Management Hierarchy extensions
-- Safe on existing databases: ADD COLUMN IF NOT EXISTS + nullable FK + non-destructive indexes.
-- Does NOT rename core tables, does NOT delete rows, does NOT modify historical migrations.

ALTER TABLE "branches"
  ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'Australia/Sydney',
  ADD COLUMN IF NOT EXISTS "contactPerson" TEXT;

ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "branchId" TEXT;

CREATE INDEX IF NOT EXISTS "vehicles_tenantId_branchId_idx"
  ON "vehicles"("tenantId", "branchId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_branchId_fkey'
  ) THEN
    ALTER TABLE "vehicles"
      ADD CONSTRAINT "vehicles_branchId_fkey"
      FOREIGN KEY ("branchId") REFERENCES "branches"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "gps_devices"
  ADD COLUMN IF NOT EXISTS "serverPort" INTEGER,
  ADD COLUMN IF NOT EXISTS "apn" TEXT,
  ADD COLUMN IF NOT EXISTS "apnUsername" TEXT,
  ADD COLUMN IF NOT EXISTS "apnPassword" TEXT,
  ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "expiryDate" TIMESTAMPTZ(6);

ALTER TABLE "gps_device_models"
  ADD COLUMN IF NOT EXISTS "defaultServerHost" TEXT,
  ADD COLUMN IF NOT EXISTS "supportedSensors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "vehicle_sensor_bindings"
  ADD COLUMN IF NOT EXISTS "connectedSensorId" TEXT;
