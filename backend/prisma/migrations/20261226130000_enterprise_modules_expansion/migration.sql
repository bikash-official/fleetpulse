-- Additive migration: Enterprise Modules Expansion (Reseller, Branch, SIM/Consent, Address Book, Alert Escalation, Ticket Comments)
-- Timestamp: 2026-12-26T13:00:00Z (zero DROP statements)

CREATE TABLE IF NOT EXISTS "resellers" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "contactEmail" TEXT NOT NULL,
  "region" TEXT NOT NULL DEFAULT 'ap-southeast-2',
  "commissionPct" DOUBLE PRECISION NOT NULL DEFAULT 15,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "resellers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "resellers_code_key" ON "resellers"("code");

ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "resellerId" TEXT;
CREATE INDEX IF NOT EXISTS "tenants_resellerId_idx" ON "tenants"("resellerId");
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tenants_resellerId_fkey') THEN
    ALTER TABLE "tenants" ADD CONSTRAINT "tenants_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "year" INTEGER,
  ADD COLUMN IF NOT EXISTS "vehicleType" TEXT,
  ADD COLUMN IF NOT EXISTS "vin" TEXT,
  ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMPTZ(6);

ALTER TABLE "alerts"
  ADD COLUMN IF NOT EXISTS "driverId" TEXT,
  ADD COLUMN IF NOT EXISTS "locationSource" TEXT,
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "assignedUserId" TEXT,
  ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "resolvedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "resolutionNote" TEXT;

ALTER TABLE "parts"
  ADD COLUMN IF NOT EXISTS "reorderLevel" INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "location" TEXT;

ALTER TABLE "expenses"
  ADD COLUMN IF NOT EXISTS "driverId" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "receiptUrl" TEXT;

CREATE TABLE IF NOT EXISTS "branches" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "city" TEXT,
  "region" TEXT NOT NULL DEFAULT 'ap-southeast-2',
  "address" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "branches_tenantId_code_key" ON "branches"("tenantId", "code");
CREATE INDEX IF NOT EXISTS "branches_tenantId_idx" ON "branches"("tenantId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'branches_tenantId_fkey') THEN
    ALTER TABLE "branches" ADD CONSTRAINT "branches_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "sim_carriers" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'AU',
  "apiBaseUrl" TEXT,
  "apiMode" TEXT NOT NULL DEFAULT 'MOCK',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "sim_carriers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sim_carriers_tenantId_code_key" ON "sim_carriers"("tenantId", "code");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sim_carriers_tenantId_fkey') THEN
    ALTER TABLE "sim_carriers" ADD CONSTRAINT "sim_carriers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "sim_resources" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "carrierId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "iccid" TEXT NOT NULL,
  "msisdn" TEXT,
  "apn" TEXT NOT NULL DEFAULT 'iot.1nce.net',
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "trackingMode" TEXT NOT NULL DEFAULT 'SIM_NETWORK_APPROX',
  "monthlyDataMb" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "consentStatus" TEXT NOT NULL DEFAULT 'GRANTED',
  "consentCapturedAt" TIMESTAMPTZ(6),
  "consentRevokedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "sim_resources_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "sim_resources_tenantId_iccid_key" ON "sim_resources"("tenantId", "iccid");
CREATE INDEX IF NOT EXISTS "sim_resources_tenantId_vehicleId_idx" ON "sim_resources"("tenantId", "vehicleId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sim_resources_tenantId_fkey') THEN
    ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sim_resources_carrierId_fkey') THEN
    ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "sim_carriers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sim_resources_vehicleId_fkey') THEN
    ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "location_request_logs" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "simResourceId" TEXT NOT NULL,
  "vehicleId" TEXT,
  "provider" TEXT NOT NULL,
  "mode" TEXT NOT NULL DEFAULT 'MOCK',
  "accuracyM" INTEGER,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "status" TEXT NOT NULL,
  "errorMessage" TEXT,
  "requestedBy" TEXT,
  "requestedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "location_request_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "location_request_logs_tenantId_requestedAt_idx" ON "location_request_logs"("tenantId", "requestedAt" DESC);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_request_logs_tenantId_fkey') THEN
    ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_request_logs_simResourceId_fkey') THEN
    ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_simResourceId_fkey" FOREIGN KEY ("simResourceId") REFERENCES "sim_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'location_request_logs_vehicleId_fkey') THEN
    ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "address_book_entries" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'DEPOT',
  "address" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "notes" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "address_book_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "address_book_entries_tenantId_code_key" ON "address_book_entries"("tenantId", "code");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'address_book_entries_tenantId_fkey') THEN
    ALTER TABLE "address_book_entries" ADD CONSTRAINT "address_book_entries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "alert_escalation_rules" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'HIGH',
  "escalateAfterMin" INTEGER NOT NULL DEFAULT 15,
  "targetRole" TEXT NOT NULL DEFAULT 'MANAGER',
  "channels" JSONB,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "alert_escalation_rules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "alert_escalation_rules_tenantId_idx" ON "alert_escalation_rules"("tenantId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'alert_escalation_rules_tenantId_fkey') THEN
    ALTER TABLE "alert_escalation_rules" ADD CONSTRAINT "alert_escalation_rules_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ticket_comments" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "ticketId" TEXT NOT NULL,
  "authorEmail" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "isInternal" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ticket_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ticket_comments_tenantId_ticketId_idx" ON "ticket_comments"("tenantId", "ticketId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_comments_tenantId_fkey') THEN
    ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ticket_comments_ticketId_fkey') THEN
    ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
