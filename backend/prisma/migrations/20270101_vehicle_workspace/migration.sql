-- Additive migration: 20270101_vehicle_workspace
-- Zero DROP statements. Safe against existing 957-vehicle benchmark database.

DO $$ BEGIN
  CREATE TYPE "VehicleCategory" AS ENUM ('MOVABLE', 'IMMOVABLE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PermitType" AS ENUM ('STANDARD', 'HEAVY_MASS', 'OVER_DIMENSION', 'DANGEROUS_GOODS', 'CROSS_BORDER', 'COLD_CHAIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "CostBasedOn" AS ENUM ('DISTANCE', 'DURATION');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SensorArrayMode" AS ENUM ('SINGLE', 'MULTIPLE', 'NONE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "EngineWorkHourMode" AS ENUM ('IGNITION', 'MOVEMENT', 'COMBINED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SpeedDetectionSource" AS ENUM ('FROM_DEVICE', 'FROM_SERVER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SensorConnectionType" AS ENUM ('ANALOG', 'DIGITAL', 'CAN', 'IBUTTON', 'RFID', 'BLE', 'WIRELESS');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SensorReadingType" AS ENUM ('DIRECT', 'DERIVED', 'ACCUMULATED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ViewMode" AS ENUM ('FULL', 'CUSTOMER_SIMPLE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extend tenants & users with ViewMode preference
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "viewMode" "ViewMode" NOT NULL DEFAULT 'FULL';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "viewMode" "ViewMode";

-- Extend vehicles with full Profile & General workspace fields (all nullable or defaulted)
ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "vehicleCategory" "VehicleCategory" DEFAULT 'MOVABLE',
  ADD COLUMN IF NOT EXISTS "color" TEXT,
  ADD COLUMN IF NOT EXISTS "dvirTemplateId" TEXT,
  ADD COLUMN IF NOT EXISTS "manufactureDate" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "installationDate" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "disposalDate" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "purchaseDate" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "purchaseAmount" DECIMAL(14,2),
  ADD COLUMN IF NOT EXISTS "weightCapacityKg" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "gpsWarrantyYears" INTEGER,
  ADD COLUMN IF NOT EXISTS "measurementTolerancePct" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "companyAverageL100Km" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "permitType" "PermitType",
  ADD COLUMN IF NOT EXISTS "externalBatteryVoltage" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "nationalRegistryNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "distanceBasedFuelConsumptionKm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "durationBasedFuelConsumptionMin" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "fuelIdlingConsumptionLph" DECIMAL(6,2) NOT NULL DEFAULT 1.89,
  ADD COLUMN IF NOT EXISTS "engineNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "consumptionTolerancePct" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "lbsDetectionRadiusM" INTEGER,
  ADD COLUMN IF NOT EXISTS "engineHourHrs" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "passengerSeats" INTEGER,
  ADD COLUMN IF NOT EXISTS "costBasedOn" "CostBasedOn" NOT NULL DEFAULT 'DISTANCE',
  ADD COLUMN IF NOT EXISTS "rfidTimeoutSec" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN IF NOT EXISTS "sleepModeDurationMin" INTEGER,
  ADD COLUMN IF NOT EXISTS "minimumWorkingHours" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "minimumDistanceKm" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "weightSensorType" "SensorArrayMode" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "fuelSensorType" "SensorArrayMode" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "gSensorEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "engineWorkHourConsideration" "EngineWorkHourMode" NOT NULL DEFAULT 'IGNITION',
  ADD COLUMN IF NOT EXISTS "unitOfDistance" TEXT NOT NULL DEFAULT 'km',
  ADD COLUMN IF NOT EXISTS "deviceTimezone" TEXT NOT NULL DEFAULT 'Australia/Sydney',
  ADD COLUMN IF NOT EXISTS "ignBasedOnSpeed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "distanceCounterKm" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Create vehicle groups
CREATE TABLE IF NOT EXISTS "vehicle_groups" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "color" TEXT NOT NULL DEFAULT '#1D4ED8',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vehicle_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vehicle_groups_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_groups_tenantId_name_key" ON "vehicle_groups"("tenantId", "name");
CREATE INDEX IF NOT EXISTS "vehicle_groups_tenantId_idx" ON "vehicle_groups"("tenantId");

CREATE TABLE IF NOT EXISTS "vehicle_group_members" (
  "id" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vehicle_group_members_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vehicle_group_members_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "vehicle_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vehicle_group_members_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_group_members_groupId_vehicleId_key" ON "vehicle_group_members"("groupId", "vehicleId");
CREATE INDEX IF NOT EXISTS "vehicle_group_members_vehicleId_idx" ON "vehicle_group_members"("vehicleId");

-- Create shift groups & shifts
CREATE TABLE IF NOT EXISTS "shift_groups" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shift_groups_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shift_groups_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "shift_groups_tenantId_name_key" ON "shift_groups"("tenantId", "name");
CREATE INDEX IF NOT EXISTS "shift_groups_tenantId_idx" ON "shift_groups"("tenantId");

CREATE TABLE IF NOT EXISTS "shifts" (
  "id" TEXT NOT NULL,
  "shiftGroupId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "startAt" TEXT NOT NULL,
  "endAt" TEXT NOT NULL,
  "daysMask" INTEGER NOT NULL DEFAULT 127,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shifts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shifts_shiftGroupId_fkey" FOREIGN KEY ("shiftGroupId") REFERENCES "shift_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "shifts_shiftGroupId_name_key" ON "shifts"("shiftGroupId", "name");

-- Extend gps_devices
ALTER TABLE "gps_devices"
  ADD COLUMN IF NOT EXISTS "serverAddress" TEXT,
  ADD COLUMN IF NOT EXISTS "deviceAccuracyToleranceM" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "distanceVariationPct" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "speedDetectionSource" "SpeedDetectionSource" NOT NULL DEFAULT 'FROM_DEVICE',
  ADD COLUMN IF NOT EXISTS "satelliteImei" TEXT,
  ADD COLUMN IF NOT EXISTS "secondarySimNumber" TEXT,
  ADD COLUMN IF NOT EXISTS "shiftGroupId" TEXT;

DO $$ BEGIN
  ALTER TABLE "gps_devices"
    ADD CONSTRAINT "gps_devices_shiftGroupId_fkey"
    FOREIGN KEY ("shiftGroupId") REFERENCES "shift_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Extend documents with nullable vehicleId FK
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "vehicleId" TEXT;
CREATE INDEX IF NOT EXISTS "documents_vehicleId_idx" ON "documents"("vehicleId");
DO $$ BEGIN
  ALTER TABLE "documents"
    ADD CONSTRAINT "documents_vehicleId_fkey"
    FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Sensor catalog & per-vehicle bindings
CREATE TABLE IF NOT EXISTS "sensor_catalog" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'GENERAL',
  "connectionType" "SensorConnectionType" NOT NULL,
  "readingType" "SensorReadingType" NOT NULL DEFAULT 'DIRECT',
  "workHourCalculable" BOOLEAN NOT NULL DEFAULT false,
  "calibrationRequired" BOOLEAN NOT NULL DEFAULT false,
  "defaultUnit" TEXT,
  "protocolRef" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sensor_catalog_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sensor_catalog_code_key" ON "sensor_catalog"("code");
CREATE INDEX IF NOT EXISTS "sensor_catalog_connectionType_idx" ON "sensor_catalog"("connectionType");

CREATE TABLE IF NOT EXISTS "vehicle_sensor_bindings" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "vehicleId" TEXT NOT NULL,
  "sensorCatalogId" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "connectionType" "SensorConnectionType" NOT NULL,
  "readingType" "SensorReadingType" NOT NULL DEFAULT 'DIRECT',
  "workHourCalculation" BOOLEAN NOT NULL DEFAULT false,
  "calibrationJson" JSONB,
  "channelNo" INTEGER NOT NULL DEFAULT 1,
  "unit" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vehicle_sensor_bindings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vehicle_sensor_bindings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "vehicle_sensor_bindings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "vehicle_sensor_bindings_sensorCatalogId_fkey" FOREIGN KEY ("sensorCatalogId") REFERENCES "sensor_catalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_sensor_bindings_vehicleId_sensorCatalogId_channelNo_key" ON "vehicle_sensor_bindings"("vehicleId", "sensorCatalogId", "channelNo");
CREATE INDEX IF NOT EXISTS "vehicle_sensor_bindings_tenantId_vehicleId_idx" ON "vehicle_sensor_bindings"("tenantId", "vehicleId");
