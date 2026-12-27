import { API_BASE_URL, DEFAULT_TENANT_ID, getAuthHeaders } from "./api";

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  tenantId: string = DEFAULT_TENANT_ID,
): Promise<T> {
  const headers = getAuthHeaders(tenantId);
  if (init.headers) {
    new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  }
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `API request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

// ─── REPORTS ─────────────────────────────────────────────────────────────────

export interface ReportFilterOptions {
  companies: string[];
  branches: string[];
  vehicles: Array<{
    id: string;
    registrationNumber: string;
    name: string;
    companyName: string;
    branchName: string;
    status: string;
  }>;
  totalVehicleCount: number;
  drivers: Array<{
    id: string;
    name: string;
    licenseNumber: string;
    assignedVehicleId: string | null;
  }>;
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface ReportResult {
  tenantId: string;
  category: string;
  type: string;
  title: string;
  implemented: boolean;
  generatedAt: string;
  filters: { from: string; to: string; vehicleCount: number };
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | boolean>>;
  totals: Record<string, string | number>;
}

export function fetchReportFilterOptions() {
  return apiRequest<ReportFilterOptions>("/api/reports/filters/options");
}

export function fetchReportData(
  category: string,
  type: string,
  params: {
    from?: string;
    to?: string;
    company?: string;
    branch?: string;
    vehicleIds?: string[];
    driverId?: string;
  },
) {
  const qs = new URLSearchParams();
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  if (params.company) qs.set("company", params.company);
  if (params.branch) qs.set("branch", params.branch);
  if (params.vehicleIds && params.vehicleIds.length > 0) {
    qs.set("vehicleIds", params.vehicleIds.join(","));
  }
  if (params.driverId) qs.set("driverId", params.driverId);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiRequest<ReportResult>(
    `/api/reports/${encodeURIComponent(category)}/${encodeURIComponent(type)}${query}`,
  );
}

// ─── CHARTS ANALYTICS ────────────────────────────────────────────────────────

export interface ChartsAnalyticsData {
  tenantId: string;
  selectedVehicleId: string | null;
  runningVehicles: Array<{ id: string; registrationNumber: string; name: string }>;
  fleetStatusDonut: Array<{ name: string; value: number; color: string }>;
  dataFrequency: Array<{ interval: string; devices: number }>;
  objectBrandModel: Array<{ brand: string; count: number }>;
  applicationUsage: Array<{ company: string; loggedIn: number; notLoggedIn: number }>;
  ticketsByStatus: Array<{ status: string; count: number }>;
  speedVsTime: Array<{ time: string; speedKmh: number }>;
  batteryDistribution: Array<{ range: string; count: number }>;
  voltageDistribution: Array<{ range: string; count: number }>;
  workHoursByHub: Array<{ hub: string; hours: number }>;
  inactiveBuckets: Array<{ bucket: string; count: number }>;
  generatedAt: string;
}

export function fetchChartsAnalytics(vehicleId?: string) {
  const qs = vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : "";
  return apiRequest<ChartsAnalyticsData>(`/api/dashboard/charts${qs}`);
}

// ─── SETTINGS ENTITIES ───────────────────────────────────────────────────────

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

export interface ObjectRecord {
  id: string;
  registrationNumber: string;
  name: string;
  companyName: string;
  branchName: string;
  make: string | null;
  model: string | null;
  status: string;
  isImmobilized: boolean;
  gpsDevice?: { imei: string; isFaulty: boolean } | null;
}

export interface AlertRuleRecord {
  id: string;
  code: string;
  name: string;
  ruleType: string;
  thresholdValue: number | null;
  thresholdUnit: string | null;
  notifyEmail: boolean;
  notifySms: boolean;
  isEnabled: boolean;
}

export interface DriverRecord {
  id: string;
  name: string;
  email: string | null;
  phone: string;
  licenseNumber: string;
  licenseClass: string;
  status: string;
  safetyScore: number;
  assignedVehicle?: { id: string; registrationNumber: string; name: string } | null;
}

export interface AnnouncementRecord {
  id: string;
  code: string;
  title: string;
  message: string;
  audience: string;
  publishedAt: string;
}

export interface ReminderRecord {
  id: string;
  code: string;
  title: string;
  reminderType: string;
  dueDate: string;
  odometerDue: number | null;
  status: string;
  vehicle?: { registrationNumber: string; name: string } | null;
}

export interface ExpenseCategoryRecord {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface GeofenceRecord {
  id: string;
  name: string;
  description: string | null;
  type: string;
  color: string;
  coordinates: Array<[number, number]>;
  isActive: boolean;
}

export interface TechnicianRecord {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string;
  specialty: string;
  region: string;
  availabilityStatus: string;
  leaveFrom: string | null;
  leaveTo: string | null;
  leaveReason: string | null;
}

export interface TechnicianTaskRecord {
  id: string;
  code: string;
  title: string;
  taskType: string;
  status: string;
  scheduledFor: string;
  technician?: { name: string; code: string } | null;
  vehicle?: { registrationNumber: string; name: string } | null;
}

export interface TariffPlanRecord {
  id: string;
  code: string;
  name: string;
  monthlyPriceAud: number;
  maxVehicles: number;
  features: string[];
}

export interface PartRecord {
  id: string;
  sku: string;
  name: string;
  category: string;
  unitPriceAud: number;
  stockQuantity: number;
}

export interface VendorRecord {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  serviceType: string;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  plainTextKey?: string;
}

export const settingsApi = {
  // Users
  listUsers: () => apiRequest<UserRecord[]>("/api/settings/users"),
  createUser: (payload: { name: string; email: string; role: string }) =>
    apiRequest<UserRecord>("/api/settings/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteUser: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/users/${id}`, {
      method: "DELETE",
    }),

  // Objects
  listObjects: (search?: string) =>
    apiRequest<ObjectRecord[]>(
      `/api/settings/objects${search ? `?search=${encodeURIComponent(search)}` : ""}`,
    ),
  updateObject: (
    id: string,
    payload: {
      name?: string;
      companyName?: string;
      branchName?: string;
      isImmobilized?: boolean;
    },
  ) =>
    apiRequest<ObjectRecord>(`/api/settings/objects/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Alert Rules
  listAlertRules: () => apiRequest<AlertRuleRecord[]>("/api/settings/alert-rules"),
  updateAlertRule: (id: string, payload: { isEnabled?: boolean; notifyEmail?: boolean; notifySms?: boolean }) =>
    apiRequest<AlertRuleRecord>(`/api/settings/alert-rules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  // Drivers
  listDrivers: () => apiRequest<DriverRecord[]>("/api/settings/drivers"),
  createDriver: (payload: {
    name: string;
    email?: string;
    phone: string;
    licenseNumber: string;
    licenseClass?: string;
  }) =>
    apiRequest<DriverRecord>("/api/settings/drivers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteDriver: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/drivers/${id}`, {
      method: "DELETE",
    }),

  // Announcements
  listAnnouncements: () =>
    apiRequest<AnnouncementRecord[]>("/api/settings/announcements"),
  createAnnouncement: (payload: {
    title: string;
    message: string;
    audience: string;
  }) =>
    apiRequest<AnnouncementRecord>("/api/settings/announcements", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteAnnouncement: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/announcements/${id}`, {
      method: "DELETE",
    }),

  // Reminders
  listReminders: () => apiRequest<ReminderRecord[]>("/api/settings/reminders"),
  createReminder: (payload: {
    title: string;
    reminderType: string;
    dueDate: string;
  }) =>
    apiRequest<ReminderRecord>("/api/settings/reminders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteReminder: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/reminders/${id}`, {
      method: "DELETE",
    }),

  // Expense Categories
  listExpenseCategories: () =>
    apiRequest<ExpenseCategoryRecord[]>("/api/settings/expense-categories"),
  createExpenseCategory: (payload: { name: string; description?: string }) =>
    apiRequest<ExpenseCategoryRecord>("/api/settings/expense-categories", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteExpenseCategory: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/expense-categories/${id}`, {
      method: "DELETE",
    }),

  // Geofences
  listGeofences: () => apiRequest<GeofenceRecord[]>("/api/settings/geofences"),
  createGeofence: (payload: {
    name: string;
    description?: string;
    color?: string;
    coordinates: Array<[number, number]>;
  }) =>
    apiRequest<GeofenceRecord>("/api/settings/geofences", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteGeofence: (id: string) =>
    apiRequest<{ deleted: boolean }>(`/api/settings/geofences/${id}`, {
      method: "DELETE",
    }),

  // Technical
  listTechnicians: () =>
    apiRequest<TechnicianRecord[]>("/api/settings/technicians"),
  createTechnician: (payload: {
    name: string;
    email: string;
    phone: string;
    specialty: string;
    region: string;
  }) =>
    apiRequest<TechnicianRecord>("/api/settings/technicians", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateTechnicianLeave: (
    id: string,
    payload: {
      availabilityStatus: string;
      leaveFrom?: string | null;
      leaveTo?: string | null;
      leaveReason?: string | null;
    },
  ) =>
    apiRequest<TechnicianRecord>(`/api/settings/technicians/${id}/leave`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  listTechnicianTasks: () =>
    apiRequest<TechnicianTaskRecord[]>("/api/settings/technician-tasks"),
  createTechnicianTask: (payload: {
    technicianId: string;
    title: string;
    taskType: string;
    scheduledFor: string;
  }) =>
    apiRequest<TechnicianTaskRecord>("/api/settings/technician-tasks", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Billing
  listTariffPlans: () =>
    apiRequest<TariffPlanRecord[]>("/api/settings/tariff-plans"),
  listParts: () => apiRequest<PartRecord[]>("/api/settings/parts"),
  createPart: (payload: {
    sku: string;
    name: string;
    category: string;
    unitPriceAud: number;
    stockQuantity: number;
  }) =>
    apiRequest<PartRecord>("/api/settings/parts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listVendors: () => apiRequest<VendorRecord[]>("/api/settings/vendors"),
  createVendor: (payload: {
    name: string;
    contactName?: string;
    email?: string;
    phone?: string;
    serviceType?: string;
  }) =>
    apiRequest<VendorRecord>("/api/settings/vendors", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Developer API Keys
  listApiKeys: () => apiRequest<ApiKeyRecord[]>("/api/settings/api-keys"),
  createApiKey: (payload: { name: string; scopes: string[] }) =>
    apiRequest<ApiKeyRecord>("/api/settings/api-keys", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  revokeApiKey: (id: string) =>
    apiRequest<{ revoked: boolean }>(`/api/settings/api-keys/${id}`, {
      method: "DELETE",
    }),

  // Telemetry Command Proxy
  sendTelemetryCommand: (payload: {
    vehicleId: string;
    commandType: string;
    notes?: string;
  }) =>
    apiRequest<{
      registrationNumber: string;
      commandType: string;
      status: string;
      sentAt: string;
    }>("/api/telemetry/commands", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Bulk CSV Object Update
  bulkUpsertVehicles: (
    rows: Array<{
      registrationNumber: string;
      name: string;
      companyName?: string;
      branchName?: string;
      make?: string;
      model?: string;
      imei?: string;
    }>,
  ) =>
    apiRequest<{
      processed: number;
      upserted: number;
      errors: Array<{ row: number; reason: string }>;
    }>("/api/vehicles/bulk", {
      method: "POST",
      body: JSON.stringify({ rows }),
    }),
};
