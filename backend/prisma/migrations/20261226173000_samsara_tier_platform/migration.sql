-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable
ALTER TABLE "dashcam_devices" ADD COLUMN     "firmwareVersion" TEXT;

-- AlterTable

-- AlterTable

-- AlterTable
ALTER TABLE "parts" ADD COLUMN     "barcode" TEXT,
ADD COLUMN     "lastOrderQuantity" INTEGER,
ADD COLUMN     "lastOrderedAt" TIMESTAMPTZ(6),
ADD COLUMN     "supplierId" TEXT;

-- AlterTable

-- AlterTable

-- AlterTable

-- AlterTable
ALTER TABLE "vendors" ADD COLUMN     "leadTimeDays" INTEGER,
ADD COLUMN     "paymentTerms" TEXT;

-- AlterTable
ALTER TABLE "video_events" ADD COLUMN     "coachingAssigned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "driverId" TEXT;

-- AlterTable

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
ALTER TABLE "parts" ADD CONSTRAINT "parts_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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

