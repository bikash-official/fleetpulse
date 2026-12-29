import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BatteryCharging,
  BellRing,
  BookMarked,
  ClipboardCheck,
  CloudDownload,
  Cpu,
  CreditCard,
  Crown,
  Droplets,
  FileCheck2,
  FileText,
  Fuel,
  Gauge,
  Grid2x2,
  Hexagon,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Map as MapIcon,
  MapPin,
  PlayCircle,
  Receipt,
  Route,
  Scale,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  Waypoints,
  Wrench,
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
  /** Optional submenu heading used to group secondary items (e.g. "Admin Tools"). */
  section?: string;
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
 * Consolidated to 6 core operational items + More + Settings (8 top-level items total).
 * Admin Tools (Device Integration, Back Office, Server Gateway) live at the bottom of Settings
 * and are strictly hidden from Customer roles (OWNER / MANAGER / DRIVER).
 *
 * Strict icon & color map:
 * - Dashboard / Map / Location: Blue (`text-blue-500` / rail `text-blue-400`), `Map` for Live Map
 * - Vehicles: Slate (`text-slate-600` / rail `text-slate-200`), `Truck`
 * - Alerts / Security: Red (`text-red-500` / rail `text-red-400`), `BellRing`
 * - Reports / Analytics: Indigo (`text-indigo-500` / rail `text-indigo-400`), `BarChart3`
 * - Maintenance / Tools: Amber (`text-amber-500` / rail `text-amber-400`), `Wrench`
 * - Fuel / Finance: Emerald (`text-emerald-500` / rail `text-emerald-400`), `Fuel` / `CreditCard`
 * - Settings: Slate (`text-slate-500` / rail `text-slate-300`), `Settings`
 */
