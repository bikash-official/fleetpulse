export const FUEL_RECORD_TYPES = ['REFILL', 'CONSUMPTION'] as const;
export const FUEL_TYPES = ['DIESEL', 'PETROL_91', 'PETROL_95', 'PETROL_98', 'LPG', 'ADBLUE', 'BIO_DIESEL'] as const;
export const FUEL_SOURCES = ['CAN', 'ANALOG', 'MANUAL'] as const;
export const PAYMENT_METHODS = ['FUEL_CARD', 'CORPORATE_CARD', 'FLEET_ACCOUNT', 'CASH', 'INVOICE'] as const;
export const FUEL_SENSOR_TYPES = ['CAPACITIVE', 'ULTRASONIC', 'CAN', 'ANALOG'] as const;
export const CALIBRATION_STATUSES = ['CALIBRATED', 'DUE', 'ERROR', 'NOT_SUPPORTED'] as const;
export const SENSOR_HEALTH_STATUSES = ['HEALTHY', 'DEGRADED', 'OFFLINE', 'ERROR'] as const;
export const ADJUSTMENT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export const FUEL_REPORT_TYPES = ['transactions', 'refuelling', 'consumption', 'economy', 'adjustments', 'cost'] as const;

export const FUEL_WRITE_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER', 'DISPATCHER', 'OPERATOR'];
export const FUEL_VOID_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER'];
export const FUEL_APPROVE_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER'];
export const FUEL_CALIBRATE_ROLES = ['SUPER_ADMIN', 'OWNER', 'ADMIN', 'MANAGER'];

export const FUEL_FORMULAS = {
  totalExpenditure: 'Sum(costAud) across active (non-voided) fuel records in selected period',
  unitPrice: 'costAud / liters (when not explicitly provided)',
  estimatedConsumption: 'Sum(liters) from REFILL/CONSUMPTION records (distinct from sensor telemetry)',
  measuredSensorConsumption: 'Sum(positive volume drops) across consecutive VALID raw FuelSensorReading samples',
  kmPerLiter: 'deltaOdometerOrTripKm / totalLiters (null when distance data is missing — never fabricated)',
  litersPer100Km: '(totalLiters / distanceKm) * 100 (null when distanceKm <= 0)',
  costPerKm: 'totalCostAud / distanceKm (null when distanceKm <= 0)',
  potentialDropAnomaly: 'Flagged when consecutive VALID/OUTLIER sensor reading drops > 20% of tank capacity in <= 6h',
} as const;

export interface FuelRecordListQuery {
  search?: string;
  from?: string;
  to?: string;
  vehicleId?: string;
  driverId?: string;
  fuelType?: string;
  type?: string;
  source?: string;
  includeVoided?: string;
  page?: string;
  pageSize?: string;
}

export interface CreateFuelRecordDto {
  vehicleId?: string;
  driverId?: string | null;
  liters?: number;
  costAud?: number;
  unitPrice?: number;
  type?: string;
  fuelType?: string;
  unit?: string;
  source?: string;
  paymentMethod?: string | null;
  odometerKm?: number | null;
  stationName?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  isFullTank?: boolean;
  at?: string;
  allowDuplicate?: boolean;
}

export interface UpdateFuelRecordDto {
  driverId?: string | null;
  liters?: number;
  costAud?: number;
  unitPrice?: number;
  type?: string;
  fuelType?: string;
  source?: string;
  paymentMethod?: string | null;
  odometerKm?: number | null;
  stationName?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  isFullTank?: boolean;
  reason?: string;
}

export interface VoidFuelRecordDto {
  reason?: string;
}

export interface CreateFuelSensorDto {
  vehicleId?: string;
  sensorCode?: string;
  sensorType?: string;
  tankCapacityL?: number;
  unit?: string;
}

export interface CreateFuelSensorReadingDto {
  sensorId?: string;
  vehicleId?: string;
  levelPct?: number;
  volumeL?: number;
  rawValue?: number;
  source?: string;
  recordedAt?: string;
}

export interface CreateFuelAdjustmentDto {
  vehicleId?: string;
  fuelRecordId?: string | null;
  sensorId?: string | null;
  targetDate?: string;
  previousReading?: number;
  correctedReading?: number;
  unit?: string;
  reason?: string;
  evidenceUrl?: string | null;
}

export interface ReviewFuelAdjustmentDto {
  decision?: string;
  reviewNote?: string;
}
