-- AlterTable
ALTER TABLE "alert_rules" ADD COLUMN     "channels" JSONB;

-- AlterTable
ALTER TABLE "alerts" ADD COLUMN     "ackAt" TIMESTAMPTZ(6),
ADD COLUMN     "ackBy" TEXT,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
ADD COLUMN     "ruleId" TEXT;

-- AlterTable
ALTER TABLE "announcements" ADD COLUMN     "sentAt" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "consentCapturedAt" TIMESTAMPTZ(6),
ADD COLUMN     "consentNote" TEXT,
ADD COLUMN     "photoUrl" TEXT,
ADD COLUMN     "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.6,
ADD COLUMN     "rfidId" TEXT;

-- AlterTable
ALTER TABLE "expenses" ADD COLUMN     "approved" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "budgetAud" DOUBLE PRECISION,
ADD COLUMN     "code" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "isActual" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "geofences" ADD COLUMN     "address" TEXT,
ADD COLUMN     "centerLat" DOUBLE PRECISION,
ADD COLUMN     "centerLon" DOUBLE PRECISION,
ADD COLUMN     "pointsJson" JSONB,
ADD COLUMN     "radiusM" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "reminders" ADD COLUMN     "ackHistory" JSONB,
ADD COLUMN     "driverId" TEXT;

-- AlterTable
ALTER TABLE "technician_tasks" ADD COLUMN     "costAud" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "dueDate" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "technicians" ADD COLUMN     "skills" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "abn" TEXT,
ADD COLUMN     "gstRate" DOUBLE PRECISION NOT NULL DEFAULT 0.1,
ADD COLUMN     "logoUrl" TEXT,
ADD COLUMN     "region" TEXT NOT NULL DEFAULT 'ap-southeast-2',
ADD COLUMN     "themeJson" JSONB;

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "closedAt" TIMESTAMPTZ(6),
ADD COLUMN     "description" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'WEB';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deletedAt" TIMESTAMPTZ(6),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "parentUserId" TEXT,
ADD COLUMN     "preferences" JSONB;

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN     "deletedAt" TIMESTAMPTZ(6),
ADD COLUMN     "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
ADD COLUMN     "isEv" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "odometerKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "tankCapacityL" DOUBLE PRECISION,
ADD COLUMN     "vehicleGroup" TEXT;

