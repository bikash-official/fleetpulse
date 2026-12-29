import type { LucideIcon } from "lucide-react";
import {
  Bike,
  Bus,
  BusFront,
  Car,
  CarFront,
  Container,
  HardHat,
  MapPin,
  Motorbike,
  Ship,
  TrainFront,
  Truck,
  Van,
  Zap,
} from "lucide-react";

export type VehicleTypeCode =
  | "CAR"
  | "SUV"
  | "VAN"
  | "UTE"
  | "MOTORCYCLE"
  | "BICYCLE"
  | "RIGID_TRUCK"
  | "SEMI_TRAILER"
  | "PRIME_MOVER"
  | "BUS"
  | "COACH"
  | "EXCAVATOR"
  | "BOAT"
  | "GENERATOR"
  | "UNKNOWN";

export type VehicleTypeGroup = "Light Vehicles" | "Heavy Vehicles" | "Specialized / Assets";

export interface VehicleTypeOption {
  code: VehicleTypeCode;
  label: string;
  group: VehicleTypeGroup;
  icon: LucideIcon;
  fill: string;
  stroke: string;
  note?: string;
}

/**
 * Comprehensive FleetPulse vehicle & asset type catalog using installed lucide-react icons
 * and colorful Techtonika-style map badge colors.
 * Note: `Pickup`, `Bicycle`, and `Locomotive` are unavailable in this lucide-react build,
 * so closest semantic icons (`Truck`, `Bike`, `TrainFront`) are used.
 */
export const VEHICLE_TYPES: readonly VehicleTypeOption[] = [
  // Light Vehicles
  { code: "CAR", label: "Car", group: "Light Vehicles", icon: Car, fill: "#3b82f6", stroke: "#ffffff" },
  { code: "SUV", label: "SUV", group: "Light Vehicles", icon: CarFront, fill: "#3b82f6", stroke: "#ffffff" },
  { code: "VAN", label: "Van", group: "Light Vehicles", icon: Van, fill: "#10b981", stroke: "#ffffff" },
  { code: "UTE", label: "Ute / Pickup", group: "Light Vehicles", icon: Truck, fill: "#10b981", stroke: "#ffffff", note: "Pickup" },
  { code: "MOTORCYCLE", label: "Motorcycle", group: "Light Vehicles", icon: Motorbike, fill: "#ef4444", stroke: "#ffffff" },
  { code: "BICYCLE", label: "Bicycle", group: "Light Vehicles", icon: Bike, fill: "#ef4444", stroke: "#ffffff" },
  // Heavy Vehicles
  { code: "RIGID_TRUCK", label: "Rigid Truck", group: "Heavy Vehicles", icon: Truck, fill: "#f59e0b", stroke: "#ffffff" },
  { code: "SEMI_TRAILER", label: "Semi-Trailer", group: "Heavy Vehicles", icon: Container, fill: "#f59e0b", stroke: "#ffffff" },
  { code: "PRIME_MOVER", label: "Prime Mover", group: "Heavy Vehicles", icon: TrainFront, fill: "#f59e0b", stroke: "#ffffff", note: "Cab" },
  { code: "BUS", label: "Bus", group: "Heavy Vehicles", icon: Bus, fill: "#8b5cf6", stroke: "#ffffff" },
  { code: "COACH", label: "Coach", group: "Heavy Vehicles", icon: BusFront, fill: "#8b5cf6", stroke: "#ffffff" },
  // Specialized / Assets
  { code: "EXCAVATOR", label: "Excavator", group: "Specialized / Assets", icon: HardHat, fill: "#64748b", stroke: "#ffffff" },
  { code: "BOAT", label: "Boat", group: "Specialized / Assets", icon: Ship, fill: "#0ea5e9", stroke: "#ffffff" },
  { code: "GENERATOR", label: "Generator", group: "Specialized / Assets", icon: Zap, fill: "#64748b", stroke: "#ffffff" },
  { code: "UNKNOWN", label: "Other / Unknown", group: "Specialized / Assets", icon: MapPin, fill: "#94a3b8", stroke: "#ffffff" },
] as const;

export const VEHICLE_TYPE_GROUPS: readonly VehicleTypeGroup[] = [
  "Light Vehicles",
  "Heavy Vehicles",
  "Specialized / Assets",
];

const TYPE_MAP = new Map<VehicleTypeCode, VehicleTypeOption>(
  VEHICLE_TYPES.map((t) => [t.code, t]),
);

const LEGACY_TYPE_ALIASES: Record<string, VehicleTypeCode> = {
  RIGID: "RIGID_TRUCK",
  TRUCK: "RIGID_TRUCK",
  SEMI: "SEMI_TRAILER",
  TRAILER: "SEMI_TRAILER",
  PICKUP: "UTE",
  MOTO: "MOTORCYCLE",
  BIKE: "BICYCLE",
  HEAVY: "RIGID_TRUCK",
  MACHINERY: "EXCAVATOR",
  ASSET: "GENERATOR",
};

export function normalizeVehicleType(raw?: string | null): VehicleTypeCode {
  if (!raw) return "UNKNOWN";
  const upper = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (TYPE_MAP.has(upper as VehicleTypeCode)) return upper as VehicleTypeCode;
  return LEGACY_TYPE_ALIASES[upper] ?? "UNKNOWN";
}

export function getVehicleBadgeStyle(type?: string | null): {
  code: VehicleTypeCode;
  icon: LucideIcon;
  fill: string;
  stroke: string;
  label: string;
} {
  const code = normalizeVehicleType(type);
  const found = TYPE_MAP.get(code);
  return {
    code,
    icon: found?.icon ?? MapPin,
    fill: found?.fill ?? "#94a3b8",
    stroke: found?.stroke ?? "#ffffff",
    label: found?.label ?? "Other / Unknown",
  };
}

export function getVehicleIcon(type?: string | null): LucideIcon {
  return getVehicleBadgeStyle(type).icon;
}

export function getVehicleTypeLabel(type?: string | null): string {
  return getVehicleBadgeStyle(type).label;
}
