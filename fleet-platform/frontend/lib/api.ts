import { reportBackendConnectivity } from "./connectivity";

export type VehicleStatus =
  | "RUNNING"
  | "IDLE"
  | "STOPPED"
  | "INACTIVE"
  | "NO_DATA";

export interface DashboardMetrics {
  tenantId: string;
  totalVehicles: number;
  availableVehicles: number;
  availabilityPercentage: number;
  running: number;
  idle: number;
  stopped: number;
  inactive: number;
  noData?: number;
  immobilizedOn: number;
  immobilizedOff: number;
  faultyDevices: number;
  alertsCount: number;
  inactiveBreakdown: {
    over7Days: number;
    over30Days: number;
    over90Days: number;
  };
  updatedAt: string;
}

export interface TrackingVehicle {
  id: string;
  registrationNumber: string;
  name: string;
  companyName: string;
  branchName: string;
  vehicleGroup?: string | null;
  make: string | null;
  model: string | null;
  year?: number | null;
  vehicleType?: string | null;
  vin?: string | null;
  fuelType?: string;
  isEv?: boolean;
  tankCapacityL?: number | null;
  odometerKm?: number;
  imei: string;
  deviceModel?: string | null;
  deviceSerialNumber?: string | null;
  protocol?: string | null;
  isOnline?: boolean;
  lastCommunicationAt?: string | null;
  heartbeatStatus?: string | null;
  externalBatteryVoltage?: number | null;
  hasElock?: boolean;
  sensorCount?: number;
  simMasked?: string | null;
  simStatus?: string | null;
  apn?: string | null;
  assignedDriverId?: string | null;
  assignedDriverName?: string | null;
  status: VehicleStatus;
  isImmobilized: boolean;
  isFaulty: boolean;
  alertsCount: number;
  speedKmh: number;
  heading: number;
  latitude: number;
  longitude: number;
  lastPositionAt: string | null;
  dataSource?: string;
  gpsStaleThresholdSec?: number;
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3011";

export const DEFAULT_TENANT_ID =
  process.env.NEXT_PUBLIC_DEFAULT_TENANT_ID ?? "tenant_fleetpulse_sydney";

export const WS_BASE_URL = API_BASE_URL.replace(/^http/, "ws");

export class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

let activeRefreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const refreshToken = window.localStorage.getItem("fleetpulse_refresh_token");
      if (!refreshToken) return null;
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        window.localStorage.removeItem("fleetpulse_access_token");
        window.localStorage.removeItem("fleetpulse_refresh_token");
        return null;
      }
      const data = (await res.json()) as { accessToken?: string; refreshToken?: string };
      if (!data.accessToken) return null;
      window.localStorage.setItem("fleetpulse_access_token", data.accessToken);
      if (data.refreshToken) {
        window.localStorage.setItem("fleetpulse_refresh_token", data.refreshToken);
      }
      return data.accessToken;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

export async function fetchWithAuthRetry(
  path: string,
  tenantId: string = DEFAULT_TENANT_ID,
  init: RequestInit = {},
): Promise<Response> {
  const buildHeaders = () => {
    const headers = getAuthHeaders(tenantId);
    if (init.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    return headers;
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: buildHeaders(),
      cache: init.cache ?? "no-store",
    });
    if (res.status === 503) {
      const probe = (await res.clone().json().catch(() => null)) as { offline?: boolean; error?: string } | null;
      reportBackendConnectivity(!(probe?.offline === true || probe?.error === "BACKEND_UNREACHABLE"));
    } else {
      reportBackendConnectivity(true);
    }
  } catch (err) {
    reportBackendConnectivity(false);
    throw err;
  }

  if (res.status === 401 && typeof window !== "undefined") {
    const renewed = await refreshAccessToken();
    if (renewed) {
      try {
        res = await fetch(`${API_BASE_URL}${path}`, {
          ...init,
          headers: buildHeaders(),
          cache: init.cache ?? "no-store",
        });
        reportBackendConnectivity(true);
      } catch (err) {
        reportBackendConnectivity(false);
        throw err;
      }
    }
  }

  return res;
}

export function getAuthHeaders(tenantId: string = DEFAULT_TENANT_ID): Headers {
  const headers = new Headers();
  headers.set("x-tenant-id", tenantId);
  if (typeof window !== "undefined") {
    try {
      const token = window.localStorage.getItem("fleetpulse_access_token");
      if (token) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    } catch {
      // Ignore storage errors
    }
  }
  return headers;
}

export const STATUS_COLORS: Record<VehicleStatus, string> = {
  RUNNING: "#22c55e",
  IDLE: "#f59e0b",
  STOPPED: "#ef4444",
  INACTIVE: "#64748b",
  NO_DATA: "#94a3b8",
};

/**
 * Exact enterprise benchmark dataset replicating the FleetPulse Executive Dashboard specification:
 * 81.19% availability (777 of 957 objects), Running: 144, Idle: 22, Stopped: 611, Inactive: 173, No Data: 7,
 * Immobilize ON: 22, Alerts: 176, Faulty Devices: 4, Inactive buckets: 9 / 9 / 9.
 */
