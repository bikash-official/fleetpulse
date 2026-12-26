import { API_BASE_URL, getAuthHeaders } from "./api";

export interface FuelOptionVehicle {
  id: string;
  registrationNumber: string;
  name: string;
  branchName: string;
  isEv: boolean;
  fuelType: string;
  tankCapacityL: number | null;
  odometerKm: number | null;
}

export interface FuelOptionDriver {
  id: string;
  name: string;
  licenseNumber: string;
}

export interface FuelOptionsRes {
  vehicles: FuelOptionVehicle[];
  nonEvVehicles: FuelOptionVehicle[];
  drivers: FuelOptionDriver[];
  sensors: Array<{ id: string; sensorCode: string; vehicleId: string; sensorType: string; tankCapacityL: number }>;
  fuelTypes: string[];
  recordTypes: string[];
  sources: string[];
  paymentMethods: string[];
  sensorTypes: string[];
}

export interface FuelRecordItem {
  id: string;
  code: string;
  vehicleId: string;
  driverId: string | null;
  liters: number;
  costAud: number;
  unitPrice: number | null;
  type: string;
  fuelType: string;
  unit: string;
  source: string;
  paymentMethod: string | null;
  odometerKm: number | null;
  stationName: string | null;
  receiptUrl: string | null;
  notes: string | null;
  isFullTank: boolean;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  at: string;
  vehicle: { id: string; registrationNumber: string; name: string; branchName: string; isEv: boolean };
  driver: { id: string; name: string } | null;
}

export async function fuelFetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = getAuthHeaders();
  if (init?.headers) {
    new Headers(init.headers).forEach((v, k) => headers.set(k, v));
  }
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(body.message)) msg = body.message.join("; ");
      else if (body.message) msg = body.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function downloadFuelExport(
  reportType: string,
  format: "csv" | "xlsx" | "pdf",
  params?: Record<string, string | undefined>,
): Promise<void> {
  const qs = new URLSearchParams({ format });
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
  }
  const res = await fetch(`${API_BASE_URL}/api/fuel/reports/${reportType}/export?${qs.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fleetpulse-fuel-${reportType}.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