-- CreateTable
CREATE TABLE "driver_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unassignedAt" TIMESTAMPTZ(6),
    "consentAccepted" BOOLEAN NOT NULL DEFAULT false,
    "consentNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "driver_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6) NOT NULL,
    "startLat" DOUBLE PRECISION NOT NULL,
    "startLon" DOUBLE PRECISION NOT NULL,
    "endLat" DOUBLE PRECISION NOT NULL,
    "endLon" DOUBLE PRECISION NOT NULL,
    "startAddress" TEXT,
    "endAddress" TEXT,
    "distanceKm" DOUBLE PRECISION NOT NULL,
    "maxSpeed" DOUBLE PRECISION NOT NULL,
    "avgSpeed" DOUBLE PRECISION NOT NULL,
    "idleMin" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "classification" TEXT NOT NULL DEFAULT 'BUSINESS',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_deliveries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "recipient" TEXT,
    "errorMessage" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "alert_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_leaves" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "startDate" TIMESTAMPTZ(6) NOT NULL,
    "endDate" TIMESTAMPTZ(6) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "technician_leaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "liters" DOUBLE PRECISION NOT NULL,
    "costAud" DOUBLE PRECISION NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'REFILL',
    "source" TEXT NOT NULL DEFAULT 'CAN',
    "odometerKm" DOUBLE PRECISION,
    "stationName" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "fuel_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bms_readings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "voltage" DOUBLE PRECISION NOT NULL,
    "currentA" DOUBLE PRECISION NOT NULL,
    "socPct" DOUBLE PRECISION NOT NULL,
    "sohPct" DOUBLE PRECISION NOT NULL,
    "capacityAh" DOUBLE PRECISION NOT NULL,
    "cellVoltDiffMv" DOUBLE PRECISION NOT NULL,
    "maxTempC" DOUBLE PRECISION NOT NULL,
    "minTempC" DOUBLE PRECISION NOT NULL DEFAULT 22,
    "cellCount" INTEGER NOT NULL DEFAULT 96,
    "tempSensorCount" INTEGER NOT NULL DEFAULT 16,
    "cellTempsJson" JSONB,
    "chargerStatus" TEXT NOT NULL DEFAULT 'DISCHARGING',
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bms_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "obd_readings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "engineTempC" DOUBLE PRECISION NOT NULL,
    "rpm" INTEGER NOT NULL,
    "batteryVoltage" DOUBLE PRECISION NOT NULL,
    "throttlePct" DOUBLE PRECISION,
    "fuelLevelPct" DOUBLE PRECISION,
    "odometerKm" DOUBLE PRECISION,
    "dtcCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rawParams" JSONB,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "obd_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "temperature_readings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "probeId" TEXT NOT NULL,
    "tempC" DOUBLE PRECISION NOT NULL,
    "humidityPct" DOUBLE PRECISION,
    "thresholdMinC" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "thresholdMaxC" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "isExcursion" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "temperature_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_scans" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "tagId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL DEFAULT 'CHECK_IN',
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rfid_scans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "docType" TEXT NOT NULL DEFAULT 'REGISTRATION',
    "number" TEXT NOT NULL,
    "expiryDate" TIMESTAMPTZ(6) NOT NULL,
    "fileUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'VALID',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "elog_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "geofenceId" TEXT,
    "date" TIMESTAMPTZ(6) NOT NULL,
    "driveHours" DOUBLE PRECISION NOT NULL,
    "workHours" DOUBLE PRECISION NOT NULL,
    "restHours" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'COMPLIANT',
    "startLat" DOUBLE PRECISION,
    "startLon" DOUBLE PRECISION,
    "endLat" DOUBLE PRECISION,
    "endLon" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "elog_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "elog_violations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "entryId" TEXT,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'HIGH',
    "description" TEXT NOT NULL,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "elog_violations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "elog_unlock_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "entryId" TEXT,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvedBy" TEXT,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "elog_unlock_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "download_requests" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "plateNo" TEXT NOT NULL,
    "channelNo" INTEGER NOT NULL DEFAULT 1,
    "task" TEXT NOT NULL DEFAULT 'TELEMETRY',
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6) NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "fileUrl" TEXT,
    "fileSizeBytes" INTEGER,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "download_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT,
    "userId" TEXT,
    "userEmail" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "ip" TEXT,
    "meta" JSONB,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_access_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT,
    "userId" TEXT,
    "userEmail" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    "device" TEXT NOT NULL DEFAULT 'WEB',
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_error_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT,
    "gpsDeviceId" TEXT NOT NULL,
    "errorCode" INTEGER NOT NULL,
    "description" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "device_error_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_reports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "cron" TEXT NOT NULL,
    "recipients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "format" TEXT NOT NULL DEFAULT 'pdf',
    "filtersJson" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "scheduled_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_report_filters" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "category" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filtersJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "saved_report_filters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "command_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "gpsDeviceId" TEXT,
    "commandType" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED_LOCAL',
    "engineDispatched" BOOLEAN NOT NULL DEFAULT false,
    "sentBy" TEXT,
    "sentAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "command_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT,
    "recipient" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "template" TEXT NOT NULL DEFAULT 'ALERT',
    "status" TEXT NOT NULL DEFAULT 'SENT',
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "tariffPlanName" TEXT NOT NULL,
    "vehicleCount" INTEGER NOT NULL,
    "subtotalAud" DOUBLE PRECISION NOT NULL,
    "gstAud" DOUBLE PRECISION NOT NULL,
    "totalAud" DOUBLE PRECISION NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PAID',
    "periodStart" TIMESTAMPTZ(6) NOT NULL,
    "periodEnd" TIMESTAMPTZ(6) NOT NULL,
    "issuedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "driver_assignments_tenantId_driverId_assignedAt_idx" ON "driver_assignments"("tenantId", "driverId", "assignedAt" DESC);