export const BENCHMARK_DASHBOARD_METRICS: DashboardMetrics = {
  tenantId: DEFAULT_TENANT_ID,
  totalVehicles: 957,
  availableVehicles: 777,
  availabilityPercentage: 81.19,
  running: 144,
  idle: 22,
  stopped: 611,
  inactive: 173,
  noData: 7,
  immobilizedOn: 22,
  immobilizedOff: 935,
  faultyDevices: 4,
  alertsCount: 176,
  inactiveBreakdown: {
    over7Days: 9,
    over30Days: 9,
    over90Days: 9,
  },
  updatedAt: "2026-12-20T00:00:00.000Z",
};

export const FALLBACK_SYDNEY_VEHICLES: TrackingVehicle[] = [
  {
    id: "fallback-1",
    registrationNumber: "NSW-001",
    name: "Isuzu Rigid Freight #001",
    companyName: "FleetPulse Logistics Pty Ltd",
    branchName: "Sydney Metro Hub",
    make: "Isuzu",
    model: "NQR 87-190",
    imei: "864210060000001",
    status: "RUNNING",
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 2,
    speedKmh: 54,
    heading: 125,
    latitude: -33.8688,
    longitude: 151.2093,
    lastPositionAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "fallback-2",
    registrationNumber: "NSW-002",
    name: "Western Freight Rigid #002",
    companyName: "FleetPulse Logistics Pty Ltd",
    branchName: "Western Sydney Depot",
    make: "Isuzu",
    model: "FRR 110-260",
    imei: "864210060000002",
    status: "RUNNING",
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 1,
    speedKmh: 68,
    heading: 82,
    latitude: -33.815,
    longitude: 151.0011,
    lastPositionAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "fallback-3",
    registrationNumber: "NSW-003",
    name: "BYD Electric SUV #003",
    companyName: "FleetPulse Logistics Pty Ltd",
    branchName: "Alexandria Freight Yard",
    make: "BYD",
    model: "Atto 3",
    imei: "864210060000003",
    status: "RUNNING",
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 0,
    speedKmh: 46,
    heading: 195,
    latitude: -33.9086,
    longitude: 151.1965,
    lastPositionAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "fallback-4",
    registrationNumber: "NSW-004",
    name: "Airport Cold Cargo #004",
    companyName: "Harbour City Cold Chain",
    branchName: "Airport Freight Terminal",
    make: "Hino",
    model: "500 Series FC",
    imei: "864210060000004",
    status: "IDLE",
    isImmobilized: false,
    isFaulty: false,
    alertsCount: 1,
    speedKmh: 0,
    heading: 40,
    latitude: -33.9399,
    longitude: 151.1753,
    lastPositionAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "fallback-5",
    registrationNumber: "NSW-005",
    name: "Port Botany Container #005",
    companyName: "Harbour City Cold Chain",
    branchName: "Port Botany Container Park",
    make: "Scania",
    model: "R500",
    imei: "864210060000005",
    status: "STOPPED",
    isImmobilized: true,
    isFaulty: false,
    alertsCount: 1,
    speedKmh: 0,
    heading: 180,
    latitude: -33.9721,
    longitude: 151.2195,
    lastPositionAt: "2026-12-20T00:00:00.000Z",
  },
];

export async function fetchDashboardMetrics(
  tenantId: string = DEFAULT_TENANT_ID,
): Promise<DashboardMetrics> {
  const res = await fetchWithAuthRetry("/api/dashboard/metrics", tenantId);
  if (!res.ok) {
    throw new ApiHttpError(
      `Dashboard metrics request failed (${res.status})`,
      res.status,
    );
  }
  return (await res.json()) as DashboardMetrics;
}

export async function fetchTrackingVehicles(
  tenantId: string = DEFAULT_TENANT_ID,
  search?: string,
): Promise<TrackingVehicle[]> {
  const query = search?.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : "";
  const res = await fetchWithAuthRetry(`/api/dashboard/vehicles${query}`, tenantId);
  if (!res.ok) {
    throw new ApiHttpError(`Tracking vehicles request failed (${res.status})`, res.status);
  }
  const data = (await res.json()) as { vehicles: TrackingVehicle[] };
  return data.vehicles;
}

export async function triggerFullFleetSeed(): Promise<{
  seededVehicles: number;
  metrics: DashboardMetrics;
}> {
  const res = await fetch(`${API_BASE_URL}/api/seed/full-fleet`, {
    method: "POST",
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(`Full fleet seed failed (${res.status})`);
  }
  return (await res.json()) as {
    seededVehicles: number;
    metrics: DashboardMetrics;
  };
}

export async function triggerMockSeed(
  tenantId: string = DEFAULT_TENANT_ID,
): Promise<{ seededCount: number }> {
  const res = await fetch(`${API_BASE_URL}/api/mock-data/seed`, {
    method: "POST",
    headers: getAuthHeaders(tenantId),
  });
  if (!res.ok) {
    throw new Error(`Mock fleet seed failed (${res.status})`);
  }
  return (await res.json()) as { seededCount: number };
}

export async function triggerMovementTick(
  tenantId: string = DEFAULT_TENANT_ID,
): Promise<{ movedCount: number }> {
  const res = await fetch(`${API_BASE_URL}/api/mock-data/tick`, {
    method: "POST",
    headers: getAuthHeaders(tenantId),
  });
  if (!res.ok) {
    throw new Error(`Movement simulation tick failed (${res.status})`);
  }
  return (await res.json()) as { movedCount: number };
}