export const NAVIGATION_MODULES: NavModule[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    iconColor: "text-blue-500",
    railIconColor: "text-blue-400",
    group: "command",
  },
  {
    id: "tracking",
    label: "Live Map",
    href: "/tracking",
    icon: MapIcon,
    iconColor: "text-blue-500",
    railIconColor: "text-blue-400",
    group: "command",
    badge: "Live",
    children: [
      { label: "Live Map", href: "/tracking", icon: MapIcon, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "See every vehicle right now" },
      { label: "Trip Replay", href: "/playback", icon: PlayCircle, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Replay past routes and stops" },
      { label: "Trips", href: "/trips", icon: Route, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Completed and active trips" },
      { label: "Route Planner", href: "/routes", icon: Waypoints, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Plan stops and corridors" },
      { label: "Saved Places", href: "/addresses", icon: BookMarked, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Depots, ports, and sites" },
      { label: "Geofences", href: "/geofences", icon: Hexagon, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Boundary zones and alerts" },
    ],
  },
  {
    id: "vehicles",
    label: "Vehicles",
    href: "/vehicles",
    icon: Truck,
    iconColor: "text-slate-600",
    railIconColor: "text-slate-200",
    group: "operations",
    children: [
      { label: "All Vehicles", href: "/vehicles", icon: Truck, iconColor: "text-slate-600", railIconColor: "text-slate-200", description: "View and manage your fleet" },
      { label: "Vehicle Groups", href: "/vehicle-groups", icon: Truck, iconColor: "text-slate-600", railIconColor: "text-slate-200", description: "Organize vehicles into teams" },
      { label: "Deliveries", href: "/shipments", icon: FileCheck2, iconColor: "text-slate-600", railIconColor: "text-slate-200", description: "Shipments and proof of delivery" },
      { label: "Add Tracker", href: "/pair-device", icon: Link2, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Link a GPS tracker to a vehicle", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Tracker Setup", href: "/onboarding", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Guided setup and printable card", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Trackers", href: "/devices", icon: Cpu, iconColor: "text-slate-600", railIconColor: "text-slate-300", description: "IMEI list and bulk import", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Tracker Status", href: "/device-health", icon: Activity, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Online, offline, and faulty units", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Installations", href: "/installations", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Installer schedule and sign-off", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "SIM Cards", href: "/sim-cards", icon: CreditCard, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Carriers, APN, and usage alerts", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "SIM Usage", href: "/sim-management", icon: BarChart3, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Data usage and billing history", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Carrier Info", href: "/sim", icon: ShieldCheck, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Consent and network lookup", section: "Trackers & SIMs", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
    ],
  },
  {
    id: "alerts",
    label: "Alerts",
    href: "/alerts",
    icon: BellRing,
    iconColor: "text-red-500",
    railIconColor: "text-red-400",
    group: "operations",
    children: [
      { label: "Alerts & SOS", href: "/alerts", icon: BellRing, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Active warnings and rules" },
      { label: "Remote Commands", href: "/commands", icon: Terminal, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Immobilizer and e-lock controls", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    href: "/reports",
    icon: BarChart3,
    iconColor: "text-indigo-500",
    railIconColor: "text-indigo-400",
    group: "analytics",
    children: [
      { label: "Standard Reports", href: "/reports", icon: FileText, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Ready-made fleet reports" },
      { label: "Charts", href: "/charts", icon: BarChart3, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Visual trends across your fleet" },
      { label: "Fleet Insights", href: "/analytics", icon: TrendingUp, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Health score and cost per km" },
      { label: "Fuel Reports", href: "/fuel/reports", icon: Fuel, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Fuel spend and economy exports" },
      { label: "Carbon & ESG", href: "/sustainability", icon: TrendingUp, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Emissions summary and targets" },
      { label: "Report Builder", href: "/custom-reports", icon: SlidersHorizontal, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Save custom report layouts" },
      { label: "Downloads", href: "/cloud-download", icon: CloudDownload, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Ready-to-save export files" },
    ],
  },
  {
    id: "maintenance",
    label: "Maintenance",
    href: "/maintenance",
    icon: Wrench,
    iconColor: "text-amber-500",
    railIconColor: "text-amber-400",
    group: "operations",
    children: [
      { label: "Service Planner", href: "/maintenance", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Upcoming service reminders" },
      { label: "Work Orders", href: "/work-orders", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Workshop jobs and approvals" },
      { label: "Parts & Orders", href: "/parts-inventory", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Stock levels and low alerts" },
      { label: "Parts List", href: "/parts", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "SKUs, prices, and stock" },
      { label: "Tyres", href: "/tyres", icon: Gauge, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Pressure, heat, and wear" },
      { label: "Technicians", href: "/technicians", icon: Users, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Mechanics and job schedule" },
      { label: "Suppliers", href: "/vendors", icon: Users, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Parts and workshop vendors" },
      { label: "EV Battery", href: "/bms", icon: BatteryCharging, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Charge level and battery health", section: "Vehicle Data" },
      { label: "Engine Check", href: "/obd", icon: Gauge, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "RPM, temp, and fault codes", section: "Vehicle Data" },
      { label: "Temperature", href: "/temperature", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Cold-chain probe readings", section: "Vehicle Data" },
      { label: "Assets & Tags", href: "/assets", icon: Cpu, iconColor: "text-slate-600", railIconColor: "text-slate-300", description: "Trailers, tools, and beacons", section: "Vehicle Data" },
      { label: "Depots & Yards", href: "/yard-management", icon: MapPin, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Parking spots and EV bays", section: "Vehicle Data" },
    ],
  },
  {
    id: "more",
    label: "More",
    href: "/fuel",
    icon: Grid2x2,
    iconColor: "text-emerald-500",
    railIconColor: "text-emerald-400",
    group: "operations",
    children: [
      { label: "Fuel Overview", href: "/fuel", icon: Fuel, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Spend summary and refills", section: "Fuel" },
      { label: "Fuel Records", href: "/fuel/records", icon: Receipt, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Full fuel ledger and exports", section: "Fuel" },
      { label: "Refuelling", href: "/fuel/refuelling", icon: Droplets, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Log fills and receipts", section: "Fuel" },
      { label: "Fuel Usage", href: "/fuel/consumption", icon: Activity, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Actual vs expected usage", section: "Fuel" },
      { label: "Fuel Sensors", href: "/fuel/sensors", icon: Gauge, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Sensor status and calibration", section: "Fuel" },
      { label: "Fuel Adjustments", href: "/fuel/adjustments", icon: SlidersHorizontal, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Corrections and approvals", section: "Fuel" },
      { label: "Fuel Trends", href: "/fuel/trends", icon: TrendingUp, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Daily and monthly trends", section: "Fuel" },
      { label: "Fuel Economy", href: "/fuel/economy", icon: BarChart3, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "km/L, L/100km, and cost/km", section: "Fuel" },
      { label: "Fuel Alerts", href: "/fuel/alerts", icon: BellRing, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Unusual fuel changes", section: "Fuel" },
      { label: "Fuel Cards", href: "/fuel-cards", icon: CreditCard, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Card matching and variances", section: "Fuel" },
      { label: "Drivers", href: "/drivers", icon: Users, iconColor: "text-slate-600", railIconColor: "text-slate-200", description: "Driver list and assignments", section: "Drivers & Safety" },
      { label: "Work Diaries", href: "/elog", icon: ClipboardCheck, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "NHVR rest and drive hours", section: "Drivers & Safety" },
      { label: "Vehicle Checks", href: "/dvir", icon: FileCheck2, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Pre- and post-trip checklists", section: "Drivers & Safety" },
      { label: "Dashcams", href: "/video-telematics", icon: Activity, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Camera events and coaching", section: "Drivers & Safety" },
      { label: "Video Clips", href: "/video", icon: Activity, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Saved dashcam clips", section: "Drivers & Safety" },
      { label: "Driver Coaching", href: "/coaching", icon: Users, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Feedback and safety plans", section: "Drivers & Safety" },
      { label: "US Drive Logs", href: "/eld-logs", icon: ClipboardCheck, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "ELD & IFTA compliance", section: "Drivers & Safety" },
      { label: "Compliance", href: "/compliance", icon: ShieldCheck, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Rego, insurance, and renewals", section: "Drivers & Safety" },
      { label: "Documents", href: "/documents", icon: FileText, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Saved records and expiries", section: "Drivers & Safety" },
      { label: "Expenses", href: "/expenses", icon: Receipt, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Track and approve costs", section: "Finance & Support" },
      { label: "Billing & Invoices", href: "/invoices", icon: CreditCard, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Plans and GST invoices", section: "Finance & Support" },
      { label: "Support Tickets", href: "/crm", icon: LifeBuoy, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Track customer help requests", section: "Finance & Support" },
      { label: "Connected Apps", href: "/integrations", icon: Cpu, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Fuel cards, tolls, and Xero", section: "Finance & Support" },
      { label: "Help", href: "/help", icon: LifeBuoy, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Guides, FAQ, and system status", section: "Finance & Support" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    href: "/settings/general",
    icon: Settings,
    iconColor: "text-slate-500",
    railIconColor: "text-slate-300",
    group: "platform",
    children: [
      { label: "General", href: "/settings/general", icon: Users, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Users, alert rules, and drivers" },
      { label: "Company Rules", href: "/settings/master", icon: Settings, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Announcements and reminders" },
      { label: "Geofences", href: "/settings/geofences", icon: MapPin, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Hub boundaries and radii" },
      { label: "Workshop Setup", href: "/settings/technical", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Technicians, parts, and vendors" },
      { label: "Billing Settings", href: "/settings/billing", icon: CreditCard, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Plans and billing options", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Bulk Import", href: "/settings/bulk", icon: FileText, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Import vehicles by CSV", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "API Keys", href: "/settings/developer", icon: Cpu, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Keys and activity history", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Developer Portal", href: "/developer", icon: Terminal, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Docs, keys, and webhooks", roles: ["SUPER_ADMIN", "RESELLER", "OWNER"] },
      { label: "Security & 2FA", href: "/security", icon: ShieldCheck, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Sign-in safety and sessions" },
      { label: "Activity Log", href: "/audit-logs", icon: FileText, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "7-year change history" },
      { label: "Profile & Branding", href: "/settings/profile", icon: ShieldCheck, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Logo, ABN, and theme" },
      { label: "Terms & Privacy", href: "/terms", icon: Scale, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Privacy policy and terms" },
      // Admin Tools — pinned to the bottom of Settings for platform staff ONLY
      { label: "Back Office", href: "/admin", icon: Crown, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Customers, plans, and health", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Create Customer", href: "/admin/customers?create=1", icon: UserPlus, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Create a customer login and workspace", section: "Admin Tools", roles: ["SUPER_ADMIN"] },
      { label: "Device Integration", href: "/settings/device-integration", icon: Cpu, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Models, protocols, and ports", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Device Library", href: "/device-compatibility", icon: Cpu, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Supported tracker library", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Device Type Map", href: "/devices/mapping", icon: Link2, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Brand to protocol decoder map", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Tracker Diagnostics", href: "/troubleshooting", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Step-by-step connection checks", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Server Gateway", href: "/gateway", icon: Terminal, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Live server port activity", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Partners", href: "/admin/resellers", icon: Users, iconColor: "text-amber-500", railIconColor: "text-amber-400", description: "Reseller accounts", section: "Admin Tools", roles: ["SUPER_ADMIN", "RESELLER"] },
      { label: "Test Simulator", href: "/simulator", icon: AlertTriangle, iconColor: "text-red-500", railIconColor: "text-red-400", description: "Send test tracker data", section: "Admin Tools", roles: ["SUPER_ADMIN"] },
    ],
  },
];

export const BACKOFFICE_NAVIGATION_MODULES: NavModule[] = [
  { id: "bo-dashboard", label: "Overview", href: "/admin", icon: Crown, iconColor: "text-amber-500", railIconColor: "text-amber-400", group: "command" },
  { id: "bo-vehicles", label: "Vehicles", href: "/admin/vehicles", icon: Truck, iconColor: "text-slate-600", railIconColor: "text-slate-200", group: "operations" },
  {
    id: "bo-devices",
    label: "Trackers",
    href: "/admin/devices",
    icon: Terminal,
    iconColor: "text-blue-500",
    railIconColor: "text-blue-400",
    group: "operations",
    children: [
      { label: "All Trackers", href: "/admin/devices", icon: Cpu, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "All customer GPS trackers" },
      { label: "Device Type Map", href: "/devices/mapping", icon: Link2, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Brand to protocol decoder map" },
      { label: "Device Library", href: "/device-compatibility", icon: FileText, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Supported tracker library" },
      { label: "Server Gateway", href: "/gateway", icon: Activity, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", description: "Live server port activity" },
    ],
  },
  { id: "bo-troubleshoot", label: "Diagnostics", href: "/troubleshooting", icon: Wrench, iconColor: "text-amber-500", railIconColor: "text-amber-400", group: "operations" },
  { id: "bo-subscriptions", label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", group: "analytics" },
  { id: "bo-support", label: "Support", href: "/admin/tickets", icon: LifeBuoy, iconColor: "text-blue-500", railIconColor: "text-blue-400", group: "analytics" },
  { id: "bo-customers", label: "Customers", href: "/admin/customers", icon: Users, iconColor: "text-amber-500", railIconColor: "text-amber-400", group: "platform" },
  { id: "bo-users", label: "Users", href: "/admin/users", icon: ShieldCheck, iconColor: "text-red-500", railIconColor: "text-red-400", group: "platform" },
  { id: "bo-partners", label: "Partners", href: "/admin/resellers", icon: TrendingUp, iconColor: "text-emerald-500", railIconColor: "text-emerald-400", group: "platform" },
  { id: "bo-logs", label: "Logs", href: "/admin/logs", icon: FileText, iconColor: "text-slate-500", railIconColor: "text-slate-300", group: "platform" },
];

export const FUEL_SUBMODULES =
  NAVIGATION_MODULES.find((m) => m.id === "more")?.children?.filter((c) => c.section === "Fuel") ?? [];

export const NAV_GROUPS: Array<{ id: NavModule["group"]; label: string }> = [
  { id: "command", label: "Command" },
  { id: "operations", label: "Operations" },
  { id: "analytics", label: "Analytics" },
  { id: "platform", label: "Settings" },
];

/**
 * Simple 5-item navigation for Customers (OWNER, MANAGER, DRIVER, and View As Customer).
 * Zero Admin Tools, zero Device Integration, zero raw technical ports or protocol labels.
 */
export const CUSTOMER_SIMPLE_MODULES: NavModule[] = [
  { id: "cs-dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, iconColor: "text-blue-500", railIconColor: "text-blue-400", group: "command" },
  { id: "cs-tracking", label: "Live Map", href: "/tracking", icon: MapIcon, iconColor: "text-blue-500", railIconColor: "text-blue-400", group: "command", badge: "Live" },
  { id: "cs-vehicles", label: "Vehicles", href: "/vehicles", icon: Truck, iconColor: "text-slate-600", railIconColor: "text-slate-200", group: "operations" },
  { id: "cs-alerts", label: "Alerts", href: "/alerts", icon: BellRing, iconColor: "text-red-500", railIconColor: "text-red-400", group: "operations" },
  {
    id: "cs-settings",
    label: "Settings",
    href: "/settings/profile",
    icon: Settings,
    iconColor: "text-slate-500",
    railIconColor: "text-slate-300",
    group: "platform",
    children: [
      { label: "Profile & Branding", href: "/settings/profile", icon: ShieldCheck, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Company details and theme" },
      { label: "General", href: "/settings/general", icon: Users, iconColor: "text-slate-500", railIconColor: "text-slate-300", description: "Team members and preferences" },
      { label: "Trip Replay", href: "/playback", icon: MapIcon, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Review past routes and stops" },
      { label: "Reports", href: "/reports", icon: BarChart3, iconColor: "text-indigo-500", railIconColor: "text-indigo-400", description: "Fuel and activity summaries" },
      { label: "Help", href: "/help", icon: LifeBuoy, iconColor: "text-blue-500", railIconColor: "text-blue-400", description: "Guides and support" },
    ],
  },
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
  const isCustomerView =
    viewMode === "CUSTOMER_SIMPLE" ||
    viewAsCustomer ||
    (effectiveRole !== undefined && !["SUPER_ADMIN", "RESELLER"].includes(effectiveRole));

  if (isCustomerView) {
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
          group: child.section ?? mod.label,
          description: child.description,
        });
      }
    }
  }
  return items;
}