-- CreateIndex
CREATE INDEX "driver_assignments_tenantId_vehicleId_assignedAt_idx" ON "driver_assignments"("tenantId", "vehicleId", "assignedAt" DESC);

-- CreateIndex
CREATE INDEX "driver_assignments_tenantId_deletedAt_idx" ON "driver_assignments"("tenantId", "deletedAt");

-- CreateIndex
CREATE INDEX "trips_tenantId_vehicleId_startAt_idx" ON "trips"("tenantId", "vehicleId", "startAt" DESC);

-- CreateIndex
CREATE INDEX "trips_tenantId_driverId_startAt_idx" ON "trips"("tenantId", "driverId", "startAt" DESC);

-- CreateIndex
CREATE INDEX "trips_tenantId_startAt_idx" ON "trips"("tenantId", "startAt" DESC);

-- CreateIndex
CREATE INDEX "trips_tenantId_deletedAt_idx" ON "trips"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "trips_tenantId_code_key" ON "trips"("tenantId", "code");

-- CreateIndex
CREATE INDEX "alert_deliveries_tenantId_alertId_at_idx" ON "alert_deliveries"("tenantId", "alertId", "at" DESC);

-- CreateIndex
CREATE INDEX "alert_deliveries_tenantId_channel_status_idx" ON "alert_deliveries"("tenantId", "channel", "status");

-- CreateIndex
CREATE INDEX "technician_leaves_tenantId_technicianId_startDate_idx" ON "technician_leaves"("tenantId", "technicianId", "startDate");

