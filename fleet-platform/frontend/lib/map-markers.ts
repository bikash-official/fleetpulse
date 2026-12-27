import type { VehicleStatus } from "@/lib/api";

export type VehicleCategory = "ev" | "truck" | "van" | "car";

export const DEFAULT_HEADING_STALE_MS = 24 * 60 * 60 * 1000;

/**
 * Masks sensitive device identifiers (IMEI, SIM, ICCID) consistently across
 * map popups, tracking tree, device drawers, and back-office tables.
 */
export function maskImei(val?: string | null): string {
  if (!val) return "N/A";
  const trimmed = val.trim();
  if (!trimmed || trimmed.toUpperCase() === "UNASSIGNED") return "N/A";
  if (trimmed.startsWith("••••")) return trimmed;
  return trimmed.length > 6 ? `••••${trimmed.slice(-4)}` : "••••";
}

/**
 * Validates raw course/heading strictly within [0, 360).
 * Normalizes 360 -> 0. Returns null for null/undefined/NaN/out-of-range.
 */
export function normalizeCourse(heading: unknown): number | null {
  if (heading === null || heading === undefined || heading === "") return null;
  const num = Number(heading);
  if (!Number.isFinite(num) || num < 0 || num > 360) return null;
  return num === 360 ? 0 : num;
}

/**
 * Resolves whether a vehicle should display a rotated heading arrow.
 * - Never fabricates heading when null, invalid, or stale.
 * - Preserves numeric 0 (true North) for fresh moving vehicles.
 * - Returns null for NO_DATA, INACTIVE, STOPPED, or IDLE units.
 */
export function resolveHeading(
  heading: unknown,
  status: VehicleStatus,
  speedKmh: number,
  lastPositionAt?: string | null,
  staleThresholdMs = DEFAULT_HEADING_STALE_MS,
  nowMs = Date.now(),
): number | null {
  if (status !== "RUNNING") return null;
  if (!Number.isFinite(speedKmh) || speedKmh <= 0) return null;
  if (!lastPositionAt) return null;
  const ts = new Date(lastPositionAt).getTime();
  if (Number.isNaN(ts) || nowMs - ts > staleThresholdMs) return null;
  return normalizeCourse(heading);
}

/**
 * Derives a marker category purely from existing vehicle metadata fields.
 */
export function classifyVehicleCategory(v: {
  isEv?: boolean;
  vehicleGroup?: string | null;
  make?: string | null;
  model?: string | null;
  name?: string | null;
}): VehicleCategory {
  if (v.isEv) return "ev";
  const text = [v.vehicleGroup, v.make, v.model, v.name].filter(Boolean).join(" ").toLowerCase();
  if (/truck|prime|heavy|rig|isuzu|hino|volvo|scania|kenworth|freight|tipper|trailer/.test(text)) {
    return "truck";
  }
  if (/van|sprinter|hiace|transit|delivery|courier|cargo/.test(text)) {
    return "van";
  }
  return "car";
}

/**
 * Generates crisp high-DPI canvas ImageData for MapLibre WebGL symbol layers.
 * Avoids DOM markers so 1,000+ vehicles render smoothly at 60 FPS.
 */
export function createMarkerImageData(
  color: string,
  shape: "arrow" | "dot" | "ev-arrow" | "ev-dot" | "square",
): { width: number; height: number; data: Uint8Array } {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { width: size, height: size, data: new Uint8Array(size * size * 4) };
  }

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;

  // Outer translucent halo ring (cyan tint for EVs)
  const isEv = shape === "ev-arrow" || shape === "ev-dot";
  ctx.beginPath();
  ctx.arc(cx, cy, isEv ? 27 : 24, 0, Math.PI * 2);
  ctx.fillStyle = isEv ? "rgba(14, 165, 233, 0.25)" : "rgba(11, 30, 59, 0.14)";
  ctx.fill();
  if (isEv) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#0EA5E9";
    ctx.stroke();
  }

  if (shape === "arrow" || shape === "ev-arrow") {
    // Directional navigation arrow pointing straight North (0 deg)
    ctx.beginPath();
    ctx.moveTo(cx, 8);
    ctx.lineTo(50, 49);
    ctx.lineTo(cx, 39);
    ctx.lineTo(14, 49);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();

    // Subtle dark outer trim for readability on light & satellite basemaps
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#0B1E3B";
    ctx.stroke();
  } else if (shape === "square") {
    // Rounded square marker for STOPPED vehicles
    const s = 28;
    const x = cx - s / 2;
    const y = cy - s / 2;
    const r = 6;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + s - r, y);
    ctx.quadraticCurveTo(x + s, y, x + s, y + r);
    ctx.lineTo(x + s, y + s - r);
    ctx.quadraticCurveTo(x + s, y + s, x + s - r, y + s);
    ctx.lineTo(x + r, y + s);
    ctx.quadraticCurveTo(x, y + s, x, y + s - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = "#0B1E3B";
    ctx.stroke();
  } else {
    // Standard circle marker for idle, inactive, no-data, or unknown/stale heading
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#FFFFFF";
    ctx.stroke();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = "#0B1E3B";
    ctx.stroke();
  }

  const raw = ctx.getImageData(0, 0, size, size);
  return {
    width: size,
    height: size,
    data: new Uint8Array(raw.data.buffer),
  };
}
