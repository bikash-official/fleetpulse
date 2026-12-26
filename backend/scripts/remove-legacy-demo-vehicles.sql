-- FleetPulse Task 1b: Transactional cleanup of the 10 legacy mock-data demo vehicles (NSW-FP101..110)
-- These 10 rows are throwaway local simulator seed data, NOT customer data.
-- Safe to re-run (idempotent inside a single atomic transaction).

BEGIN;

CREATE TEMP TABLE legacy_vehicle_ids ON COMMIT DROP AS
SELECT id
FROM vehicles
WHERE "tenantId" = 'tenant_fleetpulse_sydney'
  AND "registrationNumber" IN (
    'NSW-FP101','NSW-FP102','NSW-FP103','NSW-FP104','NSW-FP105',
    'NSW-FP106','NSW-FP107','NSW-FP108','NSW-FP109','NSW-FP110'
  );

CREATE TEMP TABLE legacy_device_ids ON COMMIT DROP AS
SELECT id
FROM gps_devices
WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);

-- Unassign any drivers or nullable references pointing to legacy vehicles
UPDATE drivers SET "assignedVehicleId" = NULL WHERE "assignedVehicleId" IN (SELECT id FROM legacy_vehicle_ids);
UPDATE reminders SET "vehicleId" = NULL WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
UPDATE tickets SET "vehicleId" = NULL WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
UPDATE technician_tasks SET "vehicleId" = NULL WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
UPDATE elog_entries SET "vehicleId" = NULL WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);

-- Delete alert deliveries linked to alerts on legacy vehicles, then alerts
DELETE FROM alert_deliveries
WHERE "alertId" IN (SELECT id FROM alerts WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids));
DELETE FROM alerts WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);

-- Delete all child telemetry and business rows referencing legacy vehicles/devices
DELETE FROM positions WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids) OR "gpsDeviceId" IN (SELECT id FROM legacy_device_ids);
DELETE FROM trips WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM geofence_events WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM driver_assignments WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM fuel_records WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM bms_readings WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM obd_readings WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM temperature_readings WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM rfid_scans WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM expenses WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM documents WHERE "ownerType" = 'VEHICLE' AND "ownerId" IN (SELECT id FROM legacy_vehicle_ids);
DELETE FROM command_logs WHERE "vehicleId" IN (SELECT id FROM legacy_vehicle_ids) OR "gpsDeviceId" IN (SELECT id FROM legacy_device_ids);
DELETE FROM device_error_logs WHERE "gpsDeviceId" IN (SELECT id FROM legacy_device_ids);

-- Delete GPS devices and finally the 10 legacy demo vehicles
DELETE FROM gps_devices WHERE id IN (SELECT id FROM legacy_device_ids);
DELETE FROM vehicles WHERE id IN (SELECT id FROM legacy_vehicle_ids);

COMMIT;
