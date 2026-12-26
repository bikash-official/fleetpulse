-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "address" TEXT,
ADD COLUMN     "behaviorBreakdown" JSONB,
ADD COLUMN     "dateOfBirth" TIMESTAMPTZ(6),
ADD COLUMN     "emergencyContact" TEXT,
ADD COLUMN     "medicalExpiry" TIMESTAMPTZ(6),
ADD COLUMN     "ragStatus" TEXT NOT NULL DEFAULT 'GREEN',
ADD COLUMN     "rfidTagId" TEXT;

-- AlterTable

-- AlterTable
ALTER TABLE "gps_devices" ADD COLUMN     "modelId" TEXT,
ADD COLUMN     "serialNumber" TEXT;

-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "auditRetentionDays" INTEGER NOT NULL DEFAULT 2555,
ADD COLUMN     "ipWhitelist" JSONB,
ADD COLUMN     "ipWhitelistEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "trips" ADD COLUMN     "actualEnd" TIMESTAMPTZ(6),
ADD COLUMN     "actualStart" TIMESTAMPTZ(6),
ADD COLUMN     "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "approvedAt" TIMESTAMPTZ(6),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "costAud" DOUBLE PRECISION,
ADD COLUMN     "destination" TEXT,
ADD COLUMN     "fuelUsedL" DOUBLE PRECISION,
ADD COLUMN     "origin" TEXT,
ADD COLUMN     "plannedEnd" TIMESTAMPTZ(6),
ADD COLUMN     "plannedStart" TIMESTAMPTZ(6),
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'COMPLETED',
ADD COLUMN     "stops" JSONB;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "backupCodes" JSONB,
ADD COLUMN     "sessionTimeoutMin" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "totpSecret" TEXT;

-- AlterTable

