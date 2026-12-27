-- Additive migration: 20270102_protocol_registry
-- Zero DROP statements. Preserves 957-vehicle benchmark and existing GpsDeviceModel rows.

DO $$ BEGIN
  CREATE TYPE "ProtocolEngine" AS ENUM ('NATIVE', 'TRACCAR_BRIDGE', 'PENDING');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DeviceLifecycleStatus" AS ENUM (
    'SPECIFICATION_ONLY',
    'SERVER_PROTOCOL_VERIFIED',
    'UNVERIFIED_ON_BENCH',
    'PILOT_CERTIFIED',
    'SUPPLY_UNCONFIRMED',
    'END_OF_LIFE'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ProtocolTransport" AS ENUM ('TCP', 'UDP', 'HTTP', 'HTTPS');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "EndpointEnvironment" AS ENUM ('PROD', 'DEV');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "protocol_families" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "engine" "ProtocolEngine" NOT NULL DEFAULT 'TRACCAR_BRIDGE',
  "adapterKey" TEXT,
  "defaultTransport" "ProtocolTransport" NOT NULL DEFAULT 'TCP',
  "defaultPort" INTEGER NOT NULL,
  "capabilities" JSONB NOT NULL,
  "framingNotes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "protocol_families_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "protocol_families_code_key" ON "protocol_families"("code");

CREATE TABLE IF NOT EXISTS "ingestion_endpoints" (
  "id" TEXT NOT NULL,
  "protocolFamilyId" TEXT NOT NULL,
  "environment" "EndpointEnvironment" NOT NULL DEFAULT 'PROD',
  "host" TEXT NOT NULL,
  "port" INTEGER NOT NULL,
  "transport" "ProtocolTransport" NOT NULL DEFAULT 'TCP',
  "tlsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "publicDisplay" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ingestion_endpoints_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ingestion_endpoints_protocolFamilyId_fkey"
    FOREIGN KEY ("protocolFamilyId") REFERENCES "protocol_families"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ingestion_endpoints_family_env_transport_port_key"
  ON "ingestion_endpoints"("protocolFamilyId", "environment", "transport", "port");
CREATE INDEX IF NOT EXISTS "ingestion_endpoints_environment_isActive_idx"
  ON "ingestion_endpoints"("environment", "isActive");

ALTER TABLE "gps_device_models"
  ADD COLUMN IF NOT EXISTS "protocolFamilyId" TEXT,
  ADD COLUMN IF NOT EXISTS "sku" TEXT,
  ADD COLUMN IF NOT EXISTS "cellular" TEXT,
  ADD COLUMN IF NOT EXISTS "bands" TEXT,
  ADD COLUMN IF NOT EXISTS "auBand28" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "auCompatible" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "lifecycleStatus" "DeviceLifecycleStatus" NOT NULL DEFAULT 'SPECIFICATION_ONLY',
  ADD COLUMN IF NOT EXISTS "verificationNote" TEXT,
  ADD COLUMN IF NOT EXISTS "smsTemplates" JSONB,
  ADD COLUMN IF NOT EXISTS "limitations" JSONB,
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'FLEETPULSE_VERIFIED';

DO $$ BEGIN
  ALTER TABLE "gps_device_models"
    ADD CONSTRAINT "gps_device_models_protocolFamilyId_fkey"
    FOREIGN KEY ("protocolFamilyId") REFERENCES "protocol_families"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "gps_device_models_protocolFamilyId_idx"
  ON "gps_device_models"("protocolFamilyId");
