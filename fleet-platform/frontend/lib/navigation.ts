import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  BatteryCharging,
  ClipboardCheck,
  CloudDownload,
  Cpu,
  CreditCard,
  Crown,
  FileCheck2,
  FileText,
  Fuel,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  MapPin,
  Map as MapIcon,
  Scale,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TrendingUp,
  Truck,
  Users,
  Wrench,
  AlertTriangle,
  Gauge,
  Droplets,
  SlidersHorizontal,
  Receipt,
} from "lucide-react";

import { getEffectiveRole, normalizeRole, type CanonicalRole } from "./roles";

export type NavRole = CanonicalRole;

export interface NavSubItem {
  label: string;
  href: string;
  icon: LucideIcon;
  iconColor?: string;
  railIconColor?: string;
  description?: string;
  badge?: string;
  roles?: NavRole[];
}

export interface NavModule {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  iconColor?: string;
  railIconColor?: string;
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
    iconColor: "text-blue-600",
    railIconColor: "text-sky-400",
    group: "command",
  },
  {
    id: "tracking",
    label: "Live Tracking",
    href: "/tracking",
    icon: MapPin,
    iconColor: "text-blue-500",
    railIconColor: "text-blue-400",
    group: "command",
    badge: "Live",
    children: [
      { label: "Live Map", href: "/tracking", icon: MapIcon, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Real-time clustered fleet map" },
      { label: "Trip Playback", href: "/playback", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-sky-400", description: "Historical route replay & stops" },
      { label: "Trips", href: "/trips", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-sky-400", description: "Planned, completed & inferred trips" },
      { label: "Route Optimizer", href: "/routes", icon: MapPin, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Planned corridors & stop order" },
      { label: "Address Book", href: "/addresses", icon: MapPin, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Depots, ports & customer sites" },
      { label: "Geofences", href: "/geofences", icon: ShieldCheck, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Circle & polygon hubs & events" },
    ],
  },
  {
    id: "vehicles",
    label: "Vehicles & Assets",
    href: "/vehicles",
    icon: Truck,
    iconColor: "text-slate-700",
    railIconColor: "text-slate-200",
    group: "operations",
    children: [
      { label: "All Vehicles", href: "/vehicles", icon: Cpu, description: "18-column workspace grid & tabs" },
      { label: "Pair Device", href: "/pair-device", icon: Link2, iconColor: "text-emerald-600", railIconColor: "text-emerald-400", description: "Guided GPS tracker pairing", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Vehicle Groups", href: "/vehicle-groups", icon: Cpu, description: "Color-tagged groups & members" },
      { label: "Device Onboarding", href: "/onboarding", icon: Activity, description: "8-step GPS tracker wizard & QR PDF", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Device Inventory", href: "/devices", icon: Cpu, description: "IMEI, model, SIM & bulk CSV", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "SIM Cards", href: "/sim-cards", icon: Activity, description: "AU carriers, APN & >80% alerts", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "SIM Management", href: "/sim-management", icon: Activity, description: "Lifecycle, usage chart & CSV", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Installations Kanban", href: "/installations", icon: Wrench, description: "Field installer workflow & sign-off", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "SIM & Carriers", href: "/sim", icon: Activity, description: "Consent gates & approx locate", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Device Health", href: "/device-health", icon: Cpu, description: "Online, offline & faulty trackers", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Device Type Mapping", href: "/devices/mapping", icon: Cpu, description: "Manufacturer → Protocol → Decoder", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Troubleshooting", href: "/troubleshooting", icon: Wrench, description: "5-step diagnostics & CSV analyzer", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Compatibility Catalog", href: "/device-compatibility", icon: Cpu, description: "Supported trackers & SMS configs", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "GPS Gateway", href: "/gateway", icon: Terminal, description: "TCP/HTTP ingestion, CRC & status", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "GPS Simulator (Dev)", href: "/simulator", icon: Terminal, description: "Synthetic dev/QA packet emitter", roles: ["SUPER_ADMIN"] },
      { label: "Shipments & ePOD", href: "/shipments", icon: FileCheck2, description: "Deliveries & customer portal" },
    ],
  },
  {
    id: "fuel",
    label: "Fuel Management",
    href: "/fuel",
    icon: Fuel,
    iconColor: "text-emerald-500",
    railIconColor: "text-emerald-400",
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
    iconColor: "text-emerald-600",
    railIconColor: "text-teal-400",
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
    icon: ShieldAlert,
    iconColor: "text-red-500",
    railIconColor: "text-red-400",
    group: "operations",
    children: [
      { label: "Alerts & SOS", href: "/alerts", icon: ShieldAlert, iconColor: "text-red-500", railIconColor: "text-red-400", description: "High/Med/Low triage & rules" },
      { label: "Device Commands", href: "/commands", icon: Terminal, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Immobilizer & e-lock console" },
    ],
  },
  {
    id: "ev-devices",
    label: "Telemetry & Maint.",
    href: "/bms",
    icon: Wrench,
    iconColor: "text-amber-500",
    railIconColor: "text-amber-400",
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
    icon: BarChart3,
    iconColor: "text-indigo-500",
    railIconColor: "text-indigo-400",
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
    iconColor: "text-indigo-500",
    railIconColor: "text-indigo-300",
    group: "platform",
    children: [
      { label: "Expenses", href: "/expenses", icon: Receipt, description: "Cost analytics & approvals" },
      { label: "Billing & Invoices", href: "/invoices", icon: CreditCard, description: "GST 10% invoices & plans" },
      { label: "CRM Tickets", href: "/crm", icon: LifeBuoy, description: "Open/closed support queue" },
      { label: "Integrations", href: "/integrations", icon: Cpu, description: "Fuel cards, tolls, Xero & Zapier" },
      { label: "Developer Portal", href: "/developer", icon: Cpu, description: "OpenAPI 3.1, keys & webhooks", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Help & Support", href: "/help", icon: LifeBuoy, description: "Knowledge base, FAQ & status" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    href: "/settings/general",
    icon: Settings,
    iconColor: "text-slate-400",
    railIconColor: "text-slate-300",
    group: "platform",
    children: [
      { label: "General", href: "/settings/general", icon: Users, description: "Users, objects, alert rules & drivers" },
      { label: "Master", href: "/settings/master", icon: Settings, description: "Announcements, reminders & rules" },
      { label: "Geofences", href: "/settings/geofences", icon: MapPin, description: "Hub polygons & radii" },
      { label: "Technical", href: "/settings/technical", icon: Wrench, description: "Technicians, tasks, parts & vendors" },
      { label: "Billing Config", href: "/settings/billing", icon: CreditCard, description: "Tariffs & subscriptions" },
      { label: "Bulk Actions", href: "/settings/bulk", icon: FileText, description: "CSV vehicle import" },
      { label: "API Keys", href: "/settings/developer", icon: Cpu, description: "Developer keys & audit logs" },
      { label: "Device Integration", href: "/settings/device-integration", icon: Cpu, description: "Protocols, models & endpoints", roles: ["SUPER_ADMIN", "RESELLER"] },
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
    icon: Crown,
    iconColor: "text-yellow-500",
    railIconColor: "text-yellow-400",
    group: "platform",
    roles: ["SUPER_ADMIN", "RESELLER"],
    children: [
      { label: "Platform Overview", href: "/admin", icon: Crown, iconColor: "text-yellow-500", railIconColor: "text-yellow-400", description: "Tenants, MRR & device health", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Resellers", href: "/admin/resellers", icon: Users, iconColor: "text-yellow-500", railIconColor: "text-yellow-400", description: "Partner hierarchy & isolation", roles: ["SUPER_ADMIN", "RESELLER"] },
    ],
  },
];

export const BACKOFFICE_NAVIGATION_MODULES: NavModule[] = [
  { id: "bo-dashboard", label: "Dashboard", href: "/admin", icon: Crown, iconColor: "text-yellow-500", railIconColor: "text-yellow-400", group: "command" },
  { id: "bo-vehicles", label: "Vehicles", href: "/admin/vehicles", icon: Truck, iconColor: "text-slate-700", railIconColor: "text-slate-200", group: "operations" },
  {
    id: "bo-devices",
    label: "Devices",
    href: "/admin/devices",
    icon: Terminal,
    iconColor: "text-blue-500",
    railIconColor: "text-blue-400",
    group: "operations",
    children: [
      { label: "All Devices", href: "/admin/devices", icon: Cpu, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Cross-tenant GPS inventory" },
      { label: "Device Type Mapping", href: "/devices/mapping", icon: Terminal, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Protocol & decoder map" },
      { label: "Compatibility Catalog", href: "/device-compatibility", icon: FileText, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Source device specs" },
      { label: "GPS Gateway", href: "/gateway", icon: Activity, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "TCP/HTTP ingestion & outbox" },
    ],
  },
  { id: "bo-troubleshoot", label: "Troubleshoot", href: "/troubleshooting", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", group: "operations" },
  { id: "bo-subscriptions", label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", group: "analytics" },
  { id: "bo-support", label: "Support", href: "/admin/tickets", icon: LifeBuoy, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", group: "analytics" },
  { id: "bo-customers", label: "Manage Customers", href: "/admin/customers", icon: Users, iconColor: "text-yellow-500", railIconColor: "text-yellow-400", group: "platform" },
  { id: "bo-users", label: "Manage Users", href: "/admin/users", icon: ShieldCheck, iconColor: "text-red-500", railIconColor: "text-red-400", group: "platform" },
  { id: "bo-partners", label: "Partners", href: "/admin/resellers", icon: TrendingUp, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", group: "platform" },
  { id: "bo-logs", label: "Logs", href: "/admin/logs", icon: FileText, iconColor: "text-slate-400", railIconColor: "text-slate-300", group: "platform" },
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
  { id: "cs-dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, iconColor: "text-blue-600", railIconColor: "text-sky-400", group: "command" },
  { id: "cs-tracking", label: "Live Tracking", href: "/tracking", icon: MapPin, iconColor: "text-blue-500", railIconColor: "text-blue-400", group: "command", badge: "Live" },
  {
    id: "cs-reports",
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    iconColor: "text-indigo-500",
    railIconColor: "text-indigo-400",
    group: "analytics",
    children: [
      { label: "Fuel Reports", href: "/fuel/reports", icon: Fuel, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Consumption & economy" },
      { label: "Sensor & Standard", href: "/reports", icon: BarChart3, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Work-hour & sensor reports" },
      { label: "Trip History", href: "/playback", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Route playback & stops" },
    ],
  },
  { id: "cs-alerts", label: "Alerts", href: "/alerts", icon: ShieldAlert, iconColor: "text-red-500", railIconColor: "text-red-400", group: "operations" },
  { id: "cs-profile", label: "Profile", href: "/settings/profile", icon: Settings, iconColor: "text-slate-400", railIconColor: "text-slate-300", group: "platform" },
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

export function getVisibleNavigationModules(
  role?: string | null,
  viewMode?: StoredViewMode | null,
  viewAsCustomer = false,
): NavModule[] {
  const effectiveRole = role ? getEffectiveRole(role, viewAsCustomer) : undefined;
  const effectiveSimple =
    viewMode === "CUSTOMER_SIMPLE" ||
    (!viewMode && effectiveRole !== undefined && ["MANAGER", "DRIVER"].includes(effectiveRole));
  if (effectiveSimple) {
    return CUSTOMER_SIMPLE_MODULES;
  }
  return NAVIGATION_MODULES.filter((mod) => {
    if (!mod.roles) return true;
    if (!effectiveRole) return false;
    return mod.roles.includes(effectiveRole);
  }).map((mod) => ({
    ...mod,
    children: mod.children?.filter((child) => {
      if (!child.roles) return true;
      if (!effectiveRole) return false;
      return child.roles.includes(effectiveRole);
    }),
  }));
}

export function normalizeStoredRole(role?: string | null): NavRole | null {
  return role ? normalizeRole(role) : null;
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

export function getFlattenedNavigationItems(
  role?: string | null,
  viewMode?: StoredViewMode | null,
  viewAsCustomer = false,
) {
  const mods = getVisibleNavigationModules(role, viewMode, viewAsCustomer);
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
