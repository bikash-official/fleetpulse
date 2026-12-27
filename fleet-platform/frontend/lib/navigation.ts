import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  BatteryCharging,
  Bell,
  ClipboardCheck,
  CloudDownload,
  Cpu,
  CreditCard,
  FileCheck2,
  FileText,
  Fuel,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Map as MapIcon,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TrendingUp,
  Users,
  Wrench,
  AlertTriangle,
  Gauge,
  Droplets,
  SlidersHorizontal,
  Receipt,
} from "lucide-react";

export type NavRole = "SUPER_ADMIN" | "OWNER" | "ADMIN" | "MANAGER" | "DISPATCHER" | "DRIVER" | "OPERATOR" | "CUSTOMER";

export interface NavSubItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  badge?: string;
  roles?: NavRole[];
}

export interface NavModule {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: "command" | "operations" | "analytics" | "platform";
  badge?: string;
  defaultOpen?: boolean;
  roles?: NavRole[];
  children?: NavSubItem[];
}

/**
 * Single source of truth for FleetPulse hierarchical navigation.
 * Only verified App Router routes are included so there are zero dead links.
 * Upcoming phase routes are tracked in docs/FLEETPULSE_NAVIGATION_MAP.md.
 */
export const NAVIGATION_MODULES: NavModule[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    group: "command",
  },
  {
    id: "tracking",
    label: "Live Tracking",
    href: "/tracking",
    icon: MapPin,
    group: "command",
    badge: "Live",
    children: [
      { label: "Live Map", href: "/tracking", icon: MapIcon, description: "Real-time clustered fleet map" },
      { label: "Trip Playback", href: "/playback", icon: Activity, description: "Historical route replay & stops" },
      { label: "Trips", href: "/trips", icon: Activity, description: "Planned, completed & inferred trips" },
      { label: "Route Optimizer", href: "/routes", icon: MapPin, description: "Planned corridors & stop order" },
      { label: "Address Book", href: "/addresses", icon: MapPin, description: "Depots, ports & customer sites" },
      { label: "Geofences", href: "/geofences", icon: ShieldCheck, description: "Circle & polygon hubs & events" },
    ],
  },
  {
    id: "vehicles",
    label: "Vehicles & Assets",
    href: "/vehicles",
    icon: Cpu,
    group: "operations",
    children: [
      { label: "All Vehicles", href: "/vehicles", icon: Cpu, description: "18-column workspace grid & tabs" },
      { label: "Pair Device", href: "/pair-device", icon: Activity, description: "5-step IMEI, SIM & server wizard" },
      { label: "Vehicle Groups", href: "/vehicle-groups", icon: Cpu, description: "Color-tagged groups & members" },
      { label: "Device Onboarding", href: "/onboarding", icon: Activity, description: "8-step GPS tracker wizard & QR PDF" },
      { label: "Device Inventory", href: "/devices", icon: Cpu, description: "IMEI, model, SIM & bulk CSV" },
      { label: "SIM Cards", href: "/sim-cards", icon: Activity, description: "AU carriers, APN & >80% alerts" },
      { label: "SIM Management", href: "/sim-management", icon: Activity, description: "Lifecycle, usage chart & CSV" },
      { label: "Installations Kanban", href: "/installations", icon: Wrench, description: "Field installer workflow & sign-off" },
      { label: "SIM & Carriers", href: "/sim", icon: Activity, description: "Consent gates & approx locate" },
      { label: "Device Health", href: "/device-health", icon: Cpu, description: "Online, offline & faulty trackers" },
      { label: "Device Type Mapping", href: "/devices/mapping", icon: Cpu, description: "Manufacturer → Protocol → Decoder" },
      { label: "Troubleshooting", href: "/troubleshooting", icon: Wrench, description: "5-step diagnostics & CSV analyzer" },
      { label: "Compatibility Catalog", href: "/device-compatibility", icon: Cpu, description: "Supported trackers & SMS configs" },
      { label: "GPS Gateway", href: "/gateway", icon: Terminal, description: "TCP/HTTP ingestion, CRC & status" },
      { label: "GPS Simulator (Dev)", href: "/simulator", icon: Terminal, description: "Synthetic dev/QA packet emitter" },
      { label: "Shipments & ePOD", href: "/shipments", icon: FileCheck2, description: "Deliveries & customer portal" },
    ],
  },
  {
    id: "fuel",
    label: "Fuel Management",
    href: "/fuel",
    icon: Fuel,
    group: "operations",
    badge: "Ref",
    children: [
      { label: "Fuel Dashboard", href: "/fuel", icon: LayoutDashboard, description: "KPIs, spend & recent refills" },
      { label: "Fuel Records", href: "/fuel/records", icon: Receipt, description: "Full ledger, edit, void & export" },
      { label: "Refuelling", href: "/fuel/refuelling", icon: Droplets, description: "Tank fills, receipts & dup check" },
      { label: "Fuel Consumption", href: "/fuel/consumption", icon: Activity, description: "Sensor vs estimated usage" },
      { label: "Fuel Sensor Readings", href: "/fuel/sensors", icon: Gauge, description: "Raw sensor health & calibration" },
      { label: "Fuel Adjustment", href: "/fuel/adjustments", icon: SlidersHorizontal, description: "Corrections & approval workflow" },
      { label: "Fuel Trend", href: "/fuel/trends", icon: TrendingUp, description: "Daily, weekly & monthly trends" },
      { label: "Fuel Economy", href: "/fuel/economy", icon: BarChart3, description: "km/L, L/100km & cost/km" },
      { label: "Fuel Alerts", href: "/fuel/alerts", icon: AlertTriangle, description: "Potential fuel anomalies" },
      { label: "Fuel Reports", href: "/fuel/reports", icon: FileText, description: "6 reports & CSV/XLSX/PDF export" },
      { label: "Fuel Cards Recon.", href: "/fuel-cards", icon: CreditCard, description: "Ampol, BP, Caltex & variance" },
    ],
  },
  {
    id: "drivers-safety",
    label: "Drivers & Safety",
    href: "/drivers",
    icon: Users,
    group: "operations",
    children: [
      { label: "Drivers", href: "/drivers", icon: Users, description: "Directory & assignments" },
      { label: "E-Log (NHVR)", href: "/elog", icon: ClipboardCheck, description: "Fatigue cycles & violations" },
      { label: "DVIR (HVNL)", href: "/dvir", icon: FileCheck2, description: "Pre/post-trip inspections" },
      { label: "AI Video Safety", href: "/video-telematics", icon: Activity, description: "Dashcams, AI events & coaching" },
      { label: "Driver Coaching", href: "/coaching", icon: Users, description: "Programs, tracks & feedback" },
      { label: "ELD & IFTA (US)", href: "/eld-logs", icon: ClipboardCheck, description: "FMCSA HOS & fuel tax" },
      { label: "Fleet Compliance", href: "/compliance", icon: ShieldCheck, description: "Rego, insurance & 30/60/90d alerts" },
      { label: "Documents", href: "/documents", icon: FileText, description: "Expiry & compliance records" },
      { label: "Video Telematics", href: "/video", icon: Activity, description: "Dashcam events & HLS review" },
    ],
  },
  {
    id: "alerts",
    label: "Alerts & Control",
    href: "/alerts",
    icon: Bell,
    group: "operations",
    children: [
      { label: "Alerts & SOS", href: "/alerts", icon: ShieldAlert, description: "High/Med/Low triage & rules" },
      { label: "Device Commands", href: "/commands", icon: Terminal, description: "Immobilizer & e-lock console" },
    ],
  },
  {
    id: "ev-devices",
    label: "Telemetry & Maint.",
    href: "/bms",
    icon: BatteryCharging,
    group: "operations",
    children: [
      { label: "EV BMS", href: "/bms", icon: BatteryCharging, description: "SOC/SOH, cells & thermal probes" },
      { label: "OBD Diagnostics", href: "/obd", icon: Gauge, description: "RPM, engine temp & DTC codes" },
      { label: "Temperature", href: "/temperature", icon: Activity, description: "Cold-chain multi-probe monitor" },
      { label: "AI Maintenance", href: "/maintenance", icon: Wrench, description: "Heuristic v1 service predictions" },
      { label: "Work Orders", href: "/work-orders", icon: Wrench, description: "Workshop Kanban & approvals" },
      { label: "Parts & POs", href: "/parts-inventory", icon: Wrench, description: "Stock levels & reorder alerts" },
      { label: "Assets & BLE", href: "/assets", icon: Cpu, description: "Trailers, tools & beacons" },
      { label: "Tyre Management", href: "/tyres", icon: Gauge, description: "Inventory, TPMS pressure & heat" },
      { label: "Yard Management", href: "/yard-management", icon: MapPin, description: "Depots, spots & EV bays" },
      { label: "Technicians", href: "/technicians", icon: Users, description: "Installers, tasks & leave" },
      { label: "Parts Inventory", href: "/parts", icon: Wrench, description: "SKUs, pricing & stock levels" },
      { label: "Vendors", href: "/vendors", icon: Users, description: "Hardware & workshop suppliers" },
    ],
  },
  {
    id: "reports",
    label: "Reports & Analytics",
    href: "/reports",
    icon: FileText,
    group: "analytics",
    children: [
      { label: "Standard Reports", href: "/reports", icon: FileText, description: "17 categories & scheduled digests" },
      { label: "Charts Wall", href: "/charts", icon: BarChart3, description: "16 fleet telemetry charts" },
      { label: "Fleet Intelligence", href: "/analytics", icon: TrendingUp, description: "Health score, fuel theft & cost/km" },
      { label: "Carbon & ESG", href: "/sustainability", icon: TrendingUp, description: "Scope 1/2 CO₂ & targets" },
      { label: "Report Builder", href: "/custom-reports", icon: SlidersHorizontal, description: "Custom widget templates" },
      { label: "Cloud Download", href: "/cloud-download", icon: CloudDownload, description: "Async background export queue" },
    ],
  },
  {
    id: "business",
    label: "Finance & Support",
    href: "/invoices",
    icon: CreditCard,
    group: "platform",
    children: [
      { label: "Expenses", href: "/expenses", icon: Receipt, description: "Cost analytics & approvals" },
      { label: "Billing & Invoices", href: "/invoices", icon: CreditCard, description: "GST 10% invoices & plans" },
      { label: "CRM Tickets", href: "/crm", icon: LifeBuoy, description: "Open/closed support queue" },
      { label: "Integrations", href: "/integrations", icon: Cpu, description: "Fuel cards, tolls, Xero & Zapier" },
      { label: "Developer Portal", href: "/developer", icon: Cpu, description: "OpenAPI 3.1, keys & webhooks" },
      { label: "Help & Support", href: "/help", icon: LifeBuoy, description: "Knowledge base, FAQ & status" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    href: "/settings/general",
    icon: Settings,
    group: "platform",
    children: [
      { label: "General", href: "/settings/general", icon: Users, description: "Users, objects, alert rules & drivers" },
      { label: "Master", href: "/settings/master", icon: Settings, description: "Announcements, reminders & rules" },
      { label: "Geofences", href: "/settings/geofences", icon: MapPin, description: "Hub polygons & radii" },
      { label: "Technical", href: "/settings/technical", icon: Wrench, description: "Technicians, tasks, parts & vendors" },
      { label: "Billing Config", href: "/settings/billing", icon: CreditCard, description: "Tariffs & subscriptions" },
      { label: "Bulk Actions", href: "/settings/bulk", icon: FileText, description: "CSV vehicle import" },
      { label: "API Keys", href: "/settings/developer", icon: Cpu, description: "Developer keys & audit logs" },
      { label: "Security & 2FA", href: "/security", icon: ShieldCheck, description: "TOTP MFA, sessions & IP allowlist" },
      { label: "Audit Logs", href: "/audit-logs", icon: FileText, description: "7-yr AU audit log & CSV export" },
      { label: "Profile & AU", href: "/settings/profile", icon: ShieldCheck, description: "White-label, ABN & theme" },
      { label: "Terms & Privacy", href: "/terms", icon: Scale, description: "AU Privacy Act & legal terms" },
    ],
  },
  {
    id: "admin",
    label: "Super Admin",
    href: "/admin",
    icon: ShieldCheck,
    group: "platform",
    roles: ["SUPER_ADMIN", "OWNER", "ADMIN"],
    children: [
      { label: "Platform Overview", href: "/admin", icon: ShieldCheck, description: "Tenants, MRR & device health" },
      { label: "Resellers", href: "/admin/resellers", icon: Users, description: "Partner hierarchy & isolation" },
    ],
  },
];

export const BACKOFFICE_NAVIGATION_MODULES: NavModule[] = [
  { id: "bo-dashboard", label: "Dashboard", href: "/admin", icon: LayoutDashboard, group: "command" },
  { id: "bo-vehicles", label: "Vehicles", href: "/admin/vehicles", icon: Cpu, group: "operations" },
  {
    id: "bo-devices",
    label: "Devices",
    href: "/admin/devices",
    icon: Terminal,
    group: "operations",
    children: [
      { label: "All Devices", href: "/admin/devices", icon: Cpu, description: "Cross-tenant GPS inventory" },
      { label: "Device Type Mapping", href: "/devices/mapping", icon: Terminal, description: "Protocol & decoder map" },
      { label: "Compatibility Catalog", href: "/device-compatibility", icon: FileText, description: "Source device specs" },
      { label: "GPS Gateway", href: "/gateway", icon: Activity, description: "TCP/HTTP ingestion & outbox" },
    ],
  },
  { id: "bo-troubleshoot", label: "Troubleshoot", href: "/troubleshooting", icon: Wrench, group: "operations" },
  { id: "bo-subscriptions", label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard, group: "analytics" },
  { id: "bo-support", label: "Support", href: "/admin/tickets", icon: LifeBuoy, group: "analytics" },
  { id: "bo-customers", label: "Manage Customers", href: "/admin/customers", icon: Users, group: "platform" },
  { id: "bo-users", label: "Manage Users", href: "/admin/users", icon: ShieldCheck, group: "platform" },
  { id: "bo-partners", label: "Partners", href: "/admin/resellers", icon: TrendingUp, group: "platform" },
  { id: "bo-logs", label: "Logs", href: "/admin/logs", icon: FileText, group: "platform" },
];

export const FUEL_SUBMODULES =
  NAVIGATION_MODULES.find((m) => m.id === "fuel")?.children ?? [];

export const NAV_GROUPS: Array<{ id: NavModule["group"]; label: string }> = [
  { id: "command", label: "Command" },
  { id: "operations", label: "Operations" },
  { id: "analytics", label: "Analytics" },
  { id: "platform", label: "Platform & Admin" },
];

export const CUSTOMER_SIMPLE_MODULES: NavModule[] = [
  { id: "cs-dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, group: "command" },
  { id: "cs-tracking", label: "Live Tracking", href: "/tracking", icon: MapPin, group: "command", badge: "Live" },
  {
    id: "cs-reports",
    label: "Reports",
    href: "/reports",
    icon: FileText,
    group: "analytics",
    children: [
      { label: "Fuel Reports", href: "/fuel/reports", icon: Fuel, description: "Consumption & economy" },
      { label: "Sensor & Standard", href: "/reports", icon: FileText, description: "Work-hour & sensor reports" },
      { label: "Trip History", href: "/playback", icon: Activity, description: "Route playback & stops" },
    ],
  },
  { id: "cs-alerts", label: "Alerts", href: "/alerts", icon: Bell, group: "operations" },
  { id: "cs-profile", label: "Profile", href: "/settings/profile", icon: ShieldCheck, group: "platform" },
];

export type StoredViewMode = "FULL" | "CUSTOMER_SIMPLE";

export function subscribeViewMode(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener("fleetpulse:viewmode", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("fleetpulse:viewmode", callback);
  };
}

export function getViewModeSnapshot(): StoredViewMode | null {
  if (typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem("fleetpulse_view_mode");
    return val === "FULL" || val === "CUSTOMER_SIMPLE" ? val : null;
  } catch {
    return null;
  }
}

export function getViewModeServerSnapshot(): StoredViewMode | null {
  return null;
}

export function getVisibleNavigationModules(role?: string | null, viewMode?: StoredViewMode | null): NavModule[] {
  const normalized = role?.toUpperCase() as NavRole | undefined;
  const effectiveSimple =
    viewMode === "CUSTOMER_SIMPLE" ||
    (!viewMode && normalized !== undefined && ["DISPATCHER", "CUSTOMER", "DRIVER"].includes(normalized));
  if (effectiveSimple) {
    return CUSTOMER_SIMPLE_MODULES;
  }
  return NAVIGATION_MODULES.filter((mod) => {
    if (!mod.roles || !normalized) return true;
    return mod.roles.includes(normalized);
  }).map((mod) => ({
    ...mod,
    children: mod.children?.filter((child) => {
      if (!child.roles || !normalized) return true;
      return child.roles.includes(normalized);
    }),
  }));
}

export function subscribeStoredUserRole(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

export function getStoredUserRoleSnapshot(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("fleetpulse_user");
    if (!raw) return null;
    return (JSON.parse(raw) as { role?: string }).role ?? null;
  } catch {
    return null;
  }
}

export function getStoredUserRoleServerSnapshot(): string | null {
  return null;
}

export function getFlattenedNavigationItems(role?: string | null) {
  const mods = getVisibleNavigationModules(role);
  const seen = new Set<string>();
  const items: Array<{ label: string; href: string; group: string; description?: string }> = [];
  for (const mod of mods) {
    if (!seen.has(mod.href)) {
      seen.add(mod.href);
      items.push({ label: mod.label, href: mod.href, group: mod.group.toUpperCase() });
    }
    for (const child of mod.children ?? []) {
      if (!seen.has(child.href)) {
        seen.add(child.href);
        items.push({
          label: `${mod.label} — ${child.label}`,
          href: child.href,
          group: mod.label,
          description: child.description,
        });
      }
    }
  }
  return items;
}
