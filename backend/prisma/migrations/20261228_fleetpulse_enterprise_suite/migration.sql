-- Additive migration only (zero DROP statements): FleetPulse Enterprise Suite (Tasks 1-11)
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "ssoConfig" JSONB;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "onboardingStep" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "dvir_reports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT,
    "vehicleId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'PRE_TRIP',
    "status" TEXT NOT NULL DEFAULT 'PASS',
    "defects" JSONB,
    "odometerKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "signatureUrl" TEXT,
    "submittedAt" TIMESTAMPTZ(6),
    "reviewedAt" TIMESTAMPTZ(6),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dvir_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "accounting_connections" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "encryptedToken" TEXT,
    "accountMapping" JSONB,
    "autoSync" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounting_connections_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "dashcam_devices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'DUAL',
    "streamUrl" TEXT,
    "lastEventAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dashcam_devices_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "video_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "dashcamId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6) NOT NULL,
    "videoUrl" TEXT,
    "thumbnailUrl" TEXT,
    "aiConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "video_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "customers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "shipments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "pickupAddress" TEXT NOT NULL,
    "deliveryAddress" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "eta" TIMESTAMPTZ(6),
    "podSignatureUrl" TEXT,
    "podPhotoUrl" TEXT,
    "podNote" TEXT,
    "deliveredAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "planned_routes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "corridor" TEXT NOT NULL DEFAULT 'Sydney Metro',
    "vehicleId" TEXT,
    "driverId" TEXT,
    "stopsJson" JSONB NOT NULL,
    "optimizedOrderJson" JSONB NOT NULL,
    "originalDistanceKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "optimizedDistanceKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fuelSavedPct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "planned_routes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "maintenance_predictions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "component" TEXT NOT NULL,
    "predictedFailureDate" TIMESTAMPTZ(6) NOT NULL,
    "confidence" TEXT NOT NULL DEFAULT 'MEDIUM',
    "score" DOUBLE PRECISION NOT NULL DEFAULT 0.72,
    "factorsJson" JSONB,
    "modelVersion" TEXT NOT NULL DEFAULT 'heuristic-v1',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "maintenance_predictions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "report_templates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'CUSTOM',
    "widgetsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "report_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "dvir_reports_tenantId_vehicleId_createdAt_idx" ON "dvir_reports"("tenantId", "vehicleId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "dvir_reports_tenantId_status_idx" ON "dvir_reports"("tenantId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "accounting_connections_tenantId_provider_key" ON "accounting_connections"("tenantId", "provider");
CREATE UNIQUE INDEX IF NOT EXISTS "dashcam_devices_tenantId_serial_key" ON "dashcam_devices"("tenantId", "serial");
CREATE INDEX IF NOT EXISTS "dashcam_devices_tenantId_vehicleId_idx" ON "dashcam_devices"("tenantId", "vehicleId");
CREATE INDEX IF NOT EXISTS "video_events_tenantId_type_startAt_idx" ON "video_events"("tenantId", "type", "startAt" DESC);
CREATE UNIQUE INDEX IF NOT EXISTS "customers_tenantId_email_key" ON "customers"("tenantId", "email");
CREATE UNIQUE INDEX IF NOT EXISTS "shipments_tenantId_code_key" ON "shipments"("tenantId", "code");
CREATE INDEX IF NOT EXISTS "shipments_tenantId_customerId_status_idx" ON "shipments"("tenantId", "customerId", "status");
CREATE INDEX IF NOT EXISTS "planned_routes_tenantId_status_idx" ON "planned_routes"("tenantId", "status");
CREATE INDEX IF NOT EXISTS "maintenance_predictions_tenantId_confidence_predictedFailureDate_idx" ON "maintenance_predictions"("tenantId", "confidence", "predictedFailureDate");
CREATE INDEX IF NOT EXISTS "report_templates_tenantId_type_idx" ON "report_templates"("tenantId", "type");

ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "accounting_connections" ADD CONSTRAINT "accounting_connections_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "dashcam_devices" ADD CONSTRAINT "dashcam_devices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "dashcam_devices" ADD CONSTRAINT "dashcam_devices_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "video_events" ADD CONSTRAINT "video_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "video_events" ADD CONSTRAINT "video_events_dashcamId_fkey" FOREIGN KEY ("dashcamId") REFERENCES "dashcam_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customers" ADD CONSTRAINT "customers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "maintenance_predictions" ADD CONSTRAINT "maintenance_predictions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "maintenance_predictions" ADD CONSTRAINT "maintenance_predictions_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
