export type VehicleTypeCategory =
  | "Light Vehicles"
  | "Heavy Vehicles"
  | "Emergency & Special";

export interface VehicleTypeRegistryEntry {
  id: string;
  label: string;
  emoji: string;
  category: VehicleTypeCategory;
}

/**
 * Comprehensive FleetPulse searchable emoji vehicle & asset registry.
 * Every entry maps a stable DB `vehicleType` ID to a colorful Unicode emoji and clean label.
 */
export const VEHICLE_TYPE_REGISTRY: readonly VehicleTypeRegistryEntry[] = [
  // Light Vehicles
  { id: "CAR", label: "Car", emoji: "🚗", category: "Light Vehicles" },
  { id: "SUV", label: "SUV", emoji: "🚙", category: "Light Vehicles" },
  { id: "VAN", label: "Van", emoji: "🚐", category: "Light Vehicles" },
  { id: "UTE", label: "Ute", emoji: "🛻", category: "Light Vehicles" },
  { id: "MOTORCYCLE", label: "Motorcycle", emoji: "🏍️", category: "Light Vehicles" },
  { id: "BICYCLE", label: "Bicycle", emoji: "🚲", category: "Light Vehicles" },
  { id: "CAMPER_VAN", label: "Camper Van", emoji: "🚐", category: "Light Vehicles" },
  { id: "CASH_VAN", label: "Cash Van", emoji: "🚐", category: "Light Vehicles" },
  { id: "EXECUTIVE_CAR", label: "Executive Car", emoji: "🚘", category: "Light Vehicles" },

  // Heavy Vehicles
  { id: "RIGID_TRUCK", label: "Rigid Truck", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "SEMI_TRAILER", label: "Semi-Trailer", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "PRIME_MOVER", label: "Prime Mover", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "BUS", label: "Bus", emoji: "🚌", category: "Heavy Vehicles" },
  { id: "COACH", label: "Coach", emoji: "🚍", category: "Heavy Vehicles" },
  { id: "BIN_WASHER", label: "Bin Washer", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "BITUMEN_TANKER", label: "Bitumen Tanker", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "DIESEL_TANKER", label: "Diesel Tanker", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "DIESEL_BOWSER", label: "Diesel Bowser", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "DUMPER", label: "Dumper", emoji: "🚛", category: "Heavy Vehicles" },
  { id: "ECOMET", label: "Ecomet", emoji: "🚛", category: "Heavy Vehicles" },

  // Emergency & Special
  { id: "AMBULANCE", label: "Ambulance", emoji: "🚑", category: "Emergency & Special" },
  { id: "ALS_AMBULANCE", label: "ALS-Ambulance", emoji: "🚑", category: "Emergency & Special" },
  { id: "BLS_AMBULANCE", label: "BLS-Ambulance", emoji: "🚑", category: "Emergency & Special" },
  { id: "DOZER", label: "Dozer", emoji: "🚜", category: "Emergency & Special" },
  { id: "EXCAVATOR", label: "Excavator", emoji: "🚜", category: "Emergency & Special" },
  { id: "CRANE", label: "Crane", emoji: "🏗️", category: "Emergency & Special" },
  { id: "CRAWLER_CRANE", label: "Crawler Crane", emoji: "🏗️", category: "Emergency & Special" },
  { id: "BACK_HOE_LOADER", label: "Back Hoe Loader", emoji: "🚜", category: "Emergency & Special" },
  { id: "BOOM_LIFT", label: "Boom Lift", emoji: "🏗️", category: "Emergency & Special" },
  { id: "BOOM_PLACER", label: "Boom Placer", emoji: "🏗️", category: "Emergency & Special" },
  { id: "CONCRETE_PUMPER", label: "Concrete Pumper", emoji: "🚛", category: "Emergency & Special" },
  { id: "CONCRETE_PAVER", label: "Concrete Paver", emoji: "🚧", category: "Emergency & Special" },
  { id: "COMPACTOR", label: "Compactor", emoji: "🚜", category: "Emergency & Special" },
  { id: "COAL_TIPPER", label: "Coal Tipper", emoji: "🚛", category: "Emergency & Special" },
  { id: "BLAST_HOLE_DRILL", label: "Blast Hole Drill", emoji: "🏗️", category: "Emergency & Special" },
  { id: "DE_WATERING_PUMP", label: "De-Watering Pump", emoji: "⚙️", category: "Emergency & Special" },
  { id: "DESILTING_MACHINE", label: "Desilting Machine", emoji: "⚙️", category: "Emergency & Special" },
  { id: "DISPENSER", label: "Dispenser", emoji: "⛽", category: "Emergency & Special" },
  { id: "DRONE", label: "Drone", emoji: "🚁", category: "Emergency & Special" },
  { id: "BARGE", label: "Barge", emoji: "🚢", category: "Emergency & Special" },
  { id: "BOAT", label: "Boat", emoji: "🚢", category: "Emergency & Special" },
  { id: "CELL_TOWER", label: "Cell Tower", emoji: "📡", category: "Emergency & Special" },
  { id: "E_RICKSHAW_LOADER", label: "E-Rickshaw Loader", emoji: "🛺", category: "Emergency & Special" },
  { id: "ELOCK", label: "E-Lock", emoji: "🔒", category: "Emergency & Special" },
  { id: "AIR_COMPRESSOR", label: "Air Compressor", emoji: "🧰", category: "Emergency & Special" },
  { id: "GENERATOR", label: "Generator", emoji: "⚡", category: "Emergency & Special" },
  { id: "UNKNOWN", label: "Other / Unknown", emoji: "📍", category: "Emergency & Special" },
] as const;

export const VEHICLE_TYPE_CATEGORIES: readonly VehicleTypeCategory[] = [
  "Light Vehicles",
  "Heavy Vehicles",
  "Emergency & Special",
];

const ENTRY_MAP = new Map<string, VehicleTypeRegistryEntry>(
  VEHICLE_TYPE_REGISTRY.map((entry) => [entry.id, entry]),
);

const LEGACY_ALIASES: Record<string, string> = {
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

export function resolveVehicleTypeId(raw?: string | null): string {
  if (!raw) return "UNKNOWN";
  const norm = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (ENTRY_MAP.has(norm)) return norm;
  return LEGACY_ALIASES[norm] ?? "UNKNOWN";
}

export function getVehicleTypeEntry(raw?: string | null): VehicleTypeRegistryEntry {
  const id = resolveVehicleTypeId(raw);
  return ENTRY_MAP.get(id) ?? ENTRY_MAP.get("UNKNOWN")!;
}

export function getVehicleEmoji(raw?: string | null): string {
  return getVehicleTypeEntry(raw).emoji;
}