-- CreateIndex
CREATE INDEX "technician_leaves_tenantId_deletedAt_idx" ON "technician_leaves"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "technician_leaves_tenantId_code_key" ON "technician_leaves"("tenantId", "code");

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_vehicleId_at_idx" ON "fuel_records"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_type_at_idx" ON "fuel_records"("tenantId", "type", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_deletedAt_idx" ON "fuel_records"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_records_tenantId_code_key" ON "fuel_records"("tenantId", "code");

-- CreateIndex
CREATE INDEX "bms_readings_tenantId_vehicleId_at_idx" ON "bms_readings"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "bms_readings_tenantId_at_idx" ON "bms_readings"("tenantId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "bms_readings_tenantId_code_key" ON "bms_readings"("tenantId", "code");

-- CreateIndex
CREATE INDEX "obd_readings_tenantId_vehicleId_at_idx" ON "obd_readings"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "obd_readings_tenantId_at_idx" ON "obd_readings"("tenantId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "obd_readings_tenantId_code_key" ON "obd_readings"("tenantId", "code");

-- CreateIndex
CREATE INDEX "temperature_readings_tenantId_vehicleId_at_idx" ON "temperature_readings"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "temperature_readings_tenantId_isExcursion_idx" ON "temperature_readings"("tenantId", "isExcursion");

-- CreateIndex
CREATE UNIQUE INDEX "temperature_readings_tenantId_code_key" ON "temperature_readings"("tenantId", "code");

-- CreateIndex
CREATE INDEX "rfid_scans_tenantId_vehicleId_at_idx" ON "rfid_scans"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "rfid_scans_tenantId_driverId_at_idx" ON "rfid_scans"("tenantId", "driverId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "rfid_scans_tenantId_code_key" ON "rfid_scans"("tenantId", "code");

-- CreateIndex
CREATE INDEX "documents_tenantId_ownerType_ownerId_idx" ON "documents"("tenantId", "ownerType", "ownerId");

-- CreateIndex
CREATE INDEX "documents_tenantId_expiryDate_idx" ON "documents"("tenantId", "expiryDate");

-- CreateIndex
CREATE INDEX "documents_tenantId_deletedAt_idx" ON "documents"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "documents_tenantId_code_key" ON "documents"("tenantId", "code");

-- CreateIndex
CREATE INDEX "elog_entries_tenantId_driverId_date_idx" ON "elog_entries"("tenantId", "driverId", "date" DESC);

-- CreateIndex
CREATE INDEX "elog_entries_tenantId_status_idx" ON "elog_entries"("tenantId", "status");

-- CreateIndex
CREATE INDEX "elog_entries_tenantId_deletedAt_idx" ON "elog_entries"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "elog_entries_tenantId_code_key" ON "elog_entries"("tenantId", "code");

-- CreateIndex
CREATE INDEX "elog_violations_tenantId_driverId_at_idx" ON "elog_violations"("tenantId", "driverId", "at" DESC);

-- CreateIndex
CREATE INDEX "elog_violations_tenantId_type_idx" ON "elog_violations"("tenantId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "elog_violations_tenantId_code_key" ON "elog_violations"("tenantId", "code");

-- CreateIndex
CREATE INDEX "elog_unlock_requests_tenantId_status_idx" ON "elog_unlock_requests"("tenantId", "status");

-- CreateIndex
CREATE INDEX "elog_unlock_requests_tenantId_driverId_idx" ON "elog_unlock_requests"("tenantId", "driverId");

-- CreateIndex
CREATE INDEX "elog_unlock_requests_tenantId_deletedAt_idx" ON "elog_unlock_requests"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "elog_unlock_requests_tenantId_code_key" ON "elog_unlock_requests"("tenantId", "code");

-- CreateIndex
CREATE INDEX "download_requests_tenantId_status_createdAt_idx" ON "download_requests"("tenantId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "download_requests_tenantId_deletedAt_idx" ON "download_requests"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "download_requests_tenantId_code_key" ON "download_requests"("tenantId", "code");

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_at_idx" ON "audit_logs"("tenantId", "at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_tenantId_entity_entityId_idx" ON "audit_logs"("tenantId", "entity", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_tenantId_code_key" ON "audit_logs"("tenantId", "code");

-- CreateIndex
CREATE INDEX "user_access_logs_tenantId_device_at_idx" ON "user_access_logs"("tenantId", "device", "at" DESC);

-- CreateIndex
CREATE INDEX "user_access_logs_tenantId_at_idx" ON "user_access_logs"("tenantId", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "user_access_logs_tenantId_code_key" ON "user_access_logs"("tenantId", "code");

-- CreateIndex
CREATE INDEX "device_error_logs_tenantId_gpsDeviceId_at_idx" ON "device_error_logs"("tenantId", "gpsDeviceId", "at" DESC);

-- CreateIndex
CREATE INDEX "device_error_logs_tenantId_errorCode_idx" ON "device_error_logs"("tenantId", "errorCode");

-- CreateIndex
CREATE UNIQUE INDEX "device_error_logs_tenantId_code_key" ON "device_error_logs"("tenantId", "code");

-- CreateIndex
CREATE INDEX "scheduled_reports_tenantId_isActive_idx" ON "scheduled_reports"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "scheduled_reports_tenantId_deletedAt_idx" ON "scheduled_reports"("tenantId", "deletedAt");

-- CreateIndex
CREATE INDEX "saved_report_filters_tenantId_reportType_idx" ON "saved_report_filters"("tenantId", "reportType");

-- CreateIndex
CREATE INDEX "saved_report_filters_tenantId_deletedAt_idx" ON "saved_report_filters"("tenantId", "deletedAt");

-- CreateIndex
CREATE INDEX "command_logs_tenantId_vehicleId_sentAt_idx" ON "command_logs"("tenantId", "vehicleId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "command_logs_tenantId_sentAt_idx" ON "command_logs"("tenantId", "sentAt" DESC);

-- CreateIndex
CREATE INDEX "email_logs_tenantId_status_at_idx" ON "email_logs"("tenantId", "status", "at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "email_logs_tenantId_code_key" ON "email_logs"("tenantId", "code");

-- CreateIndex
CREATE INDEX "invoices_tenantId_issuedAt_idx" ON "invoices"("tenantId", "issuedAt" DESC);

-- CreateIndex
CREATE INDEX "invoices_tenantId_status_idx" ON "invoices"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_tenantId_invoiceNumber_key" ON "invoices"("tenantId", "invoiceNumber");

-- CreateIndex
CREATE INDEX "alerts_tenantId_priority_isAcknowledged_idx" ON "alerts"("tenantId", "priority", "isAcknowledged");

-- CreateIndex
CREATE INDEX "alerts_tenantId_vehicleId_occurredAt_idx" ON "alerts"("tenantId", "vehicleId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "drivers_tenantId_rfidId_idx" ON "drivers"("tenantId", "rfidId");

-- CreateIndex
CREATE INDEX "expenses_tenantId_vehicleId_idx" ON "expenses"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenantId_code_key" ON "expenses"("tenantId", "code");

-- CreateIndex
CREATE INDEX "geofence_events_tenantId_vehicleId_occurredAt_idx" ON "geofence_events"("tenantId", "vehicleId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "tickets_tenantId_source_idx" ON "tickets"("tenantId", "source");

-- CreateIndex
CREATE INDEX "users_tenantId_deletedAt_idx" ON "users"("tenantId", "deletedAt");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_isEv_idx" ON "vehicles"("tenantId", "isEv");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_deletedAt_idx" ON "vehicles"("tenantId", "deletedAt");

-- AddForeignKey
ALTER TABLE "driver_assignments" ADD CONSTRAINT "driver_assignments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_assignments" ADD CONSTRAINT "driver_assignments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_assignments" ADD CONSTRAINT "driver_assignments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "alert_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_leaves" ADD CONSTRAINT "technician_leaves_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_leaves" ADD CONSTRAINT "technician_leaves_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bms_readings" ADD CONSTRAINT "bms_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bms_readings" ADD CONSTRAINT "bms_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obd_readings" ADD CONSTRAINT "obd_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "obd_readings" ADD CONSTRAINT "obd_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "temperature_readings" ADD CONSTRAINT "temperature_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "temperature_readings" ADD CONSTRAINT "temperature_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_scans" ADD CONSTRAINT "rfid_scans_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_scans" ADD CONSTRAINT "rfid_scans_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_scans" ADD CONSTRAINT "rfid_scans_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_entries" ADD CONSTRAINT "elog_entries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_entries" ADD CONSTRAINT "elog_entries_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_entries" ADD CONSTRAINT "elog_entries_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_entries" ADD CONSTRAINT "elog_entries_geofenceId_fkey" FOREIGN KEY ("geofenceId") REFERENCES "geofences"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_violations" ADD CONSTRAINT "elog_violations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_violations" ADD CONSTRAINT "elog_violations_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_violations" ADD CONSTRAINT "elog_violations_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "elog_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_unlock_requests" ADD CONSTRAINT "elog_unlock_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_unlock_requests" ADD CONSTRAINT "elog_unlock_requests_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elog_unlock_requests" ADD CONSTRAINT "elog_unlock_requests_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "elog_entries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_requests" ADD CONSTRAINT "download_requests_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_access_logs" ADD CONSTRAINT "user_access_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_access_logs" ADD CONSTRAINT "user_access_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_error_logs" ADD CONSTRAINT "device_error_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_error_logs" ADD CONSTRAINT "device_error_logs_gpsDeviceId_fkey" FOREIGN KEY ("gpsDeviceId") REFERENCES "gps_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_report_filters" ADD CONSTRAINT "saved_report_filters_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "command_logs" ADD CONSTRAINT "command_logs_gpsDeviceId_fkey" FOREIGN KEY ("gpsDeviceId") REFERENCES "gps_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_logs" ADD CONSTRAINT "email_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

