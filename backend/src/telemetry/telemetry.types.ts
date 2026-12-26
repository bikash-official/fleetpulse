export interface EngineDevice {
  id: number;
  name: string;
  uniqueId: string;
  status: string;
  disabled: boolean;
  lastUpdate: string | null;
  positionId: number;
  groupId: number;
  phone: string | null;
  model: string | null;
  contact: string | null;
  category: string | null;
  attributes: Record<string, unknown>;
}

export interface EnginePosition {
  id: number;
  deviceId: number;
  protocol: string;
  deviceTime: string;
  fixTime: string;
  serverTime: string;
  outdated: boolean;
  valid: boolean;
  latitude: number;
  longitude: number;
  altitude: number;
  speed: number; // knots in Telemetry Core REST API
  course: number;
  address: string | null;
  accuracy: number;
  attributes: Record<string, unknown>;
}

export interface LocationPacketPayload {
  uniqueId: string;
  latitude: number;
  longitude: number;
  speedKmh: number;
  bearing: number;
  altitude?: number;
  timestampMs?: number;
  ignition?: boolean;
  batteryLevel?: number;
}

export interface TelemetryDeviceDto {
  deviceId: string;
  vehicleId: string | null;
  imei: string;
  registrationNumber: string | null;
  vehicleName: string | null;
  engineDeviceId: number | null;
  status: string;
  lastUpdate: string | null;
}

export interface TelemetryPositionDto {
  deviceId: string;
  vehicleId: string | null;
  imei: string;
  latitude: number;
  longitude: number;
  altitude: number;
  speedKmh: number;
  course: number;
  ignition: boolean;
  fixTime: string;
  source: 'live-engine' | 'database-cache';
}
