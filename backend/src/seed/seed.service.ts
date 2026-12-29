import { Injectable, Logger } from '@nestjs/common';
import { VehicleStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const FULL_FLEET_TENANT_ID = 'tenant_fleetpulse_sydney';

interface FleetHub {
  companyName: string;
  branchName: string;
  lat: number;
  lon: number;
  group: string;
}

interface VehicleModelSpec {
  make: string;
  model: string;
  label: string;
}

const SYDNEY_HUBS: FleetHub[] = [
  { companyName: 'FleetPulse Logistics Pty Ltd', branchName: 'Sydney Metro Hub', lat: -33.8688, lon: 151.2093, group: 'Urban Delivery' },
  { companyName: 'FleetPulse Logistics Pty Ltd', branchName: 'Western Sydney Depot', lat: -33.815, lon: 151.0011, group: 'Urban Delivery' },
  { companyName: 'FleetPulse Logistics Pty Ltd', branchName: 'Alexandria Freight Yard', lat: -33.9086, lon: 151.1965, group: 'Urban Delivery' },
  { companyName: 'Harbour City Cold Chain', branchName: 'Airport Freight Terminal', lat: -33.9399, lon: 151.1753, group: 'Cold Chain' },
  { companyName: 'Harbour City Cold Chain', branchName: 'North Shore Operations', lat: -33.7969, lon: 151.1831, group: 'Cold Chain' },
  { companyName: 'Harbour City Cold Chain', branchName: 'Port Botany Container Park', lat: -33.9721, lon: 151.2195, group: 'Cold Chain' },
  { companyName: 'Pacific Linehaul Australia', branchName: 'Bankstown Distribution', lat: -33.9173, lon: 151.0352, group: 'Linehaul' },
  { companyName: 'Pacific Linehaul Australia', branchName: 'Blacktown Logistics Hub', lat: -33.771, lon: 150.9063, group: 'Linehaul' },
  { companyName: 'Pacific Linehaul Australia', branchName: 'Liverpool South Depot', lat: -33.92, lon: 150.9255, group: 'Linehaul' },
  { companyName: 'Southern Cross Civil Fleet', branchName: 'Ryde Engineering Base', lat: -33.8148, lon: 151.1017, group: 'Civil Fleet' },
  { companyName: 'Southern Cross Civil Fleet', branchName: 'Penrith Corridor Yard', lat: -33.7507, lon: 150.6877, group: 'Civil Fleet' },
  { companyName: 'Southern Cross Civil Fleet', branchName: 'Sutherland Shire Depot', lat: -34.031, lon: 151.057, group: 'Civil Fleet' },
];

const VEHICLE_SPECS: VehicleModelSpec[] = [
  { make: 'Isuzu', model: 'NQR 87-190', label: 'Rigid Freight' },
  { make: 'Isuzu', model: 'FRR 110-260', label: 'Pantech Truck' },
  { make: 'Ford', model: 'Transit Custom', label: 'Courier Van' },
  { make: 'Ford', model: 'Ranger XL', label: 'Service Ute' },
  { make: 'Volvo', model: 'FH16', label: 'Prime Mover' },
  { make: 'Volvo', model: 'FM 460', label: 'Linehaul Rig' },
  { make: 'Hino', model: '500 Series FC', label: 'Cold Cargo' },
  { make: 'Mercedes-Benz', model: 'Sprinter 314 CDI', label: 'Metro Express' },
  { make: 'Toyota', model: 'HiLux SR5', label: 'Field Utility' },
  { make: 'Fuso', model: 'Canter 515', label: 'Urban Tipper' },
  { make: 'Scania', model: 'R500', label: 'Container Rig' },
  { make: 'Kenworth', model: 'T610', label: 'Heavy Haulage' },
];

// Three designated EVs inside the 957 fleet (preserves exact 957 count and statuses)
const EV_OVERRIDES: Record<number, { make: string; model: string; label: string; capacityAh: number; voltage: number }> = {
  2: { make: 'BYD', model: 'Atto 3', label: 'Electric SUV', capacityAh: 150, voltage: 403 },
  8: { make: 'Tesla', model: 'Model Y', label: 'Electric Fleet', capacityAh: 217, voltage: 356 },
  14: { make: 'Ford', model: 'E-Transit', label: 'Electric Cargo Van', capacityAh: 185, voltage: 400 },
};

const DRIVER_SEEDS = [
  { name: 'Liam Henderson', email: 'liam.henderson@fleetpulse.com.au', phone: '+61 412 100 201', licenseNumber: 'NSW-HC-88101', licenseClass: 'HC', rfidId: 'RF-AU-1001', rating: 4.9, safetyScore: 96 },
  { name: 'Chloe Mitchell', email: 'chloe.mitchell@fleetpulse.com.au', phone: '+61 412 100 202', licenseNumber: 'NSW-MC-88102', licenseClass: 'MC', rfidId: 'RF-AU-1002', rating: 4.8, safetyScore: 94 },
  { name: 'Noah Patel', email: 'noah.patel@fleetpulse.com.au', phone: '+61 412 100 203', licenseNumber: 'NSW-HR-88103', licenseClass: 'HR', rfidId: 'RF-AU-1003', rating: 4.6, safetyScore: 91 },
  { name: 'Olivia Gallagher', email: 'olivia.gallagher@fleetpulse.com.au', phone: '+61 412 100 204', licenseNumber: 'NSW-MR-88104', licenseClass: 'MR', rfidId: 'RF-AU-1004', rating: 5.0, safetyScore: 98 },
  { name: 'Jack OConnor', email: 'jack.oconnor@fleetpulse.com.au', phone: '+61 412 100 205', licenseNumber: 'NSW-HC-88105', licenseClass: 'HC', rfidId: 'RF-AU-1005', rating: 4.4, safetyScore: 88 },
  { name: 'Amelia Nguyen', email: 'amelia.nguyen@fleetpulse.com.au', phone: '+61 412 100 206', licenseNumber: 'NSW-HR-88106', licenseClass: 'HR', rfidId: 'RF-AU-1006', rating: 4.8, safetyScore: 95 },
  { name: 'Ethan Kowalski', email: 'ethan.kowalski@fleetpulse.com.au', phone: '+61 412 100 207', licenseNumber: 'NSW-MC-88107', licenseClass: 'MC', rfidId: 'RF-AU-1007', rating: 4.5, safetyScore: 89 },
  { name: 'Mia Rossi', email: 'mia.rossi@fleetpulse.com.au', phone: '+61 412 100 208', licenseNumber: 'NSW-LR-88108', licenseClass: 'LR', rfidId: 'RF-AU-1008', rating: 4.7, safetyScore: 93 },
  { name: 'Lucas Campbell', email: 'lucas.campbell@fleetpulse.com.au', phone: '+61 412 100 209', licenseNumber: 'NSW-HC-88109', licenseClass: 'HC', rfidId: 'RF-AU-1009', rating: 4.2, safetyScore: 86 },
  { name: 'Harper Singh', email: 'harper.singh@fleetpulse.com.au', phone: '+61 412 100 210', licenseNumber: 'NSW-HR-88110', licenseClass: 'HR', rfidId: 'RF-AU-1010', rating: 4.9, safetyScore: 97 },
  { name: 'Cooper Wallace', email: 'cooper.wallace@fleetpulse.com.au', phone: '+61 412 100 211', licenseNumber: 'NSW-MC-88111', licenseClass: 'MC', rfidId: 'RF-AU-1011', rating: 4.5, safetyScore: 90 },
  { name: 'Isla Brennan', email: 'isla.brennan@fleetpulse.com.au', phone: '+61 412 100 212', licenseNumber: 'NSW-MR-88112', licenseClass: 'MR', rfidId: 'RF-AU-1012', rating: 4.8, safetyScore: 95 },
];

const GEOFENCE_SEEDS = [
  { name: 'Port Botany Hub', description: 'Maritime intermodal container park & customs gate', color: '#DC2626', lat: -33.9721, lon: 151.2195, delta: 0.017, address: 'Foreshore Rd, Port Botany NSW 2036', radiusM: 1800 },
  { name: 'Sydney Airport Freight Terminal', description: 'Air cargo loading & customs apron', color: '#D97706', lat: -33.9399, lon: 151.1753, delta: 0.016, address: 'Link Rd, Mascot NSW 2020', radiusM: 1600 },
  { name: 'Western Sydney Depot', description: 'Primary Western Sydney staging yard', color: '#16A34A', lat: -33.815, lon: 151.0011, delta: 0.018, address: 'Great Western Hwy, Parramatta NSW 2150', radiusM: 2000 },
  { name: 'Bankstown Distribution Hub', description: 'South-west logistics & maintenance bay', color: '#059669', lat: -33.9173, lon: 151.0352, delta: 0.016, address: 'Milperra Rd, Bankstown NSW 2200', radiusM: 1700 },
  { name: 'Blacktown Logistics Hub', description: 'M7 interchange freight distribution node', color: '#1D4ED8', lat: -33.771, lon: 150.9063, delta: 0.016, address: 'Sunnyholt Rd, Blacktown NSW 2148', radiusM: 1650 },
  { name: 'Liverpool South Depot', description: 'Hume corridor cross-dock facility', color: '#0EA5E9', lat: -33.92, lon: 150.9255, delta: 0.015, address: 'Hume Hwy, Liverpool NSW 2170', radiusM: 1500 },
  { name: 'Ryde Engineering Base', description: 'Civil fleet maintenance and dispatch base', color: '#7C3AED', lat: -33.8148, lon: 151.1017, delta: 0.015, address: 'Victoria Rd, Ryde NSW 2112', radiusM: 1450 },
  { name: 'Penrith Corridor Yard', description: 'Outer-west linehaul marshalling point', color: '#EA580C', lat: -33.7507, lon: 150.6877, delta: 0.02, address: 'Mulgoa Rd, Penrith NSW 2750', radiusM: 2200 },
];

const TECHNICIAN_SEEDS = [
  { code: 'TECH-001', name: 'Marcus Reid', email: 'marcus.reid@fleetpulse.com.au', phone: '+61 420 555 101', specialty: 'GPS_INSTALLER', skills: ['4G Tracker', 'Immobilizer', 'Dashcam'], region: 'Sydney Metro', availabilityStatus: 'AVAILABLE' },
  { code: 'TECH-002', name: 'Priya Sharma', email: 'priya.sharma@fleetpulse.com.au', phone: '+61 420 555 102', specialty: 'CANBUS_DIAGNOSTICS', skills: ['CAN-Bus', 'J1939', 'EV BMS'], region: 'Western Sydney', availabilityStatus: 'ON_TASK' },
  { code: 'TECH-003', name: 'Daniel Brooks', email: 'daniel.brooks@fleetpulse.com.au', phone: '+61 420 555 103', specialty: 'IMMOBILIZER_ELECTRICIAN', skills: ['Relay Wiring', 'Cold Chain BLE', 'RFID'], region: 'Port Botany & Airport', availabilityStatus: 'ON_LEAVE', leaveReason: 'Annual Leave' },
];

const TARIFF_PLAN_SEEDS = [
  { code: 'PLAN-STARTER', name: 'Starter', monthlyPriceAud: 49, maxVehicles: 25, features: ['Live GPS Tracking (60s)', 'Standard Activity Reports', 'Email Alerts', 'AU GST Tax Invoices'] },
  { code: 'PLAN-GROWTH', name: 'Growth', monthlyPriceAud: 149, maxVehicles: 150, features: ['Live GPS Tracking (30s)', 'Geofence & Overspeed Rules', 'Driver Behavior & E-Log', 'PDF/XLSX/CSV Exports'] },
  { code: 'PLAN-BUSINESS', name: 'Business', monthlyPriceAud: 499, maxVehicles: 500, features: ['Real-Time 10s Telemetry', 'Remote Immobilization', 'CAN-Bus, Fuel & EV BMS', 'REST API & Webhooks'] },
  { code: 'PLAN-ENTERPRISE', name: 'Enterprise', monthlyPriceAud: 1499, maxVehicles: 5000, features: ['Unlimited Multi-Branch Hierarchy', 'Sydney Data Residency SLA', 'Technician CRM & Cloud Video', 'White-Label Portal'] },
];

const EXPENSE_CATEGORY_SEEDS = [
  { code: 'EXP-FUEL', name: 'Fuel & AdBlue', description: 'Diesel, unleaded, and DEF refills' },
  { code: 'EXP-MAINT', name: 'Scheduled Maintenance', description: 'Preventive servicing and inspections' },
  { code: 'EXP-TOLLS', name: 'Motorway Tolls', description: 'M2, M4, M5, WestConnex, and Harbour Bridge tolls' },
  { code: 'EXP-TYRES', name: 'Tyres & Alignment', description: 'Tyre replacements, rotations, and wheel balancing' },
  { code: 'EXP-INSUR', name: 'Fleet Insurance', description: 'Comprehensive commercial vehicle policies' },
  { code: 'EXP-REGO', name: 'Registration & CTP', description: 'NSW heavy and light vehicle rego renewals' },
];

const ALERT_RULE_SEEDS = [
  { code: 'RULE-OVERSPEED', name: 'Highway Overspeed Limit', ruleType: 'OVERSPEED', thresholdValue: 100, thresholdUnit: 'km/h', channels: ['EMAIL', 'SMS', 'PUSH'], notifyEmail: true, notifySms: true, isEnabled: true },
  { code: 'RULE-GEO-IN', name: 'Authorized Hub Entry', ruleType: 'GEOFENCE_IN', thresholdValue: 1, thresholdUnit: 'event', channels: ['PUSH'], notifyEmail: false, notifySms: false, isEnabled: true },
  { code: 'RULE-GEO-OUT', name: 'After-Hours Geofence Exit', ruleType: 'GEOFENCE_OUT', thresholdValue: 1, thresholdUnit: 'event', channels: ['EMAIL', 'SMS', 'PUSH'], notifyEmail: true, notifySms: true, isEnabled: true },
  { code: 'RULE-IGN-ON', name: 'After-Hours Ignition ON', ruleType: 'IGNITION_ON', thresholdValue: 1, thresholdUnit: 'event', channels: ['PUSH'], notifyEmail: true, notifySms: false, isEnabled: true },
  { code: 'RULE-IGN-OFF', name: 'Shift End Ignition OFF', ruleType: 'IGNITION_OFF', thresholdValue: 1, thresholdUnit: 'event', channels: ['EMAIL'], notifyEmail: true, notifySms: false, isEnabled: false },
  { code: 'RULE-POWER-CUT', name: 'Main Power Cut / Tamper', ruleType: 'POWER_CUT', thresholdValue: 1, thresholdUnit: 'event', channels: ['EMAIL', 'SMS', 'PUSH'], notifyEmail: true, notifySms: true, isEnabled: true },
  { code: 'RULE-TOW', name: 'Unauthorised Tow Detection', ruleType: 'TOW', thresholdValue: 5, thresholdUnit: 'km/h', channels: ['EMAIL', 'SMS'], notifyEmail: true, notifySms: true, isEnabled: true },
  { code: 'RULE-IDLE', name: 'Excessive Engine Idling', ruleType: 'IDLE', thresholdValue: 15, thresholdUnit: 'minutes', channels: ['EMAIL'], notifyEmail: true, notifySms: false, isEnabled: true },
  { code: 'RULE-BATTERY', name: 'Main Battery Low Voltage', ruleType: 'BATTERY_LOW', thresholdValue: 11.8, thresholdUnit: 'V', channels: ['EMAIL', 'PUSH'], notifyEmail: true, notifySms: false, isEnabled: true },
  { code: 'RULE-DISCONN', name: 'Device Disconnected', ruleType: 'DISCONNECTED', thresholdValue: 60, thresholdUnit: 'minutes', channels: ['EMAIL'], notifyEmail: true, notifySms: false, isEnabled: true },
  { code: 'RULE-SOS', name: 'Driver SOS / Panic Button', ruleType: 'SOS', thresholdValue: 1, thresholdUnit: 'event', channels: ['EMAIL', 'SMS', 'PUSH'], notifyEmail: true, notifySms: true, isEnabled: true },
];

const PARTS_SEEDS = [
  { sku: 'FP-GPS-4G', name: 'FleetPulse 4G LTE Tracker Unit', category: 'TELEMATICS', unitPriceAud: 185, stockQuantity: 64 },
  { sku: 'FP-GPS-IP67', name: 'Rugged IP67 Asset Tracker', category: 'TELEMATICS', unitPriceAud: 229, stockQuantity: 38 },
  { sku: 'FP-OBD-PRO', name: 'CAN-Bus OBD-II Reader Harness', category: 'TELEMATICS', unitPriceAud: 79, stockQuantity: 42 },
  { sku: 'FP-CAN-J1939', name: 'Heavy Truck J1939 CAN Interface', category: 'TELEMATICS', unitPriceAud: 145, stockQuantity: 27 },
  { sku: 'FP-RLY-12V', name: '12V Starter Immobilizer Relay', category: 'SECURITY', unitPriceAud: 38, stockQuantity: 110 },
  { sku: 'FP-RLY-24V', name: '24V Heavy Immobilizer Relay', category: 'SECURITY', unitPriceAud: 49, stockQuantity: 74 },
  { sku: 'FP-TMP-BLE', name: 'Bluetooth Cold-Chain Temp Sensor', category: 'SENSORS', unitPriceAud: 95, stockQuantity: 35 },
  { sku: 'FP-TMP-WIRE', name: 'Wired Cargo Temp Probe (5m)', category: 'SENSORS', unitPriceAud: 65, stockQuantity: 52 },
  { sku: 'FP-RFID-RDR', name: '125kHz Cabin RFID Driver Reader', category: 'IDENTITY', unitPriceAud: 88, stockQuantity: 48 },
  { sku: 'FP-RFID-TAG', name: 'RFID Driver Key Fob (Pack of 10)', category: 'IDENTITY', unitPriceAud: 32, stockQuantity: 90 },
  { sku: 'FP-FUEL-ULT', name: 'Ultrasonic Tank Fuel Level Sensor', category: 'FUEL', unitPriceAud: 215, stockQuantity: 21 },
  { sku: 'FP-FUEL-CAP', name: 'Capacitive Dual-Tank Fuel Probe', category: 'FUEL', unitPriceAud: 245, stockQuantity: 18 },
  { sku: 'FP-CAM-DUAL', name: 'Dual-Channel ADAS/DMS Dashcam', category: 'VIDEO', unitPriceAud: 490, stockQuantity: 19 },
  { sku: 'FP-CAM-REAR', name: 'Waterproof Cargo Bay Camera', category: 'VIDEO', unitPriceAud: 165, stockQuantity: 33 },
  { sku: 'FP-SD-256', name: 'Industrial 256GB Endurance microSD', category: 'VIDEO', unitPriceAud: 54, stockQuantity: 85 },
  { sku: 'FP-SOS-BTN', name: 'Hardwired Driver Panic SOS Button', category: 'SAFETY', unitPriceAud: 29, stockQuantity: 95 },
  { sku: 'FP-DOOR-MAG', name: 'Magnetic Cargo Door Reed Switch', category: 'SENSORS', unitPriceAud: 34, stockQuantity: 68 },
  { sku: 'FP-ANT-GNSS', name: 'External High-Gain GNSS Antenna', category: 'ACCESSORIES', unitPriceAud: 42, stockQuantity: 77 },
  { sku: 'FP-ANT-LTE', name: 'External 4G LTE Blade Antenna', category: 'ACCESSORIES', unitPriceAud: 39, stockQuantity: 61 },
  { sku: 'FP-BATT-BK', name: 'Internal Li-Po Backup Battery 800mAh', category: 'POWER', unitPriceAud: 24, stockQuantity: 120 },
  { sku: 'FP-FUSE-TAP', name: 'Ignition Sense Fuse Tap Kit', category: 'ACCESSORIES', unitPriceAud: 16, stockQuantity: 180 },
  { sku: 'FP-SIM-M2M', name: 'Multi-Carrier AU M2M IoT eSIM', category: 'CONNECTIVITY', unitPriceAud: 12, stockQuantity: 300 },
  { sku: 'FP-BMS-CAN', name: 'EV High-Voltage BMS Tap Module', category: 'EV', unitPriceAud: 275, stockQuantity: 14 },
  { sku: 'FP-BUZ-CAB', name: 'In-Cabin Overspeed Piezo Buzzer', category: 'SAFETY', unitPriceAud: 21, stockQuantity: 105 },
];

const VENDOR_SEEDS = [
  { code: 'VND-001', name: 'Sydney Heavy Fleet Mechanics', contactName: 'Greg Lawson', email: 'service@shfm.com.au', phone: '+61 2 9800 1100', serviceType: 'MAINTENANCE' },
  { code: 'VND-002', name: 'Pacific Tyre & Alignment', contactName: 'Nadia Haddad', email: 'fleet@pacifictyres.com.au', phone: '+61 2 9800 2200', serviceType: 'TYRES' },
  { code: 'VND-003', name: 'AusLink Telemetry Hardware', contactName: 'Ben Gallagher', email: 'supply@auslink.com.au', phone: '+61 2 9800 3300', serviceType: 'HARDWARE' },
  { code: 'VND-004', name: 'Harbour Cold Refrigeration', contactName: 'Tanya Kowal', email: 'ops@harbourcold.com.au', phone: '+61 2 9800 4400', serviceType: 'REFRIGERATION' },
  { code: 'VND-005', name: 'VoltFleet EV Service Partners', contactName: 'Samir Rao', email: 'ev@voltfleet.com.au', phone: '+61 2 9800 5500', serviceType: 'EV_SERVICE' },
];

function deterministicFraction(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface GeneratedFleetRecord {
  registrationNumber: string;
  name: string;
  imei: string;
  companyName: string;
  branchName: string;
  vehicleGroup: string;
  make: string;
  model: string;
  fuelType: string;
  isEv: boolean;
  tankCapacityL: number | null;
  odometerKm: number;
  status: VehicleStatus;
  isImmobilized: boolean;
  isFaulty: boolean;
  alertsCount: number;
  speedKmh: number;
  heading: number;
  latitude: number;
  longitude: number;
  lastPositionAt: Date | null;
  batteryLevel: number;
  voltage: number;
  reportIntervalSec: number;
}

@Injectable()
export class SeedService {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly dashboardService: DashboardService,
  ) {}

  private buildFullFleetRecords(nowMs: number): GeneratedFleetRecord[] {
    const dayMs = 24 * 60 * 60 * 1000;
    const minMs = 60 * 1000;
    const records: GeneratedFleetRecord[] = [];
    const intervals = [10, 30, 60, 120, 300];

    for (let i = 0; i < 957; i++) {
      const seq = i + 1;
      const hub = SYDNEY_HUBS[i % SYDNEY_HUBS.length];
      const evOverride = EV_OVERRIDES[i];
      const spec = evOverride ?? VEHICLE_SPECS[i % VEHICLE_SPECS.length];

      const latOffset = (deterministicFraction(seq * 3 + 1) - 0.5) * 0.08;
      const lonOffset = (deterministicFraction(seq * 5 + 2) - 0.5) * 0.09;
      const latitude = Number((hub.lat + latOffset).toFixed(6));
      const longitude = Number((hub.lon + lonOffset).toFixed(6));
      const heading = Number((deterministicFraction(seq * 7 + 3) * 359).toFixed(1));

      let status: VehicleStatus;
      let speedKmh = 0;
      let isImmobilized = false;
      let isFaulty = false;
      let lastPositionAt: Date | null = null;
      let batteryLevel = Math.round(72 + deterministicFraction(seq * 19) * 28);
      let voltage = Number((12.4 + deterministicFraction(seq * 23) * 1.9).toFixed(2));
      let reportIntervalSec = intervals[i % intervals.length];

      if (i < 144) {
        status = VehicleStatus.RUNNING;
        speedKmh = Math.round(28 + deterministicFraction(seq * 11) * 78);
        lastPositionAt = new Date(
          nowMs - Math.floor(deterministicFraction(seq * 13) * 4) * minMs,
        );
        voltage = Number((13.6 + deterministicFraction(seq * 23) * 0.8).toFixed(2));
        reportIntervalSec = i % 2 === 0 ? 10 : 30;
      } else if (i < 166) {
        status = VehicleStatus.IDLE;
        lastPositionAt = new Date(
          nowMs - Math.floor(deterministicFraction(seq * 13) * 8) * minMs,
        );
        voltage = Number((13.1 + deterministicFraction(seq * 23) * 0.6).toFixed(2));
        reportIntervalSec = 30;
      } else if (i < 777) {
        status = VehicleStatus.STOPPED;
        isImmobilized = i < 188; // Exactly 22 Immobilized ON
        lastPositionAt = new Date(
          nowMs -
            (15 + Math.floor(deterministicFraction(seq * 17) * 300)) * minMs,
        );
        voltage = Number((12.1 + deterministicFraction(seq * 23) * 0.7).toFixed(2));
        reportIntervalSec = i % 3 === 0 ? 60 : i % 3 === 1 ? 120 : 300;
      } else if (i < 950) {
        status = VehicleStatus.INACTIVE;
        const inactiveIdx = i - 777;
        batteryLevel = Math.round(25 + deterministicFraction(seq * 19) * 50);
        voltage = Number((11.4 + deterministicFraction(seq * 23) * 1.1).toFixed(2));
        reportIntervalSec = 300;
        if (inactiveIdx < 9) {
          lastPositionAt = new Date(nowMs - (12 + inactiveIdx) * dayMs); // 9 (>7d)
        } else if (inactiveIdx < 18) {
          lastPositionAt = new Date(nowMs - (40 + (inactiveIdx - 9) * 3) * dayMs); // 9 (>30d)
        } else if (inactiveIdx < 27) {
          lastPositionAt = new Date(nowMs - (95 + (inactiveIdx - 18) * 5) * dayMs); // 9 (>90d)
          isFaulty = inactiveIdx - 18 < 4; // Exactly 4 Faulty Devices
          if (isFaulty) {
            batteryLevel = 11;
            voltage = 10.6;
          }
        } else {
          const daysAgo = 2 + (inactiveIdx % 4);
          lastPositionAt = new Date(nowMs - daysAgo * dayMs);
        }
      } else {
        status = VehicleStatus.NO_DATA;
        lastPositionAt = null;
        batteryLevel = 0;
        voltage = 0;
      }

      // Alerts sum = 36 * 2 + 104 * 1 = 176
      let alertsCount = 0;
      if (i < 36) alertsCount = 2;
      else if (i < 140) alertsCount = 1;

      records.push({
        registrationNumber: `NSW-${String(seq).padStart(3, '0')}`,
        name: `${spec.make} ${spec.label} #${String(seq).padStart(3, '0')}`,
        imei: `86421006${String(seq).padStart(7, '0')}`,
        companyName: hub.companyName,
        branchName: hub.branchName,
        vehicleGroup: evOverride ? 'Electric Fleet' : hub.group,
        make: spec.make,
        model: spec.model,
        fuelType: evOverride ? 'EV' : i % 7 === 0 ? 'PETROL' : 'DIESEL',
        isEv: Boolean(evOverride),
        tankCapacityL: evOverride ? null : i % 3 === 0 ? 180 : 90,
        odometerKm: Math.round(18000 + deterministicFraction(seq * 29) * 185000),
        status,
        isImmobilized,
        isFaulty,
        alertsCount,
        speedKmh,
        heading,
        latitude,
        longitude,
        lastPositionAt,
        batteryLevel,
        voltage,
        reportIntervalSec,
      });
    }

    return records;
  }

  async seedFullFleet(tenantId: string = FULL_FLEET_TENANT_ID) {
    const startedAt = Date.now();
    const nowMs = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const hourMs = 60 * 60 * 1000;

    await this.prisma.tenant.upsert({
      where: { id: tenantId },
      update: {
        isActive: true,
        abn: '51 824 753 556',
        region: 'ap-southeast-2',
        gstRate: 0.1,
      },
      create: {
        id: tenantId,
        name: 'FleetPulse Sydney Operations',
        slug: tenantId.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        abn: '51 824 753 556',
        region: 'ap-southeast-2',
        gstRate: 0.1,
      },
    });

    // Seed baseline operator users with bcrypt hashes (never overwrite real changed bcrypt passwords)
    const defaultPasswordHash = await bcrypt.hash(
      process.env.SEED_ADMIN_PASSWORD ?? 'FleetPulse!2026',
      10,
    );
    const superAdminPasswordHash = await bcrypt.hash(
      process.env.SEED_SUPER_ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD ?? 'FleetPulse!2026',
      10,
    );
    const forceRotateOnCreate =
      process.env.NODE_ENV === 'production' || process.env.SEED_FORCE_PASSWORD_CHANGE === 'true';

    const ensureSeedUser = async (
      email: string,
      name: string,
      role: string,
      hashToUse = defaultPasswordHash,
      mustChangeOnCreate = false,
    ) => {
      const existing = await this.prisma.user.findUnique({
        where: { tenantId_email: { tenantId, email } },
      });
      if (!existing) {
        return this.prisma.user.create({
          data: {
            tenantId,
            email,
            name,
            role,
            passwordHash: hashToUse,
            mustChangePassword: mustChangeOnCreate,
          },
        });
      }
      const needsHashUpgrade = !existing.passwordHash.startsWith('$2');
      return this.prisma.user.update({
        where: { id: existing.id },
        data: {
          name,
          role,
          deletedAt: null,
          ...(needsHashUpgrade ? { passwordHash: hashToUse } : {}),
        },
      });
    };

    const [, adminUser, dispatchUser] = await Promise.all([
      ensureSeedUser(
        'super@fleetpulse.com.au',
        'Platform Owner',
        'SUPER_ADMIN',
        superAdminPasswordHash,
        forceRotateOnCreate,
      ),
      ensureSeedUser('admin@fleetpulse.com.au', 'Sarah Jenkins', 'ADMIN'),
      ensureSeedUser('dispatch@fleetpulse.com.au', 'David Chen', 'DISPATCHER'),
    ]);

    const records = this.buildFullFleetRecords(nowMs);
    const batchSize = 50;
    const vehicleIdsByIndex: string[] = Array.from({ length: records.length }, () => '');
    const deviceIdsByIndex: string[] = Array.from({ length: records.length }, () => '');

    const existingPositions = await this.prisma.position.findMany({
      where: { tenantId },
      select: { vehicleId: true },
      distinct: ['vehicleId'],
    });
    const vehiclesWithPosition = new Set(existingPositions.map((p) => p.vehicleId));

    const positionSeeds: Array<{
      tenantId: string;
      gpsDeviceId: string;
      vehicleId: string;
      latitude: number;
      longitude: number;
      altitude: number;
      speedKmh: number;
      course: number;
      ignition: boolean;
      valid: boolean;
      attributes: {
        batteryLevel: number;
        voltage: number;
        reportIntervalSec: number;
      };
      fixTime: Date;
    }> = [];

    for (let offset = 0; offset < records.length; offset += batchSize) {
      const batch = records.slice(offset, offset + batchSize);

      await Promise.all(
        batch.map(async (item, localIdx) => {
          const globalIdx = offset + localIdx;

          const vehicle = await this.prisma.vehicle.upsert({
            where: {
              tenantId_registrationNumber: {
                tenantId,
                registrationNumber: item.registrationNumber,
              },
            },
            update: {
              name: item.name,
              companyName: item.companyName,
              branchName: item.branchName,
              vehicleGroup: item.vehicleGroup,
              make: item.make,
              model: item.model,
              fuelType: item.fuelType,
              isEv: item.isEv,
              tankCapacityL: item.tankCapacityL,
              odometerKm: item.odometerKm,
              status: item.status,
              isImmobilized: item.isImmobilized,
              isFaulty: item.isFaulty,
              alertsCount: item.alertsCount,
              lastSpeedKmh: item.speedKmh,
              lastHeading: item.heading,
              lastLatitude: item.latitude,
              lastLongitude: item.longitude,
              lastPositionAt: item.lastPositionAt,
              deletedAt: null,
            },
            create: {
              tenantId,
              registrationNumber: item.registrationNumber,
              name: item.name,
              companyName: item.companyName,
              branchName: item.branchName,
              vehicleGroup: item.vehicleGroup,
              make: item.make,
              model: item.model,
              fuelType: item.fuelType,
              isEv: item.isEv,
              tankCapacityL: item.tankCapacityL,
              odometerKm: item.odometerKm,
              status: item.status,
              isImmobilized: item.isImmobilized,
              isFaulty: item.isFaulty,
              alertsCount: item.alertsCount,
              lastSpeedKmh: item.speedKmh,
              lastHeading: item.heading,
              lastLatitude: item.latitude,
              lastLongitude: item.longitude,
              lastPositionAt: item.lastPositionAt,
            },
          });

          const gpsDevice = await this.prisma.gpsDevice.upsert({
            where: {
              tenantId_imei: { tenantId, imei: item.imei },
            },
            update: {
              vehicleId: vehicle.id,
              model: item.isEv ? 'FP-EV-CAN-4G' : 'FP-PRO-4G',
              isOnline:
                item.status === VehicleStatus.RUNNING ||
                item.status === VehicleStatus.IDLE ||
                item.status === VehicleStatus.STOPPED,
              isFaulty: item.isFaulty,
              lastCommunicationAt: item.lastPositionAt,
            },
            create: {
              tenantId,
              vehicleId: vehicle.id,
              imei: item.imei,
              protocol: 'fp-http',
              model: item.isEv ? 'FP-EV-CAN-4G' : 'FP-PRO-4G',
              isOnline:
                item.status === VehicleStatus.RUNNING ||
                item.status === VehicleStatus.IDLE ||
                item.status === VehicleStatus.STOPPED,
              isFaulty: item.isFaulty,
              lastCommunicationAt: item.lastPositionAt,
            },
          });

          vehicleIdsByIndex[globalIdx] = vehicle.id;
          deviceIdsByIndex[globalIdx] = gpsDevice.id;

          if (item.lastPositionAt && !vehiclesWithPosition.has(vehicle.id)) {
            if (globalIdx < 10) {
              const headingRad = (item.heading * Math.PI) / 180;
              for (let step = 11; step >= 0; step--) {
                const stepSpeed = Math.max(
                  0,
                  Math.round(
                    item.speedKmh +
                      Math.sin(step * 0.7 + globalIdx) * 18 -
                      (step === 6 ? 25 : 0),
                  ),
                );
                positionSeeds.push({
                  tenantId,
                  gpsDeviceId: gpsDevice.id,
                  vehicleId: vehicle.id,
                  latitude: Number((item.latitude - Math.cos(headingRad) * step * 0.0018).toFixed(6)),
                  longitude: Number((item.longitude - Math.sin(headingRad) * step * 0.0018).toFixed(6)),
                  altitude: 25,
                  speedKmh: stepSpeed,
                  course: item.heading,
                  ignition: true,
                  valid: true,
                  attributes: {
                    batteryLevel: item.batteryLevel,
                    voltage: item.voltage,
                    reportIntervalSec: item.reportIntervalSec,
                  },
                  fixTime: new Date(item.lastPositionAt.getTime() - step * 10 * 60 * 1000),
                });
              }
            } else {
              positionSeeds.push({
                tenantId,
                gpsDeviceId: gpsDevice.id,
                vehicleId: vehicle.id,
                latitude: item.latitude,
                longitude: item.longitude,
                altitude: 25,
                speedKmh: item.speedKmh,
                course: item.heading,
                ignition:
                  item.status === VehicleStatus.RUNNING ||
                  item.status === VehicleStatus.IDLE,
                valid: true,
                attributes: {
                  batteryLevel: item.batteryLevel,
                  voltage: item.voltage,
                  reportIntervalSec: item.reportIntervalSec,
                },
                fixTime: item.lastPositionAt,
              });
            }
          }
        }),
      );
    }

    if (positionSeeds.length > 0) {
      await this.prisma.position.createMany({ data: positionSeeds });
    }

    // ─── BUSINESS LAYER SEEDING (100% IDEMPOTENT) ────────────────────────────

    // 1. 12 Drivers + DriverAssignments
    const seededDrivers = await Promise.all(
      DRIVER_SEEDS.map((d, idx) =>
        this.prisma.driver.upsert({
          where: { tenantId_licenseNumber: { tenantId, licenseNumber: d.licenseNumber } },
          update: {
            name: d.name,
            email: d.email,
            phone: d.phone,
            licenseClass: d.licenseClass,
            rfidId: d.rfidId,
            rating: d.rating,
            safetyScore: d.safetyScore,
            assignedVehicleId: vehicleIdsByIndex[idx] ?? null,
            consentCapturedAt: new Date(nowMs - (30 + idx) * dayMs),
            consentNote: 'Australian Privacy Act 1988 telematics monitoring consent captured.',
            deletedAt: null,
          },
          create: {
            tenantId,
            name: d.name,
            email: d.email,
            phone: d.phone,
            licenseNumber: d.licenseNumber,
            licenseClass: d.licenseClass,
            licenseExpiry: new Date(nowMs + (180 + idx * 30) * dayMs),
            rfidId: d.rfidId,
            rating: d.rating,
            status: 'ACTIVE',
            safetyScore: d.safetyScore,
            assignedVehicleId: vehicleIdsByIndex[idx] ?? null,
            consentCapturedAt: new Date(nowMs - (30 + idx) * dayMs),
            consentNote: 'Australian Privacy Act 1988 telematics monitoring consent captured.',
          },
        }),
      ),
    );

    const existingAssignmentsCount = await this.prisma.driverAssignment.count({
      where: { tenantId },
    });
    if (existingAssignmentsCount === 0) {
      await this.prisma.driverAssignment.createMany({
        data: seededDrivers.map((drv, idx) => ({
          tenantId,
          driverId: drv.id,
          vehicleId: vehicleIdsByIndex[idx],
          assignedAt: new Date(nowMs - (45 - idx * 2) * dayMs),
          consentAccepted: true,
          consentNote: 'Driver acknowledged GPS & fatigue tracking policy (APPs).',
        })),
      });
    }

    // 2. 8 Sydney Hub Geofences + 24 GeofenceEvents
    const seededGeofences = await Promise.all(
      GEOFENCE_SEEDS.map((g) => {
        const polygon = [
          [g.lon - g.delta, g.lat - g.delta],
          [g.lon + g.delta, g.lat - g.delta],
          [g.lon + g.delta, g.lat + g.delta],
          [g.lon - g.delta, g.lat + g.delta],
          [g.lon - g.delta, g.lat - g.delta],
        ];
        return this.prisma.geofence.upsert({
          where: { tenantId_name: { tenantId, name: g.name } },
          update: {
            description: g.description,
            color: g.color,
            coordinates: polygon,
            pointsJson: polygon,
            centerLat: g.lat,
            centerLon: g.lon,
            radiusM: g.radiusM,
            address: g.address,
            isActive: true,
            deletedAt: null,
          },
          create: {
            tenantId,
            name: g.name,
            description: g.description,
            type: 'POLYGON',
            color: g.color,
            coordinates: polygon,
            pointsJson: polygon,
            centerLat: g.lat,
            centerLon: g.lon,
            radiusM: g.radiusM,
            address: g.address,
            isActive: true,
          },
        });
      }),
    );

    const existingGeoEvents = await this.prisma.geofenceEvent.count({ where: { tenantId } });
    if (existingGeoEvents === 0) {
      await this.prisma.geofenceEvent.createMany({
        data: Array.from({ length: 24 }, (_, idx) => {
          const gf = seededGeofences[idx % seededGeofences.length];
          return {
            tenantId,
            geofenceId: gf.id,
            vehicleId: vehicleIdsByIndex[idx % 40],
            eventType: idx % 2 === 0 ? 'ENTER' : 'EXIT',
            occurredAt: new Date(nowMs - (idx + 1) * 90 * 60 * 1000),
            latitude: gf.centerLat ?? -33.8688,
            longitude: gf.centerLon ?? 151.2093,
          };
        }),
      });
    }

    // 3. 240 Trips across 7 days
    await this.prisma.trip.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 240 }, (_, idx) => {
        const vIdx = idx % 80;
        const startHub = SYDNEY_HUBS[idx % SYDNEY_HUBS.length];
        const endHub = SYDNEY_HUBS[(idx + 3) % SYDNEY_HUBS.length];
        const dayOffset = idx % 7;
        const durationMin = 22 + Math.round(deterministicFraction(idx * 7 + 5) * 95);
        const startAt = new Date(nowMs - dayOffset * dayMs - (idx % 12) * hourMs - durationMin * 60 * 1000);
        const endAt = new Date(startAt.getTime() + durationMin * 60 * 1000);
        const avgSpeed = Number((38 + deterministicFraction(idx * 11) * 44).toFixed(1));
        const maxSpeed = Number((avgSpeed + 18 + deterministicFraction(idx * 13) * 20).toFixed(1));
        const distanceKm = Number(((avgSpeed * durationMin) / 60).toFixed(2));
        return {
          tenantId,
          code: `TRIP-${String(idx + 1).padStart(4, '0')}`,
          vehicleId: vehicleIdsByIndex[vIdx],
          driverId: seededDrivers[idx % seededDrivers.length].id,
          startAt,
          endAt,
          startLat: startHub.lat,
          startLon: startHub.lon,
          endLat: endHub.lat,
          endLon: endHub.lon,
          startAddress: startHub.branchName,
          endAddress: endHub.branchName,
          distanceKm,
          maxSpeed,
          avgSpeed,
          idleMin: Number((deterministicFraction(idx * 17) * 14).toFixed(1)),
          classification: idx % 5 === 0 ? 'PRIVATE' : 'BUSINESS',
        };
      }),
    });

    // 4. 11 AlertRules + 176 Alerts + AlertDeliveries
    const seededRules = await Promise.all(
      ALERT_RULE_SEEDS.map((r) =>
        this.prisma.alertRule.upsert({
          where: { tenantId_code: { tenantId, code: r.code } },
          update: { ...r, deletedAt: null },
          create: { tenantId, ...r },
        }),
      ),
    );

    const alertTemplates = [
      { type: 'OVERSPEED', severity: 'CRITICAL', priority: 'HIGH', msg: 'Exceeded 100 km/h corridor speed threshold' },
      { type: 'GEOFENCE_IN', severity: 'INFO', priority: 'LOW', msg: 'Entered authorized Sydney depot perimeter' },
      { type: 'GEOFENCE_OUT', severity: 'WARNING', priority: 'MEDIUM', msg: 'Exited authorized Sydney depot zone after hours' },
      { type: 'IGNITION_ON', severity: 'INFO', priority: 'LOW', msg: 'Ignition switched ON outside scheduled shift' },
      { type: 'IGNITION_OFF', severity: 'INFO', priority: 'LOW', msg: 'Ignition switched OFF at depot bay' },
      { type: 'POWER_CUT', severity: 'CRITICAL', priority: 'HIGH', msg: 'External vehicle power disconnected / tamper suspected' },
      { type: 'TOW', severity: 'CRITICAL', priority: 'HIGH', msg: 'Movement detected while ignition OFF (possible tow)' },
      { type: 'IDLE', severity: 'WARNING', priority: 'MEDIUM', msg: 'Engine idled longer than 15 consecutive minutes' },
      { type: 'BATTERY_LOW', severity: 'WARNING', priority: 'MEDIUM', msg: 'Main battery voltage dropped below 11.8V' },
      { type: 'DISCONNECTED', severity: 'WARNING', priority: 'MEDIUM', msg: 'No telemetry heartbeat received for 60+ minutes' },
      { type: 'SOS', severity: 'CRITICAL', priority: 'HIGH', msg: 'Emergency driver SOS panic button pressed' },
    ];

    await this.prisma.alert.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 176 }, (_, idx) => {
        const tpl = alertTemplates[idx % alertTemplates.length];
        const rule = seededRules[idx % seededRules.length];
        const isAck = idx % 3 === 0;
        const occurredAt = new Date(nowMs - (idx + 1) * 7 * 60 * 1000);
        return {
          tenantId,
          code: `ALT-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[idx % 140] ?? null,
          ruleId: rule.id,
          type: tpl.type,
          severity: tpl.severity,
          priority: tpl.priority,
          message: tpl.msg,
          isAcknowledged: isAck,
          ackAt: isAck ? new Date(occurredAt.getTime() + 180000) : null,
          ackBy: isAck ? 'admin@fleetpulse.com.au' : null,
          occurredAt,
        };
      }),
    });

    const existingDeliveries = await this.prisma.alertDelivery.count({ where: { tenantId } });
    if (existingDeliveries === 0) {
      const sampleAlerts = await this.prisma.alert.findMany({
        where: { tenantId },
        take: 60,
        orderBy: { code: 'asc' },
      });
      const channels = ['EMAIL', 'SMS', 'PUSH'];
      await this.prisma.alertDelivery.createMany({
        data: sampleAlerts.map((al, idx) => ({
          tenantId,
          alertId: al.id,
          channel: channels[idx % 3],
          status: idx % 11 === 0 ? 'FAILED' : 'SENT',
          recipient: idx % 3 === 1 ? '+61 412 000 999' : 'dispatch@fleetpulse.com.au',
          errorMessage: idx % 11 === 0 ? 'Carrier gateway timeout (sandbox)' : null,
          at: al.occurredAt,
        })),
      });
    }

    // 5. 94 Tickets (0 OPEN / 94 CLOSED)
    const ticketCategories = ['HARDWARE', 'INSTALLATION', 'SIM_CONNECTIVITY', 'CALIBRATION', 'BILLING'];
    const ticketSources = ['WEB', 'EMAIL', 'MOBILE'];
    await this.prisma.ticket.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 94 }, (_, idx) => {
        const category = ticketCategories[idx % ticketCategories.length];
        const source = ticketSources[idx % ticketSources.length];
        const resolvedAt = new Date(nowMs - (idx + 1) * 8 * hourMs);
        return {
          tenantId,
          code: `TKT-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[idx % 200] ?? null,
          subject: `${category.replace('_', ' ')} service check — NSW-${String((idx % 200) + 1).padStart(3, '0')}`,
          description: `Scheduled diagnostic & resolution workflow logged via ${source} channel for unit NSW-${String((idx % 200) + 1).padStart(3, '0')}.`,
          category,
          source,
          priority: idx % 5 === 0 ? 'HIGH' : idx % 3 === 0 ? 'LOW' : 'MEDIUM',
          status: 'CLOSED',
          assignee: TECHNICIAN_SEEDS[idx % TECHNICIAN_SEEDS.length].name,
          resolvedAt,
          closedAt: resolvedAt,
        };
      }),
    });

    // 6. 3 Technicians + 9 TechnicianTasks + 2 TechnicianLeaves
    const seededTechs = await Promise.all(
      TECHNICIAN_SEEDS.map((t) =>
        this.prisma.technician.upsert({
          where: { tenantId_code: { tenantId, code: t.code } },
          update: {
            name: t.name,
            email: t.email,
            phone: t.phone,
            specialty: t.specialty,
            skills: t.skills,
            region: t.region,
            availabilityStatus: t.availabilityStatus,
            leaveFrom: t.leaveReason ? new Date(nowMs + 2 * dayMs) : null,
            leaveTo: t.leaveReason ? new Date(nowMs + 9 * dayMs) : null,
            leaveReason: t.leaveReason ?? null,
            deletedAt: null,
          },
          create: {
            tenantId,
            code: t.code,
            name: t.name,
            email: t.email,
            phone: t.phone,
            specialty: t.specialty,
            skills: t.skills,
            region: t.region,
            availabilityStatus: t.availabilityStatus,
            leaveFrom: t.leaveReason ? new Date(nowMs + 2 * dayMs) : null,
            leaveTo: t.leaveReason ? new Date(nowMs + 9 * dayMs) : null,
            leaveReason: t.leaveReason ?? null,
          },
        }),
      ),
    );

    const taskSpecs = [
      { code: 'TASK-001', techIdx: 0, vIdx: 795, title: 'Replace GPS harness on NSW-796', taskType: 'REPAIR', status: 'SCHEDULED', costAud: 240 },
      { code: 'TASK-002', techIdx: 1, vIdx: 796, title: 'CAN-Bus telemetry diagnostics on NSW-797', taskType: 'DIAGNOSTICS', status: 'IN_PROGRESS', costAud: 185 },
      { code: 'TASK-003', techIdx: 0, vIdx: 797, title: 'Backup battery swap on NSW-798', taskType: 'MAINTENANCE', status: 'SCHEDULED', costAud: 120 },
      { code: 'TASK-004', techIdx: 2, vIdx: 166, title: 'Immobilizer calibration on NSW-167', taskType: 'CALIBRATION', status: 'COMPLETED', costAud: 165 },
      { code: 'TASK-005', techIdx: 1, vIdx: 2, title: 'BYD Atto 3 BMS tap verification', taskType: 'EV_INSPECTION', status: 'COMPLETED', costAud: 290 },
      { code: 'TASK-006', techIdx: 1, vIdx: 8, title: 'Tesla Model Y OBD/BMS firmware check', taskType: 'EV_INSPECTION', status: 'SCHEDULED', costAud: 210 },
      { code: 'TASK-007', techIdx: 0, vIdx: 798, title: 'Antenna replacement on faulty unit NSW-799', taskType: 'REPAIR', status: 'IN_PROGRESS', costAud: 155 },
      { code: 'TASK-008', techIdx: 2, vIdx: 11, title: 'Cold-chain BLE probe calibration', taskType: 'CALIBRATION', status: 'COMPLETED', costAud: 140 },
      { code: 'TASK-009', techIdx: 0, vIdx: 14, title: 'Ford E-Transit dashcam alignment', taskType: 'INSTALLATION', status: 'SCHEDULED', costAud: 320 },
    ];
    await Promise.all(
      taskSpecs.map((ts, idx) =>
        this.prisma.technicianTask.upsert({
          where: { tenantId_code: { tenantId, code: ts.code } },
          update: {
            title: ts.title,
            status: ts.status,
            costAud: ts.costAud,
            dueDate: new Date(nowMs + (idx + 1) * dayMs),
            technicianId: seededTechs[ts.techIdx].id,
            vehicleId: vehicleIdsByIndex[ts.vIdx] ?? null,
            deletedAt: null,
          },
          create: {
            tenantId,
            code: ts.code,
            technicianId: seededTechs[ts.techIdx].id,
            vehicleId: vehicleIdsByIndex[ts.vIdx] ?? null,
            title: ts.title,
            taskType: ts.taskType,
            status: ts.status,
            costAud: ts.costAud,
            scheduledFor: new Date(nowMs + (idx + 1) * dayMs),
            dueDate: new Date(nowMs + (idx + 1) * dayMs),
            completedAt: ts.status === 'COMPLETED' ? new Date(nowMs - dayMs) : null,
          },
        }),
      ),
    );

    await Promise.all([
      this.prisma.technicianLeave.upsert({
        where: { tenantId_code: { tenantId, code: 'LV-001' } },
        update: { status: 'APPROVED', deletedAt: null },
        create: {
          tenantId,
          code: 'LV-001',
          technicianId: seededTechs[2].id,
          startDate: new Date(nowMs + 2 * dayMs),
          endDate: new Date(nowMs + 9 * dayMs),
          reason: 'Annual Leave',
          status: 'APPROVED',
        },
      }),
      this.prisma.technicianLeave.upsert({
        where: { tenantId_code: { tenantId, code: 'LV-002' } },
        update: { status: 'PENDING', deletedAt: null },
        create: {
          tenantId,
          code: 'LV-002',
          technicianId: seededTechs[0].id,
          startDate: new Date(nowMs + 18 * dayMs),
          endDate: new Date(nowMs + 20 * dayMs),
          reason: 'Training — HV EV Safety Cert',
          status: 'PENDING',
        },
      }),
    ]);

    // 7. 4 Tariff Plans, 24 Parts, 5 Vendors, 6 ExpenseCategories, 60 Expenses
    await Promise.all(
      TARIFF_PLAN_SEEDS.map((p) =>
        this.prisma.tariffPlan.upsert({
          where: { tenantId_code: { tenantId, code: p.code } },
          update: { ...p, deletedAt: null },
          create: { tenantId, ...p },
        }),
      ),
    );

    await Promise.all(
      PARTS_SEEDS.map((part) =>
        this.prisma.part.upsert({
          where: { tenantId_sku: { tenantId, sku: part.sku } },
          update: { ...part, deletedAt: null },
          create: { tenantId, ...part },
        }),
      ),
    );

    await Promise.all(
      VENDOR_SEEDS.map((v) =>
        this.prisma.vendor.upsert({
          where: { tenantId_code: { tenantId, code: v.code } },
          update: { ...v, deletedAt: null },
          create: { tenantId, ...v },
        }),
      ),
    );

    const seededExpenseCats = await Promise.all(
      EXPENSE_CATEGORY_SEEDS.map((cat) =>
        this.prisma.expenseCategory.upsert({
          where: { tenantId_code: { tenantId, code: cat.code } },
          update: { ...cat, deletedAt: null },
          create: { tenantId, ...cat },
        }),
      ),
    );

    await this.prisma.expense.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 60 }, (_, idx) => {
        const cat = seededExpenseCats[idx % seededExpenseCats.length];
        const actual = Number((85 + deterministicFraction(idx * 19 + 3) * 640).toFixed(2));
        return {
          tenantId,
          code: `EXR-${String(idx + 1).padStart(3, '0')}`,
          categoryId: cat.id,
          vehicleId: vehicleIdsByIndex[idx % 60],
          amountAud: actual,
          budgetAud: Number((actual * (0.9 + deterministicFraction(idx * 5) * 0.25)).toFixed(2)),
          approved: idx % 7 !== 0,
          isActual: true,
          description: `${cat.name} invoice for NSW-${String((idx % 60) + 1).padStart(3, '0')}`,
          incurredAt: new Date(nowMs - (idx % 28) * dayMs),
        };
      }),
    });

    // 8. 120 FuelRecords (EXCLUDING the 3 EV vehicles at indices 2, 8, 14!)
    const nonEvIndices: number[] = [];
    for (let i = 0; i < 160; i++) {
      if (!EV_OVERRIDES[i]) nonEvIndices.push(i);
    }
    const fuelSources = ['CAN', 'ANALOG', 'MANUAL'];
    const stations = ['BP Port Botany', 'Shell Mascot', 'Ampol Parramatta', '7-Eleven Bankstown', 'Caltex Blacktown'];
    await this.prisma.fuelRecord.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 120 }, (_, idx) => {
        const vIdx = nonEvIndices[idx % nonEvIndices.length];
        const isRefill = idx % 2 === 0;
        const liters = Number((isRefill ? 42 + deterministicFraction(idx * 13) * 95 : 18 + deterministicFraction(idx * 17) * 40).toFixed(1));
        const unitPrice = 1.88 + deterministicFraction(idx * 3) * 0.22;
        return {
          tenantId,
          code: `FUEL-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[vIdx],
          liters,
          costAud: Number((liters * unitPrice).toFixed(2)),
          type: isRefill ? 'REFILL' : 'CONSUMPTION',
          source: fuelSources[idx % 3],
          odometerKm: records[vIdx].odometerKm - (idx % 10) * 140,
          stationName: isRefill ? stations[idx % stations.length] : null,
          at: new Date(nowMs - (idx % 21) * dayMs - (idx % 8) * hourMs),
        };
      }),
    });

    // 9. 3 EV vehicles × 30 BmsReadings each = 90 rows
    const evIndices = Object.keys(EV_OVERRIDES).map(Number);
    const bmsRows: Array<{
      tenantId: string;
      code: string;
      vehicleId: string;
      voltage: number;
      currentA: number;
      socPct: number;
      sohPct: number;
      capacityAh: number;
      cellVoltDiffMv: number;
      maxTempC: number;
      minTempC: number;
      cellCount: number;
      tempSensorCount: number;
      cellTempsJson: number[];
      chargerStatus: string;
      at: Date;
    }> = [];
    for (const evIdx of evIndices) {
      const spec = EV_OVERRIDES[evIdx];
      for (let step = 0; step < 30; step++) {
        const frac = deterministicFraction(evIdx * 100 + step * 7);
        const socPct = Number((60 + frac * 35).toFixed(1)); // 60–95%
        const sohPct = Number((92 + deterministicFraction(evIdx * 31 + step) * 7).toFixed(1)); // 92–99%
        const baseTemp = 22 + deterministicFraction(evIdx * 43 + step * 3) * 14; // 22–36°C
        const cellTemps = Array.from({ length: 16 }, (_, sIdx) =>
          Number(Math.min(38, Math.max(22, baseTemp + Math.sin(sIdx * 0.9 + step) * 2.1)).toFixed(1)),
        );
        const maxTempC = Math.max(...cellTemps);
        const minTempC = Math.min(...cellTemps);
        const chargerStatus = step % 5 === 0 ? 'CHARGING' : step % 7 === 0 ? 'IDLE' : 'DISCHARGING';
        bmsRows.push({
          tenantId,
          code: `BMS-${evIdx + 1}-${String(step + 1).padStart(2, '0')}`,
          vehicleId: vehicleIdsByIndex[evIdx],
          voltage: Number((spec.voltage - 6 + frac * 14).toFixed(1)),
          currentA: Number((chargerStatus === 'CHARGING' ? 42 + frac * 28 : chargerStatus === 'IDLE' ? 0.5 : -(35 + frac * 65)).toFixed(1)),
          socPct,
          sohPct,
          capacityAh: Number(((spec.capacityAh * socPct) / 100).toFixed(1)),
          cellVoltDiffMv: Number((12 + deterministicFraction(evIdx * 19 + step) * 34).toFixed(0)),
          maxTempC,
          minTempC,
          cellCount: evIdx === 8 ? 108 : 96,
          tempSensorCount: 16,
          cellTempsJson: cellTemps,
          chargerStatus,
          at: new Date(nowMs - (29 - step) * 2 * hourMs),
        });
      }
    }
    await this.prisma.bmsReading.createMany({ skipDuplicates: true, data: bmsRows });

    // 10. 80 ObdReadings
    const dtcPool = [[], [], [], ['P0300'], ['P0420'], ['P0171', 'P0174'], ['P0562'], ['U0100']];
    await this.prisma.obdReading.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 80 }, (_, idx) => {
        const vIdx = nonEvIndices[idx % 40];
        const dtc = dtcPool[idx % dtcPool.length];
        return {
          tenantId,
          code: `OBD-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[vIdx],
          engineTempC: Number((84 + deterministicFraction(idx * 11) * 18).toFixed(1)),
          rpm: Math.round(780 + deterministicFraction(idx * 13) * 2450),
          batteryVoltage: Number((12.1 + deterministicFraction(idx * 17) * 2.2).toFixed(2)),
          throttlePct: Number((12 + deterministicFraction(idx * 19) * 58).toFixed(1)),
          fuelLevelPct: Number((22 + deterministicFraction(idx * 23) * 74).toFixed(1)),
          odometerKm: records[vIdx].odometerKm,
          dtcCodes: dtc,
          rawParams: { coolantPid: '05', rpmPid: '0C', mafGps: Number((14 + idx % 18).toFixed(1)) },
          at: new Date(nowMs - idx * 45 * 60 * 1000),
        };
      }),
    });

    // 11. 40 TemperatureReadings (Cold chain hubs)
    await this.prisma.temperatureReading.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 40 }, (_, idx) => {
        const coldChainIdx = 3 + (idx % 10) * 12; // Harbour City Cold Chain vehicles
        const tempC = idx % 8 === 0
          ? Number((6.4 + deterministicFraction(idx * 7) * 3.1).toFixed(1)) // excursion > 5°C
          : Number((1.2 + deterministicFraction(idx * 13) * 3.2).toFixed(1));
        return {
          tenantId,
          code: `TEMP-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[coldChainIdx],
          probeId: idx % 2 === 0 ? 'PROBE-FRONT-A' : 'PROBE-REAR-B',
          tempC,
          humidityPct: Number((45 + deterministicFraction(idx * 5) * 22).toFixed(1)),
          thresholdMinC: 0,
          thresholdMaxC: 5,
          isExcursion: tempC > 5 || tempC < 0,
          at: new Date(nowMs - idx * 60 * 60 * 1000),
        };
      }),
    });

    // 12. 50 RfidScans
    await this.prisma.rfidScan.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 50 }, (_, idx) => {
        const drv = seededDrivers[idx % seededDrivers.length];
        return {
          tenantId,
          code: `RFID-${String(idx + 1).padStart(3, '0')}`,
          vehicleId: vehicleIdsByIndex[idx % 24],
          driverId: drv.id,
          tagId: drv.rfidId ?? `RF-AU-${1001 + (idx % 12)}`,
          eventType: idx % 2 === 0 ? 'CHECK_IN' : 'CHECK_OUT',
          at: new Date(nowMs - idx * 3 * hourMs),
        };
      }),
    });

    // 13. 60 Documents (12 expiring within 30 days)
    const docTypes = ['REGISTRATION', 'INSURANCE', 'ROADWORTHY', 'HV_LICENSE', 'MEDICAL_CERT'];
    await this.prisma.document.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 60 }, (_, idx) => {
        const isVehicle = idx < 40;
        const ownerId = isVehicle
          ? vehicleIdsByIndex[idx % 40]
          : seededDrivers[idx % seededDrivers.length].id;
        const expiringSoon = idx < 12;
        const expiryDays = expiringSoon ? 5 + idx * 2 : 90 + (idx % 12) * 25;
        const docType = docTypes[idx % docTypes.length];
        return {
          tenantId,
          code: `DOC-${String(idx + 1).padStart(3, '0')}`,
          ownerType: isVehicle ? 'VEHICLE' : 'DRIVER',
          ownerId,
          name: `${docType.replace('_', ' ')} — ${isVehicle ? `NSW-${String((idx % 40) + 1).padStart(3, '0')}` : seededDrivers[idx % seededDrivers.length].name}`,
          docType,
          number: `AU-${docType.slice(0, 3)}-${String(40000 + idx)}`,
          expiryDate: new Date(nowMs + expiryDays * dayMs),
          fileUrl: `/documents/sample-${docType.toLowerCase()}.pdf`,
          status: expiringSoon ? 'EXPIRING_SOON' : 'VALID',
        };
      }),
    });

    // 14. 40 ELogEntries + 4 NHVR Violations + 6 Unlock Requests
    const elogEntriesData = Array.from({ length: 40 }, (_, idx) => {
      const isViolation = idx < 4;
      const driveHours = isViolation ? (idx === 0 ? 12.8 : idx === 1 ? 12.4 : 11.5) : Number((6.2 + deterministicFraction(idx * 9) * 4.5).toFixed(1));
      const workHours = isViolation ? (idx === 2 ? 14.6 : 13.8) : Number((driveHours + 1.2).toFixed(1));
      const restHours = isViolation && idx === 3 ? 6.5 : Number((Math.max(8.2, 24 - workHours)).toFixed(1));
      const gf = seededGeofences[idx % seededGeofences.length];
      return {
        tenantId,
        code: `ELOG-${String(idx + 1).padStart(3, '0')}`,
        driverId: seededDrivers[idx % seededDrivers.length].id,
        vehicleId: vehicleIdsByIndex[idx % 12],
        geofenceId: gf.id,
        date: new Date(nowMs - (idx % 28) * dayMs),
        driveHours,
        workHours,
        restHours,
        status: isViolation ? 'VIOLATION' : 'COMPLIANT',
        startLat: gf.centerLat ?? -33.8688,
        startLon: gf.centerLon ?? 151.2093,
        endLat: gf.centerLat ?? -33.8688,
        endLon: gf.centerLon ?? 151.2093,
        notes: isViolation ? 'NHVR fatigue limit breach detected automatically.' : 'Compliant NHVR standard hours shift.',
      };
    });
    await this.prisma.eLogEntry.createMany({ skipDuplicates: true, data: elogEntriesData });

    const violationEntries = await this.prisma.eLogEntry.findMany({
      where: { tenantId, status: 'VIOLATION' },
      orderBy: { code: 'asc' },
      take: 4,
    });
    const violationTypes = [
      { type: 'MAX_DRIVE', desc: 'Exceeded NHVR 12h max driving limit (12.8h logged)' },
      { type: 'MAX_DRIVE', desc: 'Exceeded NHVR 12h max driving limit (12.4h logged)' },
      { type: 'MAX_WORK', desc: 'Exceeded NHVR 14h max work shift limit (14.6h logged)' },
      { type: 'MIN_REST', desc: 'Continuous rest below NHVR 8h minimum (6.5h logged)' },
    ];
    await this.prisma.eLogViolation.createMany({
      skipDuplicates: true,
      data: violationEntries.map((ent, idx) => ({
        tenantId,
        code: `EVIO-${String(idx + 1).padStart(3, '0')}`,
        driverId: ent.driverId,
        entryId: ent.id,
        type: violationTypes[idx].type,
        severity: 'HIGH',
        description: violationTypes[idx].desc,
        at: ent.date,
      })),
    });

    await this.prisma.eLogUnlockRequest.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 6 }, (_, idx) => ({
        tenantId,
        code: `EUNL-${String(idx + 1).padStart(3, '0')}`,
        driverId: seededDrivers[idx % seededDrivers.length].id,
        entryId: violationEntries[idx % Math.max(1, violationEntries.length)]?.id ?? null,
        reason: `Driver requested logbook amendment — GPS tunnel signal gap #${idx + 1}`,
        status: idx < 2 ? 'PENDING' : idx < 4 ? 'APPROVED' : 'REJECTED',
        approvedBy: idx >= 2 ? 'admin@fleetpulse.com.au' : null,
        reviewedAt: idx >= 2 ? new Date(nowMs - idx * 6 * hourMs) : null,
      })),
    });

    // 15. 12 DownloadRequests (mixed statuses)
    const dlStatuses = ['COMPLETED', 'COMPLETED', 'COMPLETED', 'PROCESSING', 'PENDING', 'FAILED'];
    const dlTasks = ['VIDEO', 'TELEMETRY', 'REPORT'];
    await this.prisma.downloadRequest.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 12 }, (_, idx) => {
        const hub = SYDNEY_HUBS[idx % SYDNEY_HUBS.length];
        const status = dlStatuses[idx % dlStatuses.length];
        return {
          tenantId,
          code: `DL-${String(idx + 1).padStart(3, '0')}`,
          company: hub.companyName,
          branch: hub.branchName,
          plateNo: `NSW-${String(idx + 1).padStart(3, '0')}`,
          channelNo: (idx % 2) + 1,
          task: dlTasks[idx % dlTasks.length],
          startAt: new Date(nowMs - (idx + 2) * dayMs),
          endAt: new Date(nowMs - (idx + 1) * dayMs),
          requestedBy: idx % 2 === 0 ? 'admin@fleetpulse.com.au' : 'dispatch@fleetpulse.com.au',
          status,
          fileUrl: status === 'COMPLETED' ? `/downloads/DL-${String(idx + 1).padStart(3, '0')}.json` : null,
          fileSizeBytes: status === 'COMPLETED' ? 42800 + idx * 10240 : null,
          errorMessage: status === 'FAILED' ? 'Camera channel offline during requested window' : null,
        };
      }),
    });

    // 16. 10 ApiKeys (SHA-256 hashed, deterministic prefixes)
    const apiKeyNames = [
      'ERP Production Sync',
      'Payroll NHVR Export',
      'Sydney BI Warehouse',
      'Fuel Card Reconciler',
      'Customer Portal Feed',
      'Workshop Maintenance Hook',
      'Cold Chain Compliance',
      'Insurance Risk API',
      'Mobile Dispatch App',
      'Sandbox QA Token',
    ];
    await Promise.all(
      apiKeyNames.map((name, idx) => {
        const deterministicRaw = `fp_seed_${tenantId}_${String(idx + 1).padStart(2, '0')}_placeholder`;
        const keyHash = createHash('sha256').update(deterministicRaw).digest('hex');
        const keyPrefix = `fp_live_s${String(idx + 1).padStart(2, '0')}a9`;
        return this.prisma.apiKey.upsert({
          where: { tenantId_keyHash: { tenantId, keyHash } },
          update: { name, deletedAt: null },
          create: {
            tenantId,
            name,
            keyPrefix,
            keyHash,
            scopes: idx % 3 === 0 ? ['read:fleet', 'read:reports', 'write:commands'] : ['read:fleet', 'read:reports'],
            lastUsedAt: idx < 7 ? new Date(nowMs - idx * 3 * hourMs) : null,
            revokedAt: idx === 9 ? new Date(nowMs - 5 * dayMs) : null,
          },
        });
      }),
    );

    // 17. 200 AuditLogs
    const auditActions = ['VEHICLE_UPDATED', 'ALERT_ACKED', 'REPORT_EXPORTED', 'GEOFENCE_SAVED', 'DRIVER_ASSIGNED', 'COMMAND_SENT', 'USER_LOGIN', 'RULE_TOGGLED'];
    const auditEntities = ['Vehicle', 'Alert', 'Report', 'Geofence', 'Driver', 'Command', 'User', 'AlertRule'];
    await this.prisma.auditLog.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 200 }, (_, idx) => ({
        tenantId,
        code: `AUD-${String(idx + 1).padStart(4, '0')}`,
        userId: idx % 2 === 0 ? adminUser.id : dispatchUser.id,
        userEmail: idx % 2 === 0 ? adminUser.email : dispatchUser.email,
        action: auditActions[idx % auditActions.length],
        entity: auditEntities[idx % auditEntities.length],
        entityId: vehicleIdsByIndex[idx % 50],
        ip: `203.14.88.${10 + (idx % 120)}`,
        meta: { region: 'ap-southeast-2', source: 'web-portal' },
        at: new Date(nowMs - idx * 25 * 60 * 1000),
      })),
    });

    // 18. 60 UserAccessLogs split WEB vs MOBILE
    await this.prisma.userAccessLog.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 60 }, (_, idx) => {
        const isWeb = idx % 3 !== 0; // 40 WEB / 20 MOBILE
        return {
          tenantId,
          code: `ACC-${String(idx + 1).padStart(3, '0')}`,
          userId: idx % 2 === 0 ? adminUser.id : dispatchUser.id,
          userEmail: idx % 2 === 0 ? adminUser.email : dispatchUser.email,
          ip: `121.45.22.${20 + idx}`,
          device: isWeb ? 'WEB' : 'MOBILE',
          userAgent: isWeb ? 'Mozilla/5.0 Chrome/131' : 'FleetPulse-iOS/2.4',
          at: new Date(nowMs - idx * 4 * hourMs),
        };
      }),
    });

    // 19. DeviceErrorLog rows producing error-code buckets EXACTLY at x = 1, 4, 7, 10
    const errorBuckets = [
      { code: 1, count: 14, desc: 'GNSS Antenna Open Circuit' },
      { code: 4, count: 9, desc: 'SIM Registration Denied / Weak Signal' },
      { code: 7, count: 6, desc: 'Backup Battery Charge Failure' },
      { code: 10, count: 4, desc: 'CAN-Bus Bus-Off Timeout' },
    ];
    const errorLogData: Array<{
      tenantId: string;
      code: string;
      gpsDeviceId: string;
      errorCode: number;
      description: string;
      at: Date;
    }> = [];
    let errSeq = 1;
    for (const bucket of errorBuckets) {
      for (let j = 0; j < bucket.count; j++) {
        errorLogData.push({
          tenantId,
          code: `DERR-${String(errSeq++).padStart(3, '0')}`,
          gpsDeviceId: deviceIdsByIndex[795 + (j % 4)], // linked to the 4 faulty devices
          errorCode: bucket.code,
          description: bucket.desc,
          at: new Date(nowMs - errSeq * 2 * hourMs),
        });
      }
    }
    await this.prisma.deviceErrorLog.createMany({ skipDuplicates: true, data: errorLogData });

    // 20. 40 EmailLogs, 24 CommandLogs, 6 Invoices (10% AU GST), Announcements & Reminders
    await this.prisma.emailLog.createMany({
      skipDuplicates: true,
      data: Array.from({ length: 40 }, (_, idx) => ({
        tenantId,
        code: `EML-${String(idx + 1).padStart(3, '0')}`,
        recipient: idx % 2 === 0 ? 'ops@fleetpulse.com.au' : 'compliance@fleetpulse.com.au',
        subject: `FleetPulse Alert Digest #${idx + 1}`,
        template: idx % 3 === 0 ? 'SCHEDULED_REPORT' : 'ALERT',
        status: idx % 9 === 0 ? 'FAILED' : 'SENT',
        at: new Date(nowMs - idx * 3 * hourMs),
      })),
    });

    const existingCmdLogs = await this.prisma.commandLog.count({ where: { tenantId } });
    if (existingCmdLogs === 0) {
      const cmdTypes = ['positionSingle', 'engineStop', 'engineResume', 'rebootDevice'];
      await this.prisma.commandLog.createMany({
        data: Array.from({ length: 24 }, (_, idx) => ({
          tenantId,
          vehicleId: vehicleIdsByIndex[166 + (idx % 22)],
          gpsDeviceId: deviceIdsByIndex[166 + (idx % 22)],
          commandType: cmdTypes[idx % cmdTypes.length],
          notes: `Automated dispatch check #${idx + 1}`,
          status: idx % 5 === 0 ? 'DISPATCHED' : 'QUEUED_LOCAL',
          engineDispatched: idx % 5 === 0,
          sentBy: 'admin@fleetpulse.com.au',
          sentAt: new Date(nowMs - idx * 5 * hourMs),
        })),
      });
    }

    await Promise.all(
      Array.from({ length: 6 }, (_, idx) => {
        const subtotalAud = idx % 2 === 0 ? 1499 : 499;
        const gstAud = Number((subtotalAud * 0.1).toFixed(2));
        const totalAud = Number((subtotalAud + gstAud).toFixed(2));
        const periodEnd = new Date(nowMs - idx * 30 * dayMs);
        const periodStart = new Date(periodEnd.getTime() - 30 * dayMs);
        return this.prisma.invoice.upsert({
          where: {
            tenantId_invoiceNumber: { tenantId, invoiceNumber: `INV-AU-2026-${String(idx + 1).padStart(3, '0')}` },
          },
          update: { subtotalAud, gstAud, totalAud },
          create: {
            tenantId,
            invoiceNumber: `INV-AU-2026-${String(idx + 1).padStart(3, '0')}`,
            tariffPlanName: idx % 2 === 0 ? 'Enterprise' : 'Business',
            vehicleCount: 957,
            subtotalAud,
            gstAud,
            totalAud,
            status: idx === 0 ? 'ISSUED' : 'PAID',
            periodStart,
            periodEnd,
            issuedAt: periodEnd,
            paidAt: idx === 0 ? null : new Date(periodEnd.getTime() + 3 * dayMs),
          },
        });
      }),
    );

    const announcements = [
      { code: 'ANN-001', title: 'M4 WestConnex Toll Corridor Update', message: 'All Western Sydney rigid vehicles must use lane 2 e-tag readers during peak hours.', audience: 'DRIVERS' },
      { code: 'ANN-002', title: 'Quarterly GPS Battery Audit', message: 'Technicians are completing preventive telemetry checks across Port Botany and Airport.', audience: 'OPERATORS' },
      { code: 'ANN-003', title: 'Sydney Holiday Dispatch Schedule', message: 'Depot dispatch hours shift to 05:30–19:00 AEST from next Monday.', audience: 'ALL' },
    ];
    await Promise.all(
      announcements.map((a) =>
        this.prisma.announcement.upsert({
          where: { tenantId_code: { tenantId, code: a.code } },
          update: { ...a, isActive: true, sentAt: new Date(nowMs - 2 * dayMs), deletedAt: null },
          create: { tenantId, ...a, sentAt: new Date(nowMs - 2 * dayMs) },
        }),
      ),
    );

    const reminders = [
      { code: 'REM-001', vIdx: 0, title: '100,000 km Major Service — NSW-001', reminderType: 'MAINTENANCE', daysFromNow: 12, odometerDue: 100000 },
      { code: 'REM-002', vIdx: 4, title: 'NSW Heavy Vehicle Rego Renewal — NSW-005', reminderType: 'REGISTRATION', daysFromNow: 19, odometerDue: null },
      { code: 'REM-003', vIdx: 10, title: 'Cold Chain Calibration Certificate — NSW-011', reminderType: 'COMPLIANCE', daysFromNow: 25, odometerDue: null },
      { code: 'REM-004', vIdx: 2, title: 'BYD Atto 3 High-Voltage Coolant Check', reminderType: 'EV_SERVICE', daysFromNow: 15, odometerDue: 45000 },
      { code: 'REM-005', vIdx: 8, title: 'Tesla Model Y Tyre Rotation — Sydney Hub', reminderType: 'MAINTENANCE', daysFromNow: 28, odometerDue: 60000 },
    ];
    await Promise.all(
      reminders.map((r) =>
        this.prisma.reminder.upsert({
          where: { tenantId_code: { tenantId, code: r.code } },
          update: { title: r.title, status: 'UPCOMING', deletedAt: null },
          create: {
            tenantId,
            code: r.code,
            vehicleId: vehicleIdsByIndex[r.vIdx] ?? null,
            driverId: seededDrivers[r.vIdx % seededDrivers.length].id,
            title: r.title,
            reminderType: r.reminderType,
            dueDate: new Date(nowMs + r.daysFromNow * dayMs),
            odometerDue: r.odometerDue,
            status: 'UPCOMING',
            ackHistory: [],
          },
        }),
      ),
    );

    // 13. Enterprise Suite (idempotent additive counts: 60 DVIR, 6 cams + 24 VideoEvents, 8 customers + 40 shipments, 12 routes, 8 preds, 3 templates)
    const dvirCount = await this.prisma.dvirReport.count({ where: { tenantId } });
    if (dvirCount < 60) {
      await this.prisma.dvirReport.createMany({
        data: Array.from({ length: 60 }, (_, i) => {
          const status = i < 40 ? 'PASS' : i < 55 ? 'CONDITIONAL' : 'FAIL';
          return {
            tenantId,
            driverId: seededDrivers[i % seededDrivers.length]?.id ?? null,
            vehicleId: vehicleIdsByIndex[i % 40],
            type: i % 3 === 0 ? 'POST_TRIP' : i % 7 === 0 ? 'ENCOUNTER' : 'PRE_TRIP',
            status,
            defects: status === 'PASS' ? [] : status === 'CONDITIONAL'
              ? [{ component: 'Wipers', severity: 'MINOR', note: 'Streaking blade' }]
              : [{ component: 'Brakes', severity: 'CRITICAL', note: 'Air pressure drop' }],
            odometerKm: Math.round(records[i % 40].odometerKm + i * 115),
            submittedAt: new Date(nowMs - i * 3 * hourMs),
            reviewedAt: status === 'PASS' ? new Date(nowMs - i * 2 * hourMs) : null,
            reviewedBy: status === 'PASS' ? 'ops@fleetpulse.com.au' : null,
          };
        }),
      });
    }

    const camCount = await this.prisma.dashcamDevice.count({ where: { tenantId } });
    if (camCount < 6) {
      for (let i = 0; i < 6; i++) {
        await this.prisma.dashcamDevice.upsert({
          where: { tenantId_serial: { tenantId, serial: `FP-CAM-${1001 + i}` } },
          update: {},
          create: {
            tenantId,
            vehicleId: vehicleIdsByIndex[i],
            serial: `FP-CAM-${1001 + i}`,
            type: i % 3 === 0 ? 'DUAL' : i % 3 === 1 ? 'ROAD_FACING' : 'DRIVER_FACING',
            streamUrl: `https://streams.fleetpulse.com.au/hls/cam-${1001 + i}.m3u8`,
            lastEventAt: new Date(nowMs - i * 2 * hourMs),
          },
        });
      }
    }
    const cams = await this.prisma.dashcamDevice.findMany({ where: { tenantId } });
    const veCount = await this.prisma.videoEvent.count({ where: { tenantId } });
    if (veCount < 24 && cams.length > 0) {
      const types = [...Array(8).fill('HARSH_BRAKE'), ...Array(6).fill('COLLISION'), ...Array(5).fill('DROWSINESS'), ...Array(5).fill('PHONE')];
      await this.prisma.videoEvent.createMany({
        data: types.map((type, i) => ({
          tenantId,
          dashcamId: cams[i % cams.length].id,
          type,
          startAt: new Date(nowMs - (i + 1) * 5400000),
          endAt: new Date(nowMs - (i + 1) * 5400000 + 30000),
          aiConfidence: Number((0.76 + (i % 5) * 0.045).toFixed(2)),
        })),
      });
    }

    const routeCount = await this.prisma.plannedRoute.count({ where: { tenantId } });
    if (routeCount < 12) {
      const corridors = ['Sydney Metro', 'Western Sydney', 'Blue Mountains'];
      await this.prisma.plannedRoute.createMany({
        data: Array.from({ length: 12 }, (_, i) => {
          const orig = Number((78 + i * 3.5).toFixed(1));
          const opt = Number((orig * 0.81).toFixed(1));
          const stops = [
            { name: 'Port Botany Hub', lat: -33.9722, lon: 151.2248 },
            { name: 'Parramatta Depot', lat: -33.8151, lon: 151.0011 },
            { name: 'Blacktown Hub', lat: -33.7668, lon: 150.9051 },
          ];
          return {
            tenantId,
            name: `${corridors[i % 3]} Run #${i + 1}`,
            corridor: corridors[i % 3],
            vehicleId: vehicleIdsByIndex[i % 40],
            driverId: seededDrivers[i % seededDrivers.length]?.id ?? null,
            stopsJson: stops,
            optimizedOrderJson: stops,
            originalDistanceKm: orig,
            optimizedDistanceKm: opt,
            fuelSavedPct: Number((((orig - opt) / orig) * 100).toFixed(1)),
            status: i < 4 ? 'DISPATCHED' : 'DRAFT',
          };
        }),
      });
    }

    const predCount = await this.prisma.maintenancePrediction.count({ where: { tenantId } });
    if (predCount < 8) {
      const comps = ['Brake Pads', 'Starter Battery', 'DPF Filter', 'Alternator', 'Cooling Fan', 'Tyre Tread Rear', 'Injector Rail', 'EV Pack Coolant'];
      await this.prisma.maintenancePrediction.createMany({
        data: comps.map((component, i) => ({
          tenantId,
          vehicleId: vehicleIdsByIndex[i],
          component,
          predictedFailureDate: new Date(nowMs + (12 + i * 8) * dayMs),
          confidence: i < 3 ? 'HIGH' : 'MEDIUM',
          score: i < 3 ? 0.86 - i * 0.03 : 0.68 - (i - 3) * 0.04,
          factorsJson: { odometerKm: Math.round(records[i].odometerKm + 42000), faultCodeCount: i < 3 ? 3 : 1 },
          modelVersion: 'heuristic-v1',
          status: 'OPEN',
        })),
      });
    }

    const tplCount = await this.prisma.reportTemplate.count({ where: { tenantId } });
    if (tplCount < 3) {
      await this.prisma.reportTemplate.createMany({
        data: [
          { tenantId, name: 'Executive Morning Pack', type: 'CUSTOM', widgetsJson: [{ id: 'w1', type: 'KPI', source: 'availability', title: 'Fleet Availability %' }] },
          { tenantId, name: 'Compliance & HVNL Audit', type: 'CUSTOM', widgetsJson: [{ id: 'w1', type: 'TABLE', source: 'dvir', title: 'DVIR Exceptions' }] },
          { tenantId, name: 'Cold-Chain & Load Ops', type: 'CUSTOM', widgetsJson: [{ id: 'w1', type: 'TABLE', source: 'temp-summary', title: 'Probe Temperatures' }] },
        ],
      });
    }

    const metrics = await this.dashboardService.getFleetMetrics(tenantId);
    const durationMs = Date.now() - startedAt;

    this.logger.log(
      `Idempotent full-fleet + business seed completed for ${tenantId} in ${durationMs}ms: ${metrics.totalVehicles} vehicles.`,
    );

    return {
      status: 'seeded',
      tenantId,
      seededVehicles: records.length,
      insertedPositions: positionSeeds.length,
      businessCounts: {
        drivers: DRIVER_SEEDS.length,
        geofences: seededGeofences.length,
        trips: 240,
        alerts: 176,
        alertRules: seededRules.length,
        tickets: { open: 0, closed: 94 },
        technicians: seededTechs.length,
        technicianTasks: taskSpecs.length,
        technicianLeaves: 2,
        tariffPlans: TARIFF_PLAN_SEEDS.length,
        parts: PARTS_SEEDS.length,
        vendors: VENDOR_SEEDS.length,
        expenses: 60,
        fuelRecords: 120,
        evVehicles: evIndices.length,
        bmsReadings: bmsRows.length,
        obdReadings: 80,
        temperatureReadings: 40,
        rfidScans: 50,
        documents: 60,
        elogEntries: 40,
        elogViolations: violationEntries.length,
        elogUnlockRequests: 6,
        downloadRequests: 12,
        apiKeys: apiKeyNames.length,
        auditLogs: 200,
        userAccessLogs: 60,
        deviceErrorLogs: errorLogData.length,
      },
      durationMs,
      metrics,
    };
  }
}