-- CreateTable
CREATE TABLE "gps_device_models" (
    "id" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "protocol" TEXT NOT NULL,
    "defaultPort" INTEGER NOT NULL,
    "features" JSONB NOT NULL,
    "wiringDiagram" JSONB,
    "imageUrl" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "gps_device_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sim_cards" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "iccid" TEXT NOT NULL,
    "imsi" TEXT,
    "carrier" TEXT NOT NULL,
    "apn" TEXT NOT NULL,
    "dataLimitMb" DOUBLE PRECISION NOT NULL DEFAULT 500,
    "dataUsedMb" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "assignedToDeviceId" TEXT,
    "activatedAt" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sim_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_installations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "technicianId" TEXT,
    "scheduledAt" TIMESTAMPTZ(6),
    "installedAt" TIMESTAMPTZ(6),
    "wiringPhotoUrl" TEXT,
    "beforePhotoUrl" TEXT,
    "afterPhotoUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "signOffUrl" TEXT,
    "verifiedOnlineAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "device_installations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_steps" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL DEFAULT 'default',
    "step" TEXT NOT NULL,
    "completedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "onboarding_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_schedules" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "intervalKm" DOUBLE PRECISION,
    "intervalDays" INTEGER,
    "lastServiceAt" TIMESTAMPTZ(6),
    "lastServiceKm" DOUBLE PRECISION,
    "nextServiceAt" TIMESTAMPTZ(6),
    "nextServiceKm" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "technicianId" TEXT,
    "serviceType" TEXT NOT NULL,
    "costAud" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "partsUsed" JSONB,
    "notes" TEXT,
    "invoiceUrl" TEXT,
    "odometerKm" DOUBLE PRECISION,
    "servicedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "service_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicle_compliance_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "provider" TEXT,
    "policyNumber" TEXT,
    "certificateType" TEXT,
    "expiryDate" TIMESTAMPTZ(6) NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'VALID',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "vehicle_compliance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "deviceInfo" TEXT,
    "ipAddress" TEXT,
    "location" TEXT,
    "lastActiveAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_theft_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "detectedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dropPercent" DOUBLE PRECISION NOT NULL,
    "litersDropped" DOUBLE PRECISION NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "evidence" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fuel_theft_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_card_transactions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "provider" TEXT NOT NULL,
    "cardNumber" TEXT NOT NULL,
    "transactionAt" TIMESTAMPTZ(6) NOT NULL,
    "liters" DOUBLE PRECISION NOT NULL,
    "amountAud" DOUBLE PRECISION NOT NULL,
    "station" TEXT,
    "matchedStatus" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "reconciledFuelRecordId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fuel_card_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "toll_transactions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "tripId" TEXT,
    "provider" TEXT NOT NULL,
    "tagNumber" TEXT NOT NULL,
    "gantry" TEXT NOT NULL,
    "crossedAt" TIMESTAMPTZ(6) NOT NULL,
    "amountAud" DOUBLE PRECISION NOT NULL,
    "allocated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "toll_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "zapier_subscriptions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "zapier_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gps_device_models_model_key" ON "gps_device_models"("model");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_status_idx" ON "sim_cards"("tenantId", "status");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_carrier_idx" ON "sim_cards"("tenantId", "carrier");

-- CreateIndex
CREATE UNIQUE INDEX "sim_cards_tenantId_iccid_key" ON "sim_cards"("tenantId", "iccid");

-- CreateIndex
CREATE INDEX "device_installations_tenantId_status_idx" ON "device_installations"("tenantId", "status");

-- CreateIndex
CREATE INDEX "device_installations_tenantId_deviceId_idx" ON "device_installations"("tenantId", "deviceId");

-- CreateIndex
CREATE INDEX "onboarding_steps_tenantId_idx" ON "onboarding_steps"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_steps_tenantId_userId_step_key" ON "onboarding_steps"("tenantId", "userId", "step");

-- CreateIndex
CREATE INDEX "service_schedules_tenantId_status_nextServiceAt_idx" ON "service_schedules"("tenantId", "status", "nextServiceAt");

-- CreateIndex
CREATE INDEX "service_records_tenantId_vehicleId_servicedAt_idx" ON "service_records"("tenantId", "vehicleId", "servicedAt" DESC);

-- CreateIndex
CREATE INDEX "vehicle_compliance_records_tenantId_category_expiryDate_idx" ON "vehicle_compliance_records"("tenantId", "category", "expiryDate");

-- CreateIndex
CREATE INDEX "user_sessions_tenantId_userId_revokedAt_idx" ON "user_sessions"("tenantId", "userId", "revokedAt");

-- CreateIndex
CREATE INDEX "fuel_theft_events_tenantId_status_detectedAt_idx" ON "fuel_theft_events"("tenantId", "status", "detectedAt" DESC);

-- CreateIndex
CREATE INDEX "fuel_card_transactions_tenantId_provider_transactionAt_idx" ON "fuel_card_transactions"("tenantId", "provider", "transactionAt" DESC);

-- CreateIndex
CREATE INDEX "toll_transactions_tenantId_provider_crossedAt_idx" ON "toll_transactions"("tenantId", "provider", "crossedAt" DESC);

-- CreateIndex
CREATE INDEX "zapier_subscriptions_tenantId_eventType_active_idx" ON "zapier_subscriptions"("tenantId", "eventType", "active");

-- AddForeignKey
ALTER TABLE "gps_devices" ADD CONSTRAINT "gps_devices_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "gps_device_models"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_cards" ADD CONSTRAINT "sim_cards_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_cards" ADD CONSTRAINT "sim_cards_assignedToDeviceId_fkey" FOREIGN KEY ("assignedToDeviceId") REFERENCES "gps_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_installations" ADD CONSTRAINT "device_installations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_installations" ADD CONSTRAINT "device_installations_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "gps_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_installations" ADD CONSTRAINT "device_installations_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_installations" ADD CONSTRAINT "device_installations_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_steps" ADD CONSTRAINT "onboarding_steps_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_schedules" ADD CONSTRAINT "service_schedules_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_schedules" ADD CONSTRAINT "service_schedules_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_records" ADD CONSTRAINT "service_records_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_compliance_records" ADD CONSTRAINT "vehicle_compliance_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicle_compliance_records" ADD CONSTRAINT "vehicle_compliance_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_theft_events" ADD CONSTRAINT "fuel_theft_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_theft_events" ADD CONSTRAINT "fuel_theft_events_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_card_transactions" ADD CONSTRAINT "fuel_card_transactions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_card_transactions" ADD CONSTRAINT "fuel_card_transactions_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "toll_transactions" ADD CONSTRAINT "toll_transactions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "toll_transactions" ADD CONSTRAINT "toll_transactions_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "zapier_subscriptions" ADD CONSTRAINT "zapier_subscriptions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "maintenance_predictions_tenantId_confidence_predictedFailureDat" RENAME TO "maintenance_predictions_tenantId_confidence_predictedFailur_idx";

