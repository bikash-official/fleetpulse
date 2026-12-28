import type { TreeColumnPrefs } from "@/components/TrackingPreferencesModal";

export const DEFAULT_RAIL_ORDER = [
  "summary",
  "actionStrip",
  "network",
  "security",
  "location",
  "objectInfo",
  "alert",
  "fuel",
  "deviceInfo",
  "todayActivity",
  "deviceParams",
  "fuelConsumption",
  "speed",
  "temperature",
  "nearBy",
  "documents",
  "driverActivity",
  "tpms",
  "ble",
] as const;

export const DEFAULT_TREE_COLS: TreeColumnPrefs = {
  showCheckbox: true,
  showStatusDot: true,
  showTimestamp: true,
  showSpeed: true,
  showIconStrip: true,
  showAddress: true,
  showDriver: true,
  showActions: true,
};
