-- Additive migration: Fuel Management Reference Module (zero DROP statements)
-- Timestamp: 2026-12-26T12:00:00Z (aligned with host UTC date)

-- Extend fuel_records with additive nullable/defaulted metadata columns
ALTER TABLE "fuel_records"
  ADD COLUMN IF NOT EXISTS "driverId" TEXT,
  ADD COLUMN IF NOT EXISTS "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
  ADD COLUMN IF NOT EXISTS "unit" TEXT NOT NULL DEFAULT 'L',
  ADD COLUMN IF NOT EXISTS "unitPrice" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "paymentMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "receiptUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "notes" TEXT,
  ADD COLUMN IF NOT EXISTS "isFullTank" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "voidedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "voidReason" TEXT,
  ADD COLUMN IF NOT EXISTS "createdBy" TEXT,
  ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;

CREATE INDEX IF NOT EXISTS "fuel_records_tenantId_driverId_at_idx" ON "fuel_records"("tenantId", "driverId", "at" DESC);
CREATE INDEX IF NOT EXISTS "fuel_records_tenantId_fuelType_at_idx" ON "fuel_records"("tenantId", "fuelType", "at" DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fuel_records_driverId_fkey'
  ) THEN
    ALTER TABLE "fuel_records"
      ADD CONSTRAINT "fuel_records_driverId_fkey"
      FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Hardware fuel sensors (calibration & health status)
CREATE TABLE IF NOT EXISTS "fuel_sensors" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "sensorCode" TEXT NOT NULL,
  "sensorType" TEXT NOT NULL DEFAULT 'CAPACITIVE',
  "tankCapacityL" DOUBLE PRECISION NOT NULL DEFAULT 80,
  "unit" TEXT NOT NULL DEFAULT 'L',
  "calibrationStatus" TEXT NOT NULL DEFAULT 'CALIBRATED',
  "calibratedAt" TIMESTAMPTZ(6),
  "healthStatus" TEXT NOT NULL DEFAULT 'HEALTHY',
  "lastReadingAt" TIMESTAMPTZ(6),
  "lastLevelPct" DOUBLE PRECISION,
  "lastVolumeL" DOUBLE PRECISION,
  "errorMessage" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  "deletedAt" TIMESTAMPTZ(6),
  CONSTRAINT "fuel_sensors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_sensors_tenantId_sensorCode_key" ON "fuel_sensors"("tenantId", "sensorCode");
CREATE INDEX IF NOT EXISTS "fuel_sensors_tenantId_vehicleId_idx" ON "fuel_sensors"("tenantId", "vehicleId");
CREATE INDEX IF NOT EXISTS "fuel_sensors_tenantId_healthStatus_idx" ON "fuel_sensors"("tenantId", "healthStatus");
CREATE INDEX IF NOT EXISTS "fuel_sensors_tenantId_deletedAt_idx" ON "fuel_sensors"("tenantId", "deletedAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_sensors_tenantId_fkey') THEN
    ALTER TABLE "fuel_sensors" ADD CONSTRAINT "fuel_sensors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_sensors_vehicleId_fkey') THEN
    ALTER TABLE "fuel_sensors" ADD CONSTRAINT "fuel_sensors_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Immutable raw fuel sensor telemetry readings
CREATE TABLE IF NOT EXISTS "fuel_sensor_readings" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "sensorId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "levelPct" DOUBLE PRECISION NOT NULL,
  "volumeL" DOUBLE PRECISION,
  "rawValue" DOUBLE PRECISION,
  "quality" TEXT NOT NULL DEFAULT 'VALID',
  "source" TEXT NOT NULL DEFAULT 'CAN',
  "recordedAt" TIMESTAMPTZ(6) NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_sensor_readings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fuel_sensor_readings_tenantId_vehicleId_recordedAt_idx" ON "fuel_sensor_readings"("tenantId", "vehicleId", "recordedAt" DESC);
CREATE INDEX IF NOT EXISTS "fuel_sensor_readings_tenantId_sensorId_recordedAt_idx" ON "fuel_sensor_readings"("tenantId", "sensorId", "recordedAt" DESC);
CREATE INDEX IF NOT EXISTS "fuel_sensor_readings_tenantId_quality_idx" ON "fuel_sensor_readings"("tenantId", "quality");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_sensor_readings_tenantId_fkey') THEN
    ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_sensor_readings_sensorId_fkey') THEN
    ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "fuel_sensors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_sensor_readings_vehicleId_fkey') THEN
    ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Fuel adjustments preserving raw records & sensor readings via approval workflow
CREATE TABLE IF NOT EXISTS "fuel_adjustments" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "fuelRecordId" TEXT,
  "sensorId" TEXT,
  "targetDate" TIMESTAMPTZ(6) NOT NULL,
  "previousReading" DOUBLE PRECISION NOT NULL,
  "correctedReading" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'L',
  "delta" DOUBLE PRECISION NOT NULL,
  "reason" TEXT NOT NULL,
  "evidenceUrl" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "requestedBy" TEXT,
  "reviewedBy" TEXT,
  "reviewedAt" TIMESTAMPTZ(6),
  "reviewNote" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "fuel_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_adjustments_tenantId_code_key" ON "fuel_adjustments"("tenantId", "code");
CREATE INDEX IF NOT EXISTS "fuel_adjustments_tenantId_vehicleId_targetDate_idx" ON "fuel_adjustments"("tenantId", "vehicleId", "targetDate" DESC);
CREATE INDEX IF NOT EXISTS "fuel_adjustments_tenantId_status_idx" ON "fuel_adjustments"("tenantId", "status");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_adjustments_tenantId_fkey') THEN
    ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_adjustments_vehicleId_fkey') THEN
    ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_adjustments_fuelRecordId_fkey') THEN
    ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_fuelRecordId_fkey" FOREIGN KEY ("fuelRecordId") REFERENCES "fuel_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fuel_adjustments_sensorId_fkey') THEN
    ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "fuel_sensors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
