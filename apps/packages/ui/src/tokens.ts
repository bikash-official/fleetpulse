export const FLEETPULSE_COLORS = {
  navy: "#0B1E3B",
  navyElevated: "#142C52",
  blue: "#1D4ED8",
  sky: "#38BDF8",
  canvas: "#FFFFFF",
  surfaceSubtle: "#F8FAFC",
  border: "#E2E8F0",
  textPrimary: "#0F172A",
  textMuted: "#64748B",
  running: "#22c55e",
  idle: "#f59e0b",
  stopped: "#ef4444",
  inactive: "#64748b",
  noData: "#94a3b8",
  immobilized: "#dc2626",
  faulty: "#b91c1c",
} as const;

export const STATUS_COLORS: Record<string, string> = {
  RUNNING: FLEETPULSE_COLORS.running,
  IDLE: FLEETPULSE_COLORS.idle,
  STOPPED: FLEETPULSE_COLORS.stopped,
  INACTIVE: FLEETPULSE_COLORS.inactive,
  NO_DATA: FLEETPULSE_COLORS.noData,
};
