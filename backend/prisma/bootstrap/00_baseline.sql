-- CreateEnum
CREATE TYPE "VehicleStatus" AS ENUM ('RUNNING', 'IDLE', 'STOPPED', 'INACTIVE', 'NO_DATA');

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "abn" TEXT,
    "region" TEXT NOT NULL DEFAULT 'ap-southeast-2',
    "gstRate" DOUBLE PRECISION NOT NULL DEFAULT 0.1,
    "gstRegistered" BOOLEAN NOT NULL DEFAULT true,
    "logoUrl" TEXT,
    "themeJson" JSONB,
    "sidebarTitle" TEXT NOT NULL DEFAULT 'FleetPulse',
    "brandColor" TEXT NOT NULL DEFAULT '#0B1E3B',
    "defaultAppTier" TEXT NOT NULL DEFAULT 'STANDARD',
    "locale" TEXT NOT NULL DEFAULT 'en',
    "currency" TEXT NOT NULL DEFAULT 'AUD',
    "smsSenderId" TEXT NOT NULL DEFAULT 'FleetPulse',
    "planCode" TEXT NOT NULL DEFAULT 'PLAN-ENTERPRISE',
    "billingStatus" TEXT NOT NULL DEFAULT 'TRIAL',
    "trialEndsAt" TIMESTAMPTZ(6),
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "pastDueSince" TIMESTAMPTZ(6),
    "failedPaymentCount" INTEGER NOT NULL DEFAULT 0,
    "termsAcceptedAt" TIMESTAMPTZ(6),
    "termsVersion" TEXT,
    "ssoConfig" JSONB,
    "onboardingStep" INTEGER NOT NULL DEFAULT 0,
    "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
    "auditRetentionDays" INTEGER NOT NULL DEFAULT 2555,
    "ipWhitelistEnabled" BOOLEAN NOT NULL DEFAULT false,
    "ipWhitelist" JSONB,
    "resellerId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tenants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'OPERATOR',
    "passwordHash" TEXT NOT NULL,
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "parentUserId" TEXT,
    "preferences" JSONB,
    "termsAcceptedAt" TIMESTAMPTZ(6),
    "termsVersion" TEXT,
    "totpSecret" TEXT,
    "totpEnabled" BOOLEAN NOT NULL DEFAULT false,
    "backupCodes" JSONB,
    "sessionTimeoutMin" INTEGER NOT NULL DEFAULT 60,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyName" TEXT NOT NULL DEFAULT 'FleetPulse Operations',
    "branchName" TEXT NOT NULL DEFAULT 'Sydney Metro Hub',
    "vehicleGroup" TEXT,
    "make" TEXT,
    "model" TEXT,
    "year" INTEGER,
    "vehicleType" TEXT,
    "vin" TEXT,
    "archivedAt" TIMESTAMPTZ(6),
    "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
    "isEv" BOOLEAN NOT NULL DEFAULT false,
    "tankCapacityL" DOUBLE PRECISION,
    "odometerKm" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" "VehicleStatus" NOT NULL DEFAULT 'STOPPED',
    "isImmobilized" BOOLEAN NOT NULL DEFAULT false,
    "isFaulty" BOOLEAN NOT NULL DEFAULT false,
    "maxLoadKg" DOUBLE PRECISION,
    "alertsCount" INTEGER NOT NULL DEFAULT 0,
    "lastSpeedKmh" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastHeading" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastLatitude" DOUBLE PRECISION,
    "lastLongitude" DOUBLE PRECISION,
    "lastPositionAt" TIMESTAMPTZ(6),
    "dataSource" TEXT NOT NULL DEFAULT 'LIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gps_devices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "imei" TEXT NOT NULL,
    "traccarDeviceId" INTEGER,
    "protocol" TEXT NOT NULL DEFAULT 'osmand',
    "model" TEXT,
    "serialNumber" TEXT,
    "modelId" TEXT,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "isFaulty" BOOLEAN NOT NULL DEFAULT false,
    "hasElock" BOOLEAN NOT NULL DEFAULT false,
    "lastCommunicationAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "gps_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "positions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "gpsDeviceId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "altitude" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "speedKmh" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "course" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ignition" BOOLEAN NOT NULL DEFAULT false,
    "valid" BOOLEAN NOT NULL DEFAULT true,
    "dataSource" TEXT NOT NULL DEFAULT 'LIVE',
    "attributes" JSONB,
    "fixTime" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "positions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drivers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "assignedVehicleId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "licenseClass" TEXT NOT NULL DEFAULT 'HC',
    "licenseExpiry" TIMESTAMPTZ(6),
    "medicalExpiry" TIMESTAMPTZ(6),
    "photoUrl" TEXT,
    "rfidId" TEXT,
    "rfidTagId" TEXT,
    "emergencyContact" TEXT,
    "address" TEXT,
    "dateOfBirth" TIMESTAMPTZ(6),
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.6,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "safetyScore" DOUBLE PRECISION NOT NULL DEFAULT 92,
    "ragStatus" TEXT NOT NULL DEFAULT 'GREEN',
    "behaviorBreakdown" JSONB,
    "consentCapturedAt" TIMESTAMPTZ(6),
    "consentNote" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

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
    "origin" TEXT,
    "destination" TEXT,
    "stops" JSONB,
    "plannedStart" TIMESTAMPTZ(6),
    "actualStart" TIMESTAMPTZ(6),
    "plannedEnd" TIMESTAMPTZ(6),
    "actualEnd" TIMESTAMPTZ(6),
    "fuelUsedL" DOUBLE PRECISION,
    "costAud" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED',
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geofences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL DEFAULT 'POLYGON',
    "color" TEXT NOT NULL DEFAULT '#1D4ED8',
    "coordinates" JSONB NOT NULL,
    "pointsJson" JSONB,
    "centerLat" DOUBLE PRECISION,
    "centerLon" DOUBLE PRECISION,
    "radiusM" DOUBLE PRECISION,
    "radiusMeters" DOUBLE PRECISION,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "geofences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geofence_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "geofenceId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL DEFAULT 'ENTER',
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "geofence_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alerts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT,
    "ruleId" TEXT,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'WARNING',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "message" TEXT NOT NULL,
    "isAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "ackAt" TIMESTAMPTZ(6),
    "ackBy" TEXT,
    "driverId" TEXT,
    "locationSource" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "assignedUserId" TEXT,
    "resolvedAt" TIMESTAMPTZ(6),
    "resolvedBy" TEXT,
    "resolutionNote" TEXT,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_rules" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ruleType" TEXT NOT NULL,
    "thresholdValue" DOUBLE PRECISION,
    "thresholdUnit" TEXT,
    "channels" JSONB,
    "notifyEmail" BOOLEAN NOT NULL DEFAULT true,
    "notifySms" BOOLEAN NOT NULL DEFAULT false,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "reminders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "title" TEXT NOT NULL,
    "reminderType" TEXT NOT NULL DEFAULT 'MAINTENANCE',
    "dueDate" TIMESTAMPTZ(6) NOT NULL,
    "odometerDue" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "notes" TEXT,
    "ackHistory" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'ALL',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sentAt" TIMESTAMPTZ(6),
    "publishedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT,
    "subject" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'HARDWARE',
    "source" TEXT NOT NULL DEFAULT 'WEB',
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'CLOSED',
    "assignee" TEXT,
    "assigneeId" TEXT,
    "resolvedAt" TIMESTAMPTZ(6),
    "closedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technicians" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "specialty" TEXT NOT NULL DEFAULT 'GPS_INSTALLER',
    "skills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "region" TEXT NOT NULL DEFAULT 'Sydney Metro',
    "availabilityStatus" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "leaveFrom" TIMESTAMPTZ(6),
    "leaveTo" TIMESTAMPTZ(6),
    "leaveReason" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "technicians_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_tasks" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "technicianId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "title" TEXT NOT NULL,
    "taskType" TEXT NOT NULL DEFAULT 'INSPECTION',
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "scheduledFor" TIMESTAMPTZ(6) NOT NULL,
    "dueDate" TIMESTAMPTZ(6),
    "costAud" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMPTZ(6),
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "technician_tasks_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "tariff_plans" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "monthlyPriceAud" DOUBLE PRECISION NOT NULL,
    "maxVehicles" INTEGER NOT NULL,
    "features" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "tariff_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'TELEMATICS',
    "unitPriceAud" DOUBLE PRECISION NOT NULL,
    "stockQuantity" INTEGER NOT NULL DEFAULT 0,
    "reorderLevel" INTEGER NOT NULL DEFAULT 5,
    "barcode" TEXT,
    "supplierId" TEXT,
    "lastOrderedAt" TIMESTAMPTZ(6),
    "lastOrderQuantity" INTEGER,
    "location" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vendors" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "serviceType" TEXT NOT NULL DEFAULT 'MAINTENANCE',
    "paymentTerms" TEXT,
    "leadTimeDays" INTEGER,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY['read:fleet']::TEXT[],
    "lastUsedAt" TIMESTAMPTZ(6),
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT,
    "categoryId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "amountAud" DOUBLE PRECISION NOT NULL,
    "budgetAud" DOUBLE PRECISION,
    "approved" BOOLEAN NOT NULL DEFAULT true,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(6),
    "receiptUrl" TEXT,
    "isActual" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "incurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT,
    "liters" DOUBLE PRECISION NOT NULL,
    "costAud" DOUBLE PRECISION NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'REFILL',
    "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
    "unit" TEXT NOT NULL DEFAULT 'L',
    "unitPrice" DOUBLE PRECISION,
    "paymentMethod" TEXT,
    "receiptUrl" TEXT,
    "notes" TEXT,
    "isFullTank" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL DEFAULT 'CAN',
    "odometerKm" DOUBLE PRECISION,
    "stationName" TEXT,
    "voidedAt" TIMESTAMPTZ(6),
    "voidedBy" TEXT,
    "voidReason" TEXT,
    "createdBy" TEXT,
    "updatedBy" TEXT,
    "at" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "fuel_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_sensors" (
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

-- CreateTable
CREATE TABLE "fuel_sensor_readings" (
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

-- CreateTable
CREATE TABLE "fuel_adjustments" (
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

-- CreateTable
CREATE TABLE "load_readings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "weightKg" DOUBLE PRECISION NOT NULL,
    "maxKg" DOUBLE PRECISION NOT NULL DEFAULT 12000,
    "source" TEXT NOT NULL DEFAULT 'ANALOG',
    "overload" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "load_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_attendance" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "checkInAt" TIMESTAMPTZ(6) NOT NULL,
    "checkOutAt" TIMESTAMPTZ(6),
    "method" TEXT NOT NULL DEFAULT 'RFID',
    "hoursWorked" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "driver_attendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_layouts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "orderJson" JSONB NOT NULL,
    "visible" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dashboard_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_endpoints" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "secret" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "webhook_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_deliveries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "payloadJson" JSONB NOT NULL,
    "signature" TEXT NOT NULL,
    "statusCode" INTEGER,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "deliveredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dvir_reports" (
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
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dvir_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_connections" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "connected" BOOLEAN NOT NULL DEFAULT false,
    "encryptedToken" TEXT,
    "accountMapping" JSONB,
    "autoSync" BOOLEAN NOT NULL DEFAULT false,
    "lastSyncedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashcam_devices" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'DUAL',
    "streamUrl" TEXT,
    "firmwareVersion" TEXT,
    "lastEventAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "dashcam_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_events" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "dashcamId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6) NOT NULL,
    "videoUrl" TEXT,
    "thumbnailUrl" TEXT,
    "aiConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0.85,
    "driverId" TEXT,
    "coachingAssigned" BOOLEAN NOT NULL DEFAULT false,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shipments" (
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
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "shipments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planned_routes" (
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
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "planned_routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_predictions" (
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

-- CreateTable
CREATE TABLE "report_templates" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'CUSTOM',
    "widgetsJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "report_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "resellers" (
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

-- CreateTable
CREATE TABLE "branches" (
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

-- CreateTable
CREATE TABLE "sim_carriers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'AU',
    "apiBaseUrl" TEXT,
    "apiMode" TEXT NOT NULL DEFAULT 'MOCK',
    "supportedTechnologies" JSONB,
    "apnDefaults" JSONB,
    "contactEmail" TEXT,
    "website" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sim_carriers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sim_resources" (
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

-- CreateTable
CREATE TABLE "location_request_logs" (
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

-- CreateTable
CREATE TABLE "address_book_entries" (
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

-- CreateTable
CREATE TABLE "alert_escalation_rules" (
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

-- CreateTable
CREATE TABLE "ticket_comments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorEmail" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isInternal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_comments_pkey" PRIMARY KEY ("id")
);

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
    "phoneNumber" TEXT,
    "carrier" TEXT NOT NULL,
    "apn" TEXT NOT NULL,
    "apnUser" TEXT,
    "apnPassword" TEXT,
    "dataLimitMb" DOUBLE PRECISION NOT NULL DEFAULT 500,
    "dataUsedMb" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "assignedToDeviceId" TEXT,
    "assignedToVehicleId" TEXT,
    "activatedAt" TIMESTAMPTZ(6),
    "expiresAt" TIMESTAMPTZ(6),
    "dataSource" TEXT NOT NULL DEFAULT 'LIVE',
    "notes" TEXT,
    "deletedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sim_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sim_data_usage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "simCardId" TEXT NOT NULL,
    "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bytesUsed" BIGINT NOT NULL DEFAULT 0,
    "bytesRemaining" BIGINT NOT NULL DEFAULT 0,
    "billingPeriodStart" TIMESTAMPTZ(6) NOT NULL,
    "billingPeriodEnd" TIMESTAMPTZ(6) NOT NULL,
    "dataSource" TEXT NOT NULL DEFAULT 'LIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sim_data_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_heartbeats" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "expectedIntervalSec" INTEGER NOT NULL DEFAULT 180,
    "reportingIntervalSec" INTEGER NOT NULL DEFAULT 60,
    "gpsStaleThresholdSec" INTEGER NOT NULL DEFAULT 300,
    "deviceProfile" TEXT NOT NULL DEFAULT 'CONTINUOUS',
    "lastHeartbeatAt" TIMESTAMPTZ(6),
    "lastValidPositionAt" TIMESTAMPTZ(6),
    "missedHeartbeats" INTEGER NOT NULL DEFAULT 0,
    "batteryPct" DOUBLE PRECISION,
    "tcpConnected" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'NEVER_CONNECTED',
    "communicationStatus" TEXT NOT NULL DEFAULT 'NEVER_CONNECTED',
    "gpsStatus" TEXT NOT NULL DEFAULT 'NEVER_RECEIVED',
    "powerStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "cellularStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "dataSource" TEXT NOT NULL DEFAULT 'LIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "device_heartbeats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "telemetry_outbox" (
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

    CONSTRAINT "telemetry_outbox_pkey" PRIMARY KEY ("id")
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

-- CreateTable
CREATE TABLE "coaching_sessions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "videoEventId" TEXT,
    "managerNotes" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "driverAcknowledgedAt" TIMESTAMPTZ(6),
    "disputeNote" TEXT,
    "improvementScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "coaching_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_storages" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "retentionDays" INTEGER NOT NULL DEFAULT 90,
    "uploadedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_storages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "technicianId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "scheduledAt" TIMESTAMPTZ(6),
    "startedAt" TIMESTAMPTZ(6),
    "completedAt" TIMESTAMPTZ(6),
    "laborHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "laborRate" DOUBLE PRECISION NOT NULL DEFAULT 115,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_order_parts" (
    "id" TEXT NOT NULL,
    "workOrderId" TEXT NOT NULL,
    "partId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "work_order_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "partsJson" JSONB NOT NULL,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "orderedAt" TIMESTAMPTZ(6),
    "receivedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_card_mappings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "cardNumber" TEXT NOT NULL,
    "vehicleId" TEXT,
    "registrationNumber" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_card_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coaching_programs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "triggersJson" JSONB NOT NULL,
    "durationDays" INTEGER NOT NULL DEFAULT 14,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "coaching_programs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coaching_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "videoEventId" TEXT,
    "assignedBy" TEXT,
    "assignedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueDate" TIMESTAMPTZ(6) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "driverNotes" TEXT,
    "managerFeedback" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "coaching_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "coaching_feedbacks" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'CONSTRUCTIVE',
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coaching_feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'TRAILER',
    "serialNumber" TEXT NOT NULL,
    "bleBeaconId" TEXT,
    "gpsDeviceId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "lastLocation" TEXT,
    "lastLatitude" DOUBLE PRECISION,
    "lastLongitude" DOUBLE PRECISION,
    "lastSeenAt" TIMESTAMPTZ(6),
    "assignedToVehicleId" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_movements" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "fromLocation" TEXT NOT NULL,
    "toLocation" TEXT NOT NULL,
    "movedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "movedBy" TEXT,

    CONSTRAINT "asset_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ble_beacons" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "assetId" TEXT,
    "uuid" TEXT NOT NULL,
    "major" INTEGER NOT NULL DEFAULT 1,
    "minor" INTEGER NOT NULL DEFAULT 1,
    "batteryLevel" INTEGER NOT NULL DEFAULT 95,
    "lastSeenAt" TIMESTAMPTZ(6),
    "rssi" INTEGER NOT NULL DEFAULT -65,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ble_beacons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emission_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "date" TIMESTAMPTZ(6) NOT NULL,
    "co2Kg" DOUBLE PRECISION NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'SCOPE_1',
    "source" TEXT NOT NULL DEFAULT 'FUEL',
    "calculationMethod" TEXT NOT NULL DEFAULT 'FUEL_BASED',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "emission_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sustainability_reports" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "periodStart" TIMESTAMPTZ(6) NOT NULL,
    "periodEnd" TIMESTAMPTZ(6) NOT NULL,
    "totalCo2Kg" DOUBLE PRECISION NOT NULL,
    "co2PerKm" DOUBLE PRECISION NOT NULL,
    "co2PerVehicle" DOUBLE PRECISION NOT NULL,
    "reductionTarget" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "actualReduction" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sustainability_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eld_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "date" TIMESTAMPTZ(6) NOT NULL,
    "dutyStatus" TEXT NOT NULL DEFAULT 'OFF_DUTY',
    "startAt" TIMESTAMPTZ(6) NOT NULL,
    "endAt" TIMESTAMPTZ(6),
    "odometerStart" DOUBLE PRECISION,
    "odometerEnd" DOUBLE PRECISION,
    "locationStart" TEXT,
    "locationEnd" TEXT,
    "editReason" TEXT,
    "editedBy" TEXT,
    "editedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "eld_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ifta_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "quarter" TEXT NOT NULL,
    "jurisdiction" TEXT NOT NULL,
    "distanceKm" DOUBLE PRECISION NOT NULL,
    "fuelLiters" DOUBLE PRECISION NOT NULL,
    "fuelType" TEXT NOT NULL DEFAULT 'DIESEL',
    "taxRate" DOUBLE PRECISION NOT NULL,
    "taxAmount" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ifta_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hos_violations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL,
    "resolvedAt" TIMESTAMPTZ(6),
    "resolution" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hos_violations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "yards" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "geofenceId" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 25,
    "currentOccupancy" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "yards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parking_spots" (
    "id" TEXT NOT NULL,
    "yardId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'TRUCK',
    "occupied" BOOLEAN NOT NULL DEFAULT false,
    "occupiedByAssetId" TEXT,
    "occupiedSince" TIMESTAMPTZ(6),
    "chargingStatus" TEXT,
    "etaFullMin" INTEGER,

    CONSTRAINT "parking_spots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gate_events" (
    "id" TEXT NOT NULL,
    "yardId" TEXT NOT NULL,
    "assetId" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'ENTRY',
    "timestamp" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gateNumber" TEXT NOT NULL DEFAULT 'Gate 1',
    "photoUrl" TEXT,

    CONSTRAINT "gate_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "yard_moves" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "fromSpotId" TEXT NOT NULL,
    "toSpotId" TEXT NOT NULL,
    "movedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "movedBy" TEXT,

    CONSTRAINT "yard_moves_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_slug_key" ON "tenants"("slug");

-- CreateIndex
CREATE INDEX "tenants_resellerId_idx" ON "tenants"("resellerId");

-- CreateIndex
CREATE INDEX "users_tenantId_idx" ON "users"("tenantId");

-- CreateIndex
CREATE INDEX "users_tenantId_deletedAt_idx" ON "users"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "users_tenantId_email_key" ON "users"("tenantId", "email");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_status_idx" ON "vehicles"("tenantId", "status");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_companyName_branchName_idx" ON "vehicles"("tenantId", "companyName", "branchName");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_lastPositionAt_idx" ON "vehicles"("tenantId", "lastPositionAt");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_isEv_idx" ON "vehicles"("tenantId", "isEv");

-- CreateIndex
CREATE INDEX "vehicles_tenantId_deletedAt_idx" ON "vehicles"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_tenantId_registrationNumber_key" ON "vehicles"("tenantId", "registrationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "gps_devices_vehicleId_key" ON "gps_devices"("vehicleId");

-- CreateIndex
CREATE INDEX "gps_devices_tenantId_traccarDeviceId_idx" ON "gps_devices"("tenantId", "traccarDeviceId");

-- CreateIndex
CREATE INDEX "gps_devices_tenantId_isFaulty_idx" ON "gps_devices"("tenantId", "isFaulty");

-- CreateIndex
CREATE UNIQUE INDEX "gps_devices_tenantId_imei_key" ON "gps_devices"("tenantId", "imei");

-- CreateIndex
CREATE INDEX "positions_tenantId_vehicleId_fixTime_idx" ON "positions"("tenantId", "vehicleId", "fixTime" DESC);

-- CreateIndex
CREATE INDEX "positions_tenantId_gpsDeviceId_fixTime_idx" ON "positions"("tenantId", "gpsDeviceId", "fixTime" DESC);

-- CreateIndex
CREATE INDEX "positions_tenantId_fixTime_idx" ON "positions"("tenantId", "fixTime" DESC);

-- CreateIndex
CREATE INDEX "positions_vehicleId_fixTime_idx" ON "positions"("vehicleId", "fixTime" DESC);

-- CreateIndex
CREATE INDEX "drivers_tenantId_status_idx" ON "drivers"("tenantId", "status");

-- CreateIndex
CREATE INDEX "drivers_tenantId_rfidId_idx" ON "drivers"("tenantId", "rfidId");

-- CreateIndex
CREATE INDEX "drivers_tenantId_deletedAt_idx" ON "drivers"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_tenantId_licenseNumber_key" ON "drivers"("tenantId", "licenseNumber");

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
CREATE INDEX "geofences_tenantId_isActive_idx" ON "geofences"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "geofences_tenantId_deletedAt_idx" ON "geofences"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "geofences_tenantId_name_key" ON "geofences"("tenantId", "name");

-- CreateIndex
CREATE INDEX "geofence_events_tenantId_occurredAt_idx" ON "geofence_events"("tenantId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "geofence_events_tenantId_geofenceId_idx" ON "geofence_events"("tenantId", "geofenceId");

-- CreateIndex
CREATE INDEX "geofence_events_tenantId_vehicleId_idx" ON "geofence_events"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "geofence_events_tenantId_vehicleId_occurredAt_idx" ON "geofence_events"("tenantId", "vehicleId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "alerts_tenantId_severity_occurredAt_idx" ON "alerts"("tenantId", "severity", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "alerts_tenantId_isAcknowledged_idx" ON "alerts"("tenantId", "isAcknowledged");

-- CreateIndex
CREATE INDEX "alerts_tenantId_priority_isAcknowledged_idx" ON "alerts"("tenantId", "priority", "isAcknowledged");

-- CreateIndex
CREATE INDEX "alerts_tenantId_vehicleId_occurredAt_idx" ON "alerts"("tenantId", "vehicleId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "alerts_tenantId_deletedAt_idx" ON "alerts"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "alerts_tenantId_code_key" ON "alerts"("tenantId", "code");

-- CreateIndex
CREATE INDEX "alert_rules_tenantId_isEnabled_idx" ON "alert_rules"("tenantId", "isEnabled");

-- CreateIndex
CREATE INDEX "alert_rules_tenantId_deletedAt_idx" ON "alert_rules"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "alert_rules_tenantId_code_key" ON "alert_rules"("tenantId", "code");

-- CreateIndex
CREATE INDEX "alert_deliveries_tenantId_alertId_at_idx" ON "alert_deliveries"("tenantId", "alertId", "at" DESC);

-- CreateIndex
CREATE INDEX "alert_deliveries_tenantId_channel_status_idx" ON "alert_deliveries"("tenantId", "channel", "status");

-- CreateIndex
CREATE INDEX "reminders_tenantId_status_dueDate_idx" ON "reminders"("tenantId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "reminders_tenantId_deletedAt_idx" ON "reminders"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "reminders_tenantId_code_key" ON "reminders"("tenantId", "code");

-- CreateIndex
CREATE INDEX "announcements_tenantId_isActive_idx" ON "announcements"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "announcements_tenantId_deletedAt_idx" ON "announcements"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "announcements_tenantId_code_key" ON "announcements"("tenantId", "code");

-- CreateIndex
CREATE INDEX "tickets_tenantId_status_idx" ON "tickets"("tenantId", "status");

-- CreateIndex
CREATE INDEX "tickets_tenantId_source_idx" ON "tickets"("tenantId", "source");

-- CreateIndex
CREATE INDEX "tickets_tenantId_deletedAt_idx" ON "tickets"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_tenantId_code_key" ON "tickets"("tenantId", "code");

-- CreateIndex
CREATE INDEX "technicians_tenantId_availabilityStatus_idx" ON "technicians"("tenantId", "availabilityStatus");

-- CreateIndex
CREATE INDEX "technicians_tenantId_deletedAt_idx" ON "technicians"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_tenantId_code_key" ON "technicians"("tenantId", "code");

-- CreateIndex
CREATE INDEX "technician_tasks_tenantId_status_scheduledFor_idx" ON "technician_tasks"("tenantId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "technician_tasks_tenantId_deletedAt_idx" ON "technician_tasks"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "technician_tasks_tenantId_code_key" ON "technician_tasks"("tenantId", "code");

-- CreateIndex
CREATE INDEX "technician_leaves_tenantId_technicianId_startDate_idx" ON "technician_leaves"("tenantId", "technicianId", "startDate");

-- CreateIndex
CREATE INDEX "technician_leaves_tenantId_deletedAt_idx" ON "technician_leaves"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "technician_leaves_tenantId_code_key" ON "technician_leaves"("tenantId", "code");

-- CreateIndex
CREATE INDEX "tariff_plans_tenantId_isActive_idx" ON "tariff_plans"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "tariff_plans_tenantId_deletedAt_idx" ON "tariff_plans"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "tariff_plans_tenantId_code_key" ON "tariff_plans"("tenantId", "code");

-- CreateIndex
CREATE INDEX "parts_tenantId_category_idx" ON "parts"("tenantId", "category");

-- CreateIndex
CREATE INDEX "parts_tenantId_deletedAt_idx" ON "parts"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "parts_tenantId_sku_key" ON "parts"("tenantId", "sku");

-- CreateIndex
CREATE INDEX "vendors_tenantId_deletedAt_idx" ON "vendors"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_tenantId_code_key" ON "vendors"("tenantId", "code");

-- CreateIndex
CREATE INDEX "api_keys_tenantId_revokedAt_idx" ON "api_keys"("tenantId", "revokedAt");

-- CreateIndex
CREATE INDEX "api_keys_tenantId_deletedAt_idx" ON "api_keys"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_tenantId_keyHash_key" ON "api_keys"("tenantId", "keyHash");

-- CreateIndex
CREATE INDEX "expense_categories_tenantId_deletedAt_idx" ON "expense_categories"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_tenantId_code_key" ON "expense_categories"("tenantId", "code");

-- CreateIndex
CREATE INDEX "expenses_tenantId_incurredAt_idx" ON "expenses"("tenantId", "incurredAt" DESC);

-- CreateIndex
CREATE INDEX "expenses_tenantId_categoryId_idx" ON "expenses"("tenantId", "categoryId");

-- CreateIndex
CREATE INDEX "expenses_tenantId_vehicleId_idx" ON "expenses"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "expenses_tenantId_deletedAt_idx" ON "expenses"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_tenantId_code_key" ON "expenses"("tenantId", "code");

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_vehicleId_at_idx" ON "fuel_records"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_driverId_at_idx" ON "fuel_records"("tenantId", "driverId", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_fuelType_at_idx" ON "fuel_records"("tenantId", "fuelType", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_type_at_idx" ON "fuel_records"("tenantId", "type", "at" DESC);

-- CreateIndex
CREATE INDEX "fuel_records_tenantId_deletedAt_idx" ON "fuel_records"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_records_tenantId_code_key" ON "fuel_records"("tenantId", "code");

-- CreateIndex
CREATE INDEX "fuel_sensors_tenantId_vehicleId_idx" ON "fuel_sensors"("tenantId", "vehicleId");

-- CreateIndex
CREATE INDEX "fuel_sensors_tenantId_healthStatus_idx" ON "fuel_sensors"("tenantId", "healthStatus");

-- CreateIndex
CREATE INDEX "fuel_sensors_tenantId_deletedAt_idx" ON "fuel_sensors"("tenantId", "deletedAt");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_sensors_tenantId_sensorCode_key" ON "fuel_sensors"("tenantId", "sensorCode");

-- CreateIndex
CREATE INDEX "fuel_sensor_readings_tenantId_vehicleId_recordedAt_idx" ON "fuel_sensor_readings"("tenantId", "vehicleId", "recordedAt" DESC);

-- CreateIndex
CREATE INDEX "fuel_sensor_readings_tenantId_sensorId_recordedAt_idx" ON "fuel_sensor_readings"("tenantId", "sensorId", "recordedAt" DESC);

-- CreateIndex
CREATE INDEX "fuel_sensor_readings_tenantId_quality_idx" ON "fuel_sensor_readings"("tenantId", "quality");

-- CreateIndex
CREATE INDEX "fuel_adjustments_tenantId_vehicleId_targetDate_idx" ON "fuel_adjustments"("tenantId", "vehicleId", "targetDate" DESC);

-- CreateIndex
CREATE INDEX "fuel_adjustments_tenantId_status_idx" ON "fuel_adjustments"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_adjustments_tenantId_code_key" ON "fuel_adjustments"("tenantId", "code");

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
CREATE INDEX "load_readings_tenantId_vehicleId_at_idx" ON "load_readings"("tenantId", "vehicleId", "at" DESC);

-- CreateIndex
CREATE INDEX "load_readings_tenantId_overload_idx" ON "load_readings"("tenantId", "overload");

-- CreateIndex
CREATE INDEX "driver_attendance_tenantId_date_idx" ON "driver_attendance"("tenantId", "date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "driver_attendance_tenantId_driverId_date_key" ON "driver_attendance"("tenantId", "driverId", "date");

-- CreateIndex
CREATE INDEX "dashboard_layouts_tenantId_userId_idx" ON "dashboard_layouts"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "webhook_endpoints_tenantId_active_idx" ON "webhook_endpoints"("tenantId", "active");

-- CreateIndex
CREATE INDEX "webhook_deliveries_tenantId_endpointId_deliveredAt_idx" ON "webhook_deliveries"("tenantId", "endpointId", "deliveredAt" DESC);

-- CreateIndex
CREATE INDEX "dvir_reports_tenantId_vehicleId_createdAt_idx" ON "dvir_reports"("tenantId", "vehicleId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "dvir_reports_tenantId_status_idx" ON "dvir_reports"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_connections_tenantId_provider_key" ON "accounting_connections"("tenantId", "provider");

-- CreateIndex
CREATE INDEX "dashcam_devices_tenantId_vehicleId_idx" ON "dashcam_devices"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "dashcam_devices_tenantId_serial_key" ON "dashcam_devices"("tenantId", "serial");

-- CreateIndex
CREATE INDEX "video_events_tenantId_type_startAt_idx" ON "video_events"("tenantId", "type", "startAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "customers_tenantId_email_key" ON "customers"("tenantId", "email");

-- CreateIndex
CREATE INDEX "shipments_tenantId_customerId_status_idx" ON "shipments"("tenantId", "customerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "shipments_tenantId_code_key" ON "shipments"("tenantId", "code");

-- CreateIndex
CREATE INDEX "planned_routes_tenantId_status_idx" ON "planned_routes"("tenantId", "status");

-- CreateIndex
CREATE INDEX "maintenance_predictions_tenantId_confidence_predictedFailur_idx" ON "maintenance_predictions"("tenantId", "confidence", "predictedFailureDate");

-- CreateIndex
CREATE INDEX "report_templates_tenantId_type_idx" ON "report_templates"("tenantId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "resellers_code_key" ON "resellers"("code");

-- CreateIndex
CREATE INDEX "branches_tenantId_idx" ON "branches"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "branches_tenantId_code_key" ON "branches"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sim_carriers_tenantId_code_key" ON "sim_carriers"("tenantId", "code");

-- CreateIndex
CREATE INDEX "sim_resources_tenantId_vehicleId_idx" ON "sim_resources"("tenantId", "vehicleId");

-- CreateIndex
CREATE UNIQUE INDEX "sim_resources_tenantId_iccid_key" ON "sim_resources"("tenantId", "iccid");

-- CreateIndex
CREATE INDEX "location_request_logs_tenantId_requestedAt_idx" ON "location_request_logs"("tenantId", "requestedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "address_book_entries_tenantId_code_key" ON "address_book_entries"("tenantId", "code");

-- CreateIndex
CREATE INDEX "alert_escalation_rules_tenantId_idx" ON "alert_escalation_rules"("tenantId");

-- CreateIndex
CREATE INDEX "ticket_comments_tenantId_ticketId_idx" ON "ticket_comments"("tenantId", "ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "gps_device_models_model_key" ON "gps_device_models"("model");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_status_idx" ON "sim_cards"("tenantId", "status");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_carrier_idx" ON "sim_cards"("tenantId", "carrier");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_deletedAt_idx" ON "sim_cards"("tenantId", "deletedAt");

-- CreateIndex
CREATE INDEX "sim_cards_tenantId_expiresAt_idx" ON "sim_cards"("tenantId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "sim_cards_tenantId_iccid_key" ON "sim_cards"("tenantId", "iccid");

-- CreateIndex
CREATE INDEX "sim_data_usage_tenantId_simCardId_timestamp_idx" ON "sim_data_usage"("tenantId", "simCardId", "timestamp" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "device_heartbeats_deviceId_key" ON "device_heartbeats"("deviceId");

-- CreateIndex
CREATE INDEX "device_heartbeats_tenantId_status_idx" ON "device_heartbeats"("tenantId", "status");

-- CreateIndex
CREATE INDEX "device_heartbeats_tenantId_communicationStatus_idx" ON "device_heartbeats"("tenantId", "communicationStatus");

-- CreateIndex
CREATE INDEX "device_heartbeats_tenantId_lastHeartbeatAt_idx" ON "device_heartbeats"("tenantId", "lastHeartbeatAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "telemetry_outbox_dedupeKey_key" ON "telemetry_outbox"("dedupeKey");

-- CreateIndex
CREATE INDEX "telemetry_outbox_status_createdAt_idx" ON "telemetry_outbox"("status", "createdAt");

-- CreateIndex
CREATE INDEX "telemetry_outbox_tenantId_status_idx" ON "telemetry_outbox"("tenantId", "status");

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

-- CreateIndex
CREATE INDEX "coaching_sessions_tenantId_status_idx" ON "coaching_sessions"("tenantId", "status");

-- CreateIndex
CREATE INDEX "video_storages_tenantId_uploadedAt_idx" ON "video_storages"("tenantId", "uploadedAt" DESC);

-- CreateIndex
CREATE INDEX "work_orders_tenantId_status_priority_idx" ON "work_orders"("tenantId", "status", "priority");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_tenantId_code_key" ON "work_orders"("tenantId", "code");

-- CreateIndex
CREATE INDEX "work_order_parts_workOrderId_idx" ON "work_order_parts"("workOrderId");

-- CreateIndex
CREATE INDEX "purchase_orders_tenantId_status_idx" ON "purchase_orders"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_tenantId_code_key" ON "purchase_orders"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_card_mappings_tenantId_cardNumber_key" ON "fuel_card_mappings"("tenantId", "cardNumber");

-- CreateIndex
CREATE INDEX "coaching_programs_tenantId_active_idx" ON "coaching_programs"("tenantId", "active");

-- CreateIndex
CREATE INDEX "coaching_assignments_tenantId_status_dueDate_idx" ON "coaching_assignments"("tenantId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "coaching_feedbacks_assignmentId_idx" ON "coaching_feedbacks"("assignmentId");

-- CreateIndex
CREATE INDEX "assets_tenantId_type_status_idx" ON "assets"("tenantId", "type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "assets_tenantId_serialNumber_key" ON "assets"("tenantId", "serialNumber");

-- CreateIndex
CREATE INDEX "asset_movements_assetId_movedAt_idx" ON "asset_movements"("assetId", "movedAt" DESC);

-- CreateIndex
CREATE INDEX "ble_beacons_tenantId_uuid_idx" ON "ble_beacons"("tenantId", "uuid");

-- CreateIndex
CREATE INDEX "emission_records_tenantId_date_idx" ON "emission_records"("tenantId", "date" DESC);

-- CreateIndex
CREATE INDEX "sustainability_reports_tenantId_periodStart_idx" ON "sustainability_reports"("tenantId", "periodStart" DESC);

-- CreateIndex
CREATE INDEX "eld_records_tenantId_driverId_date_idx" ON "eld_records"("tenantId", "driverId", "date" DESC);

-- CreateIndex
CREATE INDEX "ifta_records_tenantId_quarter_jurisdiction_idx" ON "ifta_records"("tenantId", "quarter", "jurisdiction");

-- CreateIndex
CREATE INDEX "hos_violations_tenantId_driverId_occurredAt_idx" ON "hos_violations"("tenantId", "driverId", "occurredAt" DESC);

-- CreateIndex
CREATE INDEX "yards_tenantId_idx" ON "yards"("tenantId");

-- CreateIndex
CREATE INDEX "parking_spots_yardId_type_occupied_idx" ON "parking_spots"("yardId", "type", "occupied");

-- CreateIndex
CREATE INDEX "gate_events_yardId_timestamp_idx" ON "gate_events"("yardId", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "yard_moves_tenantId_movedAt_idx" ON "yard_moves"("tenantId", "movedAt" DESC);

-- AddForeignKey
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_resellerId_fkey" FOREIGN KEY ("resellerId") REFERENCES "resellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gps_devices" ADD CONSTRAINT "gps_devices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gps_devices" ADD CONSTRAINT "gps_devices_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gps_devices" ADD CONSTRAINT "gps_devices_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "gps_device_models"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_gpsDeviceId_fkey" FOREIGN KEY ("gpsDeviceId") REFERENCES "gps_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "positions" ADD CONSTRAINT "positions_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_assignedVehicleId_fkey" FOREIGN KEY ("assignedVehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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
ALTER TABLE "geofences" ADD CONSTRAINT "geofences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_events" ADD CONSTRAINT "geofence_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_events" ADD CONSTRAINT "geofence_events_geofenceId_fkey" FOREIGN KEY ("geofenceId") REFERENCES "geofences"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_events" ADD CONSTRAINT "geofence_events_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "alert_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_rules" ADD CONSTRAINT "alert_rules_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_deliveries" ADD CONSTRAINT "alert_deliveries_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technicians" ADD CONSTRAINT "technicians_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_tasks" ADD CONSTRAINT "technician_tasks_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_tasks" ADD CONSTRAINT "technician_tasks_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_tasks" ADD CONSTRAINT "technician_tasks_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_leaves" ADD CONSTRAINT "technician_leaves_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_leaves" ADD CONSTRAINT "technician_leaves_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariff_plans" ADD CONSTRAINT "tariff_plans_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts" ADD CONSTRAINT "parts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parts" ADD CONSTRAINT "parts_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_records" ADD CONSTRAINT "fuel_records_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_sensors" ADD CONSTRAINT "fuel_sensors_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_sensors" ADD CONSTRAINT "fuel_sensors_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "fuel_sensors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_sensor_readings" ADD CONSTRAINT "fuel_sensor_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_fuelRecordId_fkey" FOREIGN KEY ("fuelRecordId") REFERENCES "fuel_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_adjustments" ADD CONSTRAINT "fuel_adjustments_sensorId_fkey" FOREIGN KEY ("sensorId") REFERENCES "fuel_sensors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "load_readings" ADD CONSTRAINT "load_readings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "load_readings" ADD CONSTRAINT "load_readings_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_attendance" ADD CONSTRAINT "driver_attendance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_attendance" ADD CONSTRAINT "driver_attendance_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_layouts" ADD CONSTRAINT "dashboard_layouts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_endpoints" ADD CONSTRAINT "webhook_endpoints_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "webhook_deliveries" ADD CONSTRAINT "webhook_deliveries_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "webhook_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dvir_reports" ADD CONSTRAINT "dvir_reports_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_connections" ADD CONSTRAINT "accounting_connections_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashcam_devices" ADD CONSTRAINT "dashcam_devices_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashcam_devices" ADD CONSTRAINT "dashcam_devices_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_events" ADD CONSTRAINT "video_events_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_events" ADD CONSTRAINT "video_events_dashcamId_fkey" FOREIGN KEY ("dashcamId") REFERENCES "dashcam_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planned_routes" ADD CONSTRAINT "planned_routes_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_predictions" ADD CONSTRAINT "maintenance_predictions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_predictions" ADD CONSTRAINT "maintenance_predictions_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_carriers" ADD CONSTRAINT "sim_carriers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_carrierId_fkey" FOREIGN KEY ("carrierId") REFERENCES "sim_carriers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_resources" ADD CONSTRAINT "sim_resources_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_simResourceId_fkey" FOREIGN KEY ("simResourceId") REFERENCES "sim_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_request_logs" ADD CONSTRAINT "location_request_logs_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "address_book_entries" ADD CONSTRAINT "address_book_entries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_escalation_rules" ADD CONSTRAINT "alert_escalation_rules_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_comments" ADD CONSTRAINT "ticket_comments_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_cards" ADD CONSTRAINT "sim_cards_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_cards" ADD CONSTRAINT "sim_cards_assignedToDeviceId_fkey" FOREIGN KEY ("assignedToDeviceId") REFERENCES "gps_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_cards" ADD CONSTRAINT "sim_cards_assignedToVehicleId_fkey" FOREIGN KEY ("assignedToVehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_data_usage" ADD CONSTRAINT "sim_data_usage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sim_data_usage" ADD CONSTRAINT "sim_data_usage_simCardId_fkey" FOREIGN KEY ("simCardId") REFERENCES "sim_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_heartbeats" ADD CONSTRAINT "device_heartbeats_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_heartbeats" ADD CONSTRAINT "device_heartbeats_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "gps_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "telemetry_outbox" ADD CONSTRAINT "telemetry_outbox_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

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

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_sessions" ADD CONSTRAINT "coaching_sessions_videoEventId_fkey" FOREIGN KEY ("videoEventId") REFERENCES "video_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_storages" ADD CONSTRAINT "video_storages_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_parts" ADD CONSTRAINT "work_order_parts_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "work_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_order_parts" ADD CONSTRAINT "work_order_parts_partId_fkey" FOREIGN KEY ("partId") REFERENCES "parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "vendors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_card_mappings" ADD CONSTRAINT "fuel_card_mappings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_programs" ADD CONSTRAINT "coaching_programs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_assignments" ADD CONSTRAINT "coaching_assignments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_assignments" ADD CONSTRAINT "coaching_assignments_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_assignments" ADD CONSTRAINT "coaching_assignments_programId_fkey" FOREIGN KEY ("programId") REFERENCES "coaching_programs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_assignments" ADD CONSTRAINT "coaching_assignments_videoEventId_fkey" FOREIGN KEY ("videoEventId") REFERENCES "video_events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "coaching_feedbacks" ADD CONSTRAINT "coaching_feedbacks_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "coaching_assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_assignedToVehicleId_fkey" FOREIGN KEY ("assignedToVehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_movements" ADD CONSTRAINT "asset_movements_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ble_beacons" ADD CONSTRAINT "ble_beacons_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ble_beacons" ADD CONSTRAINT "ble_beacons_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emission_records" ADD CONSTRAINT "emission_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emission_records" ADD CONSTRAINT "emission_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sustainability_reports" ADD CONSTRAINT "sustainability_reports_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eld_records" ADD CONSTRAINT "eld_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eld_records" ADD CONSTRAINT "eld_records_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eld_records" ADD CONSTRAINT "eld_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ifta_records" ADD CONSTRAINT "ifta_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ifta_records" ADD CONSTRAINT "ifta_records_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hos_violations" ADD CONSTRAINT "hos_violations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hos_violations" ADD CONSTRAINT "hos_violations_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "yards" ADD CONSTRAINT "yards_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "parking_spots" ADD CONSTRAINT "parking_spots_yardId_fkey" FOREIGN KEY ("yardId") REFERENCES "yards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_events" ADD CONSTRAINT "gate_events_yardId_fkey" FOREIGN KEY ("yardId") REFERENCES "yards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_events" ADD CONSTRAINT "gate_events_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_events" ADD CONSTRAINT "gate_events_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_events" ADD CONSTRAINT "gate_events_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "yard_moves" ADD CONSTRAINT "yard_moves_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "yard_moves" ADD CONSTRAINT "yard_moves_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

