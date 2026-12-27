"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BatteryCharging,
  Bluetooth,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Fuel,
  Gauge,
  Lock,
  MapPin,
  Navigation,
  PanelRightClose,
  Pin,
  Radio,
  Settings,
  Share2,
  ShieldAlert,
  Thermometer,
  Truck,
  Unlock,
  UserCheck,
  Wifi,
  X,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders, type TrackingVehicle, type VehicleStatus } from "@/lib/api";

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

export const CUSTOMER_SIMPLE_WIDGETS = new Set([
  "summary",
  "location",
  "fuel",
  "todayActivity",
  "alert",
]);

const CONTROL_ROLES = new Set(["SUPER_ADMIN", "OWNER", "ADMIN", "MANAGER", "DISPATCHER", "OPERATOR"]);

const STATUS_BADGE: Record<VehicleStatus, string> = {
  RUNNING: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  IDLE: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  STOPPED: "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300",
  INACTIVE: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  NO_DATA: "bg-slate-100 text-slate-600 dark:bg-slate-800/60 dark:text-slate-400",
};

interface RailPayload {
  vehicleId: string;
  viewMode: "FULL" | "CUSTOMER_SIMPLE";
  dataFreshness: "LIVE" | "LAST_KNOWN" | "SIMULATED" | "NO_DATA";
  lastPositionAt: string | null;
  staleMinutes: number | null;
  summary: {
    name: string;
    plate: string;
    make: string | null;
    model: string | null;
    status: VehicleStatus;
    speedKmh: number;
    heading: number;
    durationLabel: string;
    currentTripKm: number;
    odometerKm: number;
    driverName: string | null;
    driverPhone: string | null;
    isEv: boolean;
    isImmobilized: boolean;
  };
  network: {
    gsmStrength: number | null;
    cellId: string | null;
    networkMode: string | null;
    operator: string | null;
    networkType: string | null;
  };
  security: {
    immobilized: boolean;
    doorOpen: boolean | null;
    bootOpen: boolean | null;
    buzzerOn: boolean | null;
    indoorDoorOpen: boolean | null;
    deviceOnline: boolean;
    speedKmh: number;
    lastCommand: { id: string; commandType: string; status: string; lifecycleStage: string; sentBy: string | null; sentAt: string; notes: string | null } | null;
    history: Array<{ id: string; commandType: string; status: string; lifecycleStage: string; engineDispatched: boolean; sentBy: string | null; sentAt: string; notes: string | null }>;
  };
  location: {
    address: string;
    latitude: number | null;
    longitude: number | null;
    geofenceInside: boolean;
    geofenceName: string | null;
    lastFixTime: string | null;
    accuracyM: number | null;
    stale: boolean;
  };
  objectInfo: {
    vin: string | null;
    engineNumber: string | null;
    plate: string;
    make: string | null;
    model: string | null;
    year: number | null;
    category: string | null;
    purchaseDate: string | null;
    purchaseAmount: number | null;
    passengerSeats: number | null;
    weightCapacityKg: number | null;
    fuelType: string;
    permitType: string | null;
  };
  alerts: {
    total: number;
    recent: Array<{ id: string; title: string; severity: string; type: string; occurredAt: string }>;
  };
  fuel: {
    supported: boolean;
    tankCapacityL: number | null;
    levelPct: number | null;
    levelL: number | null;
    refillL: number;
    drainL: number;
    consumptionL: number | null;
    idlingWasteLph: number;
    recordsCount: number;
  };
  deviceInfo: {
    deviceCount: number;
    model: string | null;
    protocol: string | null;
    serialNumber: string | null;
    connected: boolean;
    heartbeatStatus: string;
    lastPacketAgeSec: number | null;
    imeiMasked: string | null;
    simMasked: string | null;
    apn: string | null;
    installationDate: string | null;
    warrantyYears: number | null;
  };
  todayActivity: {
    runningMin: number;
    idleMin: number;
    stopMin: number | null;
    inactiveMin: number | null;
    workHours: number | null;
    lastStopAt: string | null;
    lastStopAddress: string | null;
  };
  deviceParams: {
    internalBatteryV: number | null;
    internalBatteryPct: number | null;
    satellites: number | null;
    externalPowerV: number | null;
    movement: boolean | null;
    angle: number | null;
    sleepMode: string | null;
    altitudeM: number | null;
    hdop: number | null;
    pdop: number | null;
    rpm: number | null;
    bmsSocPct: number | null;
    bmsSohPct: number | null;
    bmsCellVoltDiffMv: number | null;
  };
  fuelConsumption: {
    distanceKm: number;
    durationMin: number | null;
    wasteLph: number;
    co2KgEstimate: number | null;
  };
  speed: {
    currentKmh: number;
    avgKmh: number;
    maxKmh: number;
  };
  temperature: {
    probes: Array<{ id: string; probeId: string; tempC: number; maxC: number; isExcursion: boolean; at: string }>;
  };
  nearBy: Array<{ id: string; name: string; type: string }>;
  documents: Array<{ id: string; name: string; docType: string; number: string; expiryDate: string; status: string }>;
  driverActivity: {
    totalDrivers: number;
    currentDriver: { name: string; phone: string; licenseNumber: string } | null;
    logs: Array<{ id: string; driverName: string; assignedAt: string; unassignedAt: string | null }>;
  };
  tpms: Array<{ id: string; serialNumber: string; position: string; pressurePsi: number | null; temperatureC: number | null; batteryV: number | null; status: string }>;
  ble: Array<{ id: string; name: string; code: string; unit: string | null; status: string }>;
}

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function KV({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2 border-b border-slate-100 py-1 last:border-b-0 dark:border-[#1E3354]">
      <span className="text-[10.5px] text-slate-500">{label}</span>
      <span className={`text-right text-[10.5px] font-semibold text-slate-900 dark:text-slate-100 ${mono ? "font-mono" : ""}`}>
        {value}
      </span>
    </div>
  );
}

function getStoredRole(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem("fleetpulse_user");
    return raw ? String((JSON.parse(raw) as { role?: string }).role ?? "").toUpperCase() : "";
  } catch {
    return "";
  }
}

interface VehicleWidgetRailProps {
  vehicle: TrackingVehicle | null;
  widthPx?: number;
  viewMode: "FULL" | "CUSTOMER_SIMPLE";
  followCamera: boolean;
  railOrder: string[];
  hiddenWidgets: string[];
  onToggleFollow: () => void;
  onOpenShare: () => void;
  onOpenSettings: () => void;
  onOpenPlayback: (vehicleId: string) => void;
  onUpdateRailPrefs: (nextOrder: string[], nextHidden: string[]) => void;
  onClose: () => void;
  onVehicleMutated?: () => void;
}

export function VehicleWidgetRail({
  vehicle,
  widthPx,
  viewMode,
  followCamera,
  railOrder,
  hiddenWidgets,
  onToggleFollow,
  onOpenShare,
  onOpenSettings,
  onOpenPlayback,
  onUpdateRailPrefs,
  onClose,
  onVehicleMutated,
}: VehicleWidgetRailProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [copiedCoords, setCopiedCoords] = useState(false);

  // OTP security state
  const [otpTarget, setOtpTarget] = useState<"engineStop" | "engineResume" | null>(null);
  const [otpChallenge, setOtpChallenge] = useState<{ challengeId: string; devPreviewCode?: string; note: string; movingWarning: boolean; deviceOnline: boolean } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [cmdReason, setCmdReason] = useState("");
  const [immobType, setImmobType] = useState("ENGINE_CUTOFF");
  const [movingOverride, setMovingOverride] = useState(false);
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const id = vehicle?.id ?? null;
  const isReal = Boolean(id && !id.startsWith("fallback-"));
  const { data: rail, mutate } = useSWR<RailPayload>(
    isReal ? `/api/tracking/vehicles/${id}/rail` : null,
    jsonFetcher,
    { refreshInterval: 15000, revalidateOnFocus: false },
  );

  if (!vehicle) return null;

  const isSimple = viewMode === "CUSTOMER_SIMPLE";
  const role = getStoredRole();
  const canControl = !role || CONTROL_ROLES.has(role);

  const baseOrder = railOrder.length > 0 ? railOrder : [...DEFAULT_RAIL_ORDER];
  const mergedOrder = [...baseOrder, ...DEFAULT_RAIL_ORDER.filter((w) => !baseOrder.includes(w))];
  const pinnedList = mergedOrder.filter((k) => pinned.has(k));
  const restList = mergedOrder.filter((k) => !pinned.has(k));
  const orderedKeys = [...pinnedList, ...restList].filter((k) => {
    if (isSimple) return CUSTOMER_SIMPLE_WIDGETS.has(k);
    if (hiddenWidgets.includes(k)) return false;
    if (k === "tpms" && (rail?.tpms?.length ?? 0) === 0) return false;
    if (k === "ble" && (rail?.ble?.length ?? 0) === 0) return false;
    return true;
  });

  const moveWidget = (key: string, dir: -1 | 1) => {
    const idx = mergedOrder.indexOf(key);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= mergedOrder.length) return;
    const next = [...mergedOrder];
    [next[idx], next[swapIdx]] = [next[swapIdx], next[idx]];
    onUpdateRailPrefs(next, hiddenWidgets);
  };

  const toggleHide = (key: string) => {
    const nextHidden = hiddenWidgets.includes(key)
      ? hiddenWidgets.filter((k) => k !== key)
      : [...hiddenWidgets, key];
    onUpdateRailPrefs(mergedOrder, nextHidden);
  };

  const copyLatLng = async () => {
    const lat = rail?.location.latitude ?? vehicle.latitude;
    const lon = rail?.location.longitude ?? vehicle.longitude;
    try {
      await navigator.clipboard.writeText(`${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 1800);
    } catch {
      // Ignore
    }
  };

  const requestOtp = async (cmd: "engineStop" | "engineResume") => {
    setSubmitting(true);
    setCmdFeedback(null);
    setOtpTarget(cmd);
    setOtpChallenge(null);
    setOtpCode("");
    setMovingOverride(false);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/telemetry/commands/otp`, {
        method: "POST",
        headers,
        body: JSON.stringify({ vehicleId: vehicle.id, commandType: cmd }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCmdFeedback(`Denied (HTTP ${res.status}): ${(body as { message?: string }).message ?? "Unauthorized"}`);
        setOtpTarget(null);
        return;
      }
      setOtpChallenge(body as { challengeId: string; devPreviewCode?: string; note: string; movingWarning: boolean; deviceOnline: boolean });
    } catch {
      setCmdFeedback("Unable to reach OTP API.");
      setOtpTarget(null);
    } finally {
      setSubmitting(false);
    }
  };

  const submitCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpTarget || !otpChallenge) return;
    setSubmitting(true);
    setCmdFeedback(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/telemetry/commands`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          vehicleId: vehicle.id,
          commandType: otpTarget,
          notes: `[${immobType}] ${cmdReason.trim()}`.trim(),
          challengeId: otpChallenge.challengeId,
          otpCode: otpCode.trim(),
          confirmMovingOverride: movingOverride,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCmdFeedback(`Rejected (HTTP ${res.status}): ${(body as { message?: string }).message ?? "Failed"}`);
      } else {
        const d = body as { lifecycleStage?: string; status?: string; engineDispatched?: boolean };
        setCmdFeedback(
          d.engineDispatched
            ? `State: ${d.lifecycleStage ?? "DELIVERED"} (${d.status}) — awaiting device ACK.`
            : `State: ${d.lifecycleStage ?? "ACCEPTED"} (${d.status}) — queued locally, no relay ACK executed.`,
        );
        setOtpTarget(null);
        setOtpChallenge(null);
        setOtpCode("");
        setCmdReason("");
        await mutate();
        onVehicleMutated?.();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${(rail?.location.latitude ?? vehicle.latitude)},${(rail?.location.longitude ?? vehicle.longitude)}`;
  const odoDigits = String(rail?.summary.odometerKm ?? Math.round(vehicle.odometerKm ?? 0)).padStart(6, "0").slice(-6).split("");

  const renderWidget = (key: string): { title: string; icon: React.ComponentType<{ className?: string }>; body: React.ReactNode } | null => {
    switch (key) {
      case "summary":
        return {
          title: "Vehicle Summary",
          icon: Truck,
          body: (
            <div className="space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B1E3B] text-white">
                  <Truck className="h-6 w-6 text-[#38BDF8]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-900 dark:text-white">{vehicle.registrationNumber} · {vehicle.name}</div>
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${STATUS_BADGE[vehicle.status]}`}>{vehicle.status}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-mono text-slate-600 dark:bg-[#10213A] dark:text-slate-300">{rail?.dataFreshness ?? "LIVE"}</span>
                    <span className="text-[9.5px] text-slate-500">{rail?.summary.durationLabel ?? ""}</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-[#10213A]">
                <div>
                  <span className="block text-[9.5px] text-slate-500">Current Trip</span>
                  <span className="text-xs font-bold tabular-nums">{rail?.summary.currentTripKm ?? 0} km · {vehicle.speedKmh.toFixed(0)} km/h</span>
                </div>
                <div className="text-right">
                  <span className="block text-[9.5px] text-slate-500">Odometer</span>
                  <div className="flex gap-0.5">
                    {odoDigits.map((d, i) => (
                      <span key={i} className="inline-block w-4 rounded bg-[#0B1E3B] py-0.5 text-center font-mono text-[10px] font-bold text-white">{d}</span>
                    ))}
                  </div>
                </div>
              </div>
              <KV label="Driver" value={rail?.summary.driverName ?? vehicle.assignedDriverName ?? "Unassigned"} />
              <KV label="Mobile" value={canControl ? (rail?.summary.driverPhone ?? "N/A") : "Restricted"} mono />
              <Link href={`/vehicles/${vehicle.id}`} className="block w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-center text-[10.5px] font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:border-[#1E3354] dark:bg-[#10213A]">
                More Details →
              </Link>
            </div>
          ),
        };
      case "actionStrip":
        return {
          title: "Quick Actions",
          icon: Navigation,
          body: (
            <div className="grid grid-cols-5 gap-1 text-center text-[9.5px] font-semibold">
              <button
                type="button"
                onClick={onToggleFollow}
                aria-pressed={followCamera}
                className={`flex flex-col items-center gap-1 rounded-lg border py-1.5 cursor-pointer ${followCamera ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]" : "border-slate-200 hover:bg-slate-50 dark:border-[#1E3354]"}`}
              >
                <Eye className="h-3.5 w-3.5" /> Follow
              </button>
              <button type="button" onClick={onOpenShare} className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-1.5 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]">
                <Share2 className="h-3.5 w-3.5" /> Share
              </button>
              <a href={mapsUrl} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-1.5 hover:bg-slate-50 dark:border-[#1E3354]">
                <Compass className="h-3.5 w-3.5" /> Navigate
              </a>
              <Link href="/drivers" className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-1.5 hover:bg-slate-50 dark:border-[#1E3354]">
                <UserCheck className="h-3.5 w-3.5" /> Driver
              </Link>
              <button type="button" onClick={onOpenSettings} className="flex flex-col items-center gap-1 rounded-lg border border-slate-200 py-1.5 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]">
                <Settings className="h-3.5 w-3.5" /> Config
              </button>
            </div>
          ),
        };
      case "network":
        return {
          title: "Network Parameter",
          icon: Wifi,
          body: (
            <div>
              <KV label="GSM Strength" value={rail?.network.gsmStrength != null ? `${rail.network.gsmStrength}%` : "Not Reported"} />
              <KV label="Cell ID" value={rail?.network.cellId ?? "Not Reported"} mono />
              <KV label="Network Mode" value={rail?.network.networkMode ?? "Not Reported"} />
              <KV label="Operator" value={rail?.network.operator ?? "Not Reported"} />
              <KV label="Network Type" value={rail?.network.networkType ?? "Not Reported"} />
            </div>
          ),
        };
      case "security":
        return {
          title: "Security / Immobilize",
          icon: ShieldAlert,
          body: (
            <div className="space-y-2">
              <div className={`rounded-xl border p-2.5 text-center ${rail?.security.immobilized ? "border-red-300 bg-red-50 text-red-900" : "border-slate-200 bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A]"}`}>
                <div className="text-[10px] uppercase tracking-wide opacity-80">Immobilizer State</div>
                <div className="text-sm font-bold">{rail?.security.immobilized ? "ON (IMMOBILIZED)" : "OFF (NORMAL)"}</div>
                <div className="text-[9.5px] opacity-75">
                  {rail?.security.lastCommand ? `Last: ${rail.security.lastCommand.commandType} · ${rail.security.lastCommand.status}` : "No Record Found"}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <div className="rounded border border-slate-100 px-2 py-1 dark:border-[#1E3354]">Door: <strong>{rail?.security.doorOpen == null ? "No Record" : rail.security.doorOpen ? "Open" : "Closed"}</strong></div>
                <div className="rounded border border-slate-100 px-2 py-1 dark:border-[#1E3354]">Boot: <strong>{rail?.security.bootOpen == null ? "No Record" : rail.security.bootOpen ? "Open" : "Closed"}</strong></div>
                <div className="rounded border border-slate-100 px-2 py-1 dark:border-[#1E3354]">Buzzer: <strong>{rail?.security.buzzerOn == null ? "No Record" : rail.security.buzzerOn ? "ON" : "OFF"}</strong></div>
                <div className="rounded border border-slate-100 px-2 py-1 dark:border-[#1E3354]">Indoor: <strong>{rail?.security.indoorDoorOpen == null ? "No Record" : rail.security.indoorDoorOpen ? "Open" : "Closed"}</strong></div>
              </div>

              {canControl ? (
                !otpChallenge ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" disabled={submitting} onClick={() => void requestOtp("engineStop")} className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#b91c1c] py-1.5 text-[10.5px] font-semibold text-white hover:bg-red-800 cursor-pointer">
                      <Lock className="h-3 w-3" /> Immobilize
                    </button>
                    <button type="button" disabled={submitting} onClick={() => void requestOtp("engineResume")} className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#15803d] py-1.5 text-[10.5px] font-semibold text-white hover:bg-emerald-800 cursor-pointer">
                      <Unlock className="h-3 w-3" /> Unlock
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void submitCommand(e)} className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50/70 p-2 dark:border-amber-800 dark:bg-amber-950/30">
                    <div className="text-[10px] font-bold">OTP Required · {otpTarget}</div>
                    <p className="text-[9.5px] text-slate-600">{otpChallenge.note}</p>
                    {otpChallenge.devPreviewCode && <div className="rounded bg-white px-2 py-0.5 font-mono text-[10.5px] font-bold">Dev OTP: {otpChallenge.devPreviewCode}</div>}
                    <select value={immobType} onChange={(e) => setImmobType(e.target.value)} className="w-full rounded border bg-white px-2 py-1 text-[10px] dark:bg-[#0B182C]">
                      <option value="ENGINE_CUTOFF">Engine Cut-Off (Relay)</option>
                      <option value="FORCE_UNLOCK">Force Unlock</option>
                      <option value="SAFE_PARK_LOCK">Safe Park Lock</option>
                    </select>
                    <input required maxLength={6} placeholder="6-digit OTP" value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))} className="w-full rounded border bg-white px-2 py-1 font-mono text-[10.5px] dark:bg-[#0B182C]" />
                    <input required placeholder="Reason (audited)" value={cmdReason} onChange={(e) => setCmdReason(e.target.value)} className="w-full rounded border bg-white px-2 py-1 text-[10.5px] dark:bg-[#0B182C]" />
                    {otpChallenge.movingWarning && (
                      <label className="flex items-start gap-1 text-[9.5px] text-red-800 cursor-pointer">
                        <input type="checkbox" checked={movingOverride} onChange={(e) => setMovingOverride(e.target.checked)} />
                        Override moving-vehicle safety block
                      </label>
                    )}
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => { setOtpChallenge(null); setOtpTarget(null); }} className="flex-1 rounded border bg-white py-1 text-[10px] font-semibold cursor-pointer">Cancel</button>
                      <button type="submit" disabled={submitting || otpCode.length !== 6} className="flex-1 rounded bg-[#0B1E3B] py-1 text-[10px] font-semibold text-white disabled:opacity-50 cursor-pointer">Submit</button>
                    </div>
                  </form>
                )
              ) : (
                <div className="text-[10px] text-slate-500">Read-only role ({role}): controls hidden.</div>
              )}

              {cmdFeedback && <div className="rounded border bg-slate-50 px-2 py-1 text-[10px] dark:bg-[#10213A]">{cmdFeedback}</div>}

              {(rail?.security.history?.length ?? 0) > 0 && (
                <div className="max-h-28 space-y-1 overflow-y-auto pt-1">
                  {rail!.security.history.slice(0, 5).map((h) => (
                    <div key={h.id} className="rounded border border-slate-100 px-2 py-1 text-[9.5px] dark:border-[#1E3354]">
                      <div className="flex justify-between font-mono font-bold"><span>{h.commandType}</span><span>{h.lifecycleStage}</span></div>
                      <div className="text-slate-500">{h.sentAt.slice(0, 16).replace("T", " ")} · {h.sentBy ?? "operator"}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ),
        };
      case "location":
        return {
          title: "Location",
          icon: MapPin,
          body: (
            <div className="space-y-1.5">
              <KV label="Address" value={rail?.location.address ?? `${vehicle.branchName}, Sydney NSW`} />
              <div className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1 font-mono text-[10px] dark:bg-[#10213A]">
                <span>{(rail?.location.latitude ?? vehicle.latitude).toFixed(5)}, {(rail?.location.longitude ?? vehicle.longitude).toFixed(5)}</span>
                <button type="button" onClick={() => void copyLatLng()} aria-label="Copy coordinates" className="inline-flex items-center gap-0.5 font-sans font-semibold text-[#1D4ED8] cursor-pointer">
                  {copiedCoords ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} {copiedCoords ? "Copied" : "Copy"}
                </button>
              </div>
              <KV label="Geofence" value={rail?.location.geofenceInside ? `Inside (${rail.location.geofenceName})` : "Outside"} />
              <KV label="Last Fix" value={rail?.location.lastFixTime ? rail.location.lastFixTime.slice(0, 19).replace("T", " ") + " UTC" : "Not Reported"} mono />
              <KV label="Accuracy / Stale" value={`${rail?.location.accuracyM != null ? `${rail.location.accuracyM} m` : "N/A"} · ${rail?.location.stale ? "STALE" : "FRESH"}`} />
            </div>
          ),
        };
      case "objectInfo":
        return {
          title: "Object Information",
          icon: Truck,
          body: (
            <div>
              <KV label="VIN / Chassis" value={rail?.objectInfo.vin ?? "N/A"} mono />
              <KV label="Engine No." value={rail?.objectInfo.engineNumber ?? "N/A"} mono />
              <KV label="Plate" value={rail?.objectInfo.plate ?? vehicle.registrationNumber} mono />
              <KV label="Make / Model" value={[rail?.objectInfo.make, rail?.objectInfo.model].filter(Boolean).join(" ") || "N/A"} />
              <KV label="Category" value={rail?.objectInfo.category ?? "N/A"} />
              <KV label="Purchase" value={rail?.objectInfo.purchaseDate ? `${rail.objectInfo.purchaseDate}${rail.objectInfo.purchaseAmount != null ? ` · A$${rail.objectInfo.purchaseAmount}` : ""}` : "N/A"} />
              <KV label="Seats / Capacity" value={`${rail?.objectInfo.passengerSeats ?? "N/A"} / ${rail?.objectInfo.weightCapacityKg != null ? `${rail.objectInfo.weightCapacityKg} kg` : "N/A"}`} />
              <KV label="Fuel / Permit" value={`${rail?.objectInfo.fuelType ?? vehicle.fuelType ?? "N/A"} · ${rail?.objectInfo.permitType ?? "STANDARD"}`} />
            </div>
          ),
        };
      case "alert":
        return {
          title: `Alerts (${rail?.alerts.total ?? vehicle.alertsCount})`,
          icon: AlertTriangle,
          body: (
            <div className="space-y-1.5">
              {(rail?.alerts.recent?.length ?? 0) === 0 ? (
                <p className="text-[10.5px] text-slate-500">No recent alerts.</p>
              ) : (
                rail!.alerts.recent.map((a) => (
                  <div key={a.id} className="rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                    <div className="font-semibold">{a.title}</div>
                    <div className="text-[9.5px] text-slate-500">{a.severity} · {a.occurredAt.slice(0, 16).replace("T", " ")}</div>
                  </div>
                ))
              )}
              <Link href="/alerts" className="block w-full rounded border border-slate-200 py-1 text-center text-[10px] font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:border-[#1E3354]">
                + Alert / View History
              </Link>
            </div>
          ),
        };
      case "fuel":
        return {
          title: "Fuel",
          icon: Fuel,
          body: rail?.fuel.supported ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold">
                <span>E</span>
                <span>{rail.fuel.levelPct != null ? `${rail.fuel.levelPct}%` : "Sensor binding active (no live % yet)"}</span>
                <span>F</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#10213A]">
                <div className="h-full bg-[#1D4ED8]" style={{ width: `${Math.min(100, Math.max(0, rail.fuel.levelPct ?? 0))}%` }} />
              </div>
              <KV label="Tank Capacity" value={rail.fuel.tankCapacityL != null ? `${rail.fuel.tankCapacityL} L` : "Not Set"} />
              <KV label="Refill / Drain" value={`${rail.fuel.refillL} L / ${rail.fuel.drainL} L`} />
              <KV label="Consumption" value={rail.fuel.consumptionL != null ? `${rail.fuel.consumptionL} L` : "Not Reported"} />
              <KV label="Idling Waste" value={`${rail.fuel.idlingWasteLph} L/h`} />
            </div>
          ) : (
            <p className="text-[10.5px] text-slate-500">Not Supported — no fuel sensor binding or records found.</p>
          ),
        };
      case "deviceInfo":
        return {
          title: "GPS Device Information",
          icon: Radio,
          body: (
            <div>
              <KV label="Devices / Model" value={`${rail?.deviceInfo.deviceCount ?? 0} · ${rail?.deviceInfo.model ?? "Unpaired"}`} />
              <KV label="Status" value={rail?.deviceInfo.connected ? "Connected" : "Disconnected"} />
              <KV label="Heartbeat" value={rail?.deviceInfo.heartbeatStatus ?? "NEVER_CONNECTED"} />
              <KV label="Last Packet Age" value={rail?.deviceInfo.lastPacketAgeSec != null ? `${rail.deviceInfo.lastPacketAgeSec}s` : "N/A"} />
              <KV label="IMEI (Masked)" value={rail?.deviceInfo.imeiMasked ?? vehicle.imei} mono />
              <KV label="SIM (Masked)" value={rail?.deviceInfo.simMasked ?? "N/A"} mono />
              <KV label="APN" value={rail?.deviceInfo.apn ?? "Not Reported"} mono />
              <KV label="Install / Warranty" value={`${rail?.deviceInfo.installationDate ?? "N/A"} · ${rail?.deviceInfo.warrantyYears != null ? `${rail.deviceInfo.warrantyYears} yr` : "N/A"}`} />
            </div>
          ),
        };
      case "todayActivity":
        return {
          title: "Today Activity",
          icon: Activity,
          body: (
            <div className="space-y-1">
              <KV label="Running / Idle" value={`${rail?.todayActivity.runningMin ?? 0}m / ${rail?.todayActivity.idleMin ?? 0}m`} />
              <KV label="Stop / Inactive" value={`${rail?.todayActivity.stopMin ?? "N/A"} / ${rail?.todayActivity.inactiveMin ?? "N/A"}`} />
              <KV label="Work Hours" value={rail?.todayActivity.workHours != null ? `${rail.todayActivity.workHours} hrs` : "N/A"} />
              <KV label="Last Stop" value={rail?.todayActivity.lastStopAddress ?? "No Stop Recorded"} />
              <button type="button" onClick={() => onOpenPlayback(vehicle.id)} className="mt-1 w-full rounded border border-slate-200 py-1 text-[10px] font-semibold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer dark:border-[#1E3354]">
                Show Log (Replay)
              </button>
            </div>
          ),
        };
      case "deviceParams":
        return {
          title: "GPS Device Parameters",
          icon: Cpu,
          body: (
            <div>
              <KV label="Int Battery" value={`${rail?.deviceParams.internalBatteryV ?? "N/A"} V / ${rail?.deviceParams.internalBatteryPct ?? "N/A"}%`} />
              <KV label="Ext Power" value={rail?.deviceParams.externalPowerV != null ? `${rail.deviceParams.externalPowerV} V` : "Not Reported"} />
              <KV label="Satellites" value={rail?.deviceParams.satellites != null ? String(rail.deviceParams.satellites) : "Not Reported"} />
              <KV label="Movement / Angle" value={`${rail?.deviceParams.movement == null ? "N/A" : rail.deviceParams.movement ? "Moving" : "Static"} · ${rail?.deviceParams.angle ?? 0}°`} />
              <KV label="Sleep / Alt" value={`${rail?.deviceParams.sleepMode ?? "N/A"} · ${rail?.deviceParams.altitudeM != null ? `${rail.deviceParams.altitudeM.toFixed(0)}m` : "N/A"}`} />
              <KV label="HDOP / PDOP" value={`${rail?.deviceParams.hdop ?? "N/A"} / ${rail?.deviceParams.pdop ?? "N/A"}`} />
              <KV label="RPM" value={rail?.deviceParams.rpm != null ? String(rail.deviceParams.rpm) : "Not Supported"} />
              {rail?.deviceParams.bmsSocPct != null && (
                <KV label="EV BMS SOC / SOH / ΔmV" value={`${rail.deviceParams.bmsSocPct}% / ${rail.deviceParams.bmsSohPct ?? "N/A"}% / ${rail.deviceParams.bmsCellVoltDiffMv ?? "N/A"}mV`} />
              )}
            </div>
          ),
        };
      case "fuelConsumption":
        return {
          title: "Fuel Consumption",
          icon: Flame,
          body: (
            <div>
              <KV label="Distance Today" value={`${rail?.fuelConsumption.distanceKm ?? 0} km`} />
              <KV label="Last Trip Duration" value={rail?.fuelConsumption.durationMin != null ? `${rail.fuelConsumption.durationMin} min` : "N/A"} />
              <KV label="Idling Waste Rate" value={`${rail?.fuelConsumption.wasteLph ?? 0} L/h`} />
              <KV label="CO₂ Estimate" value={rail?.fuelConsumption.co2KgEstimate != null ? `${rail.fuelConsumption.co2KgEstimate} kg` : "Not Reported"} />
            </div>
          ),
        };
      case "speed":
        return {
          title: "Speed",
          icon: Gauge,
          body: (
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded bg-slate-50 p-1.5 dark:bg-[#10213A]"><div className="text-[9px] text-slate-500">Current</div><div className="font-bold tabular-nums">{rail?.speed.currentKmh ?? vehicle.speedKmh} km/h</div></div>
              <div className="rounded bg-slate-50 p-1.5 dark:bg-[#10213A]"><div className="text-[9px] text-slate-500">Average</div><div className="font-bold tabular-nums">{rail?.speed.avgKmh ?? 0} km/h</div></div>
              <div className="rounded bg-slate-50 p-1.5 dark:bg-[#10213A]"><div className="text-[9px] text-slate-500">Max</div><div className="font-bold tabular-nums">{rail?.speed.maxKmh ?? 0} km/h</div></div>
            </div>
          ),
        };
      case "temperature":
        return {
          title: "Temperature",
          icon: Thermometer,
          body: (rail?.temperature.probes?.length ?? 0) > 0 ? (
            <div className="space-y-1">
              {rail!.temperature.probes.slice(0, 4).map((p) => (
                <div key={p.id} className="flex justify-between rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                  <span className="font-mono">{p.probeId}</span>
                  <span className={`font-bold ${p.isExcursion ? "text-red-700" : ""}`}>{p.tempC}°C</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10.5px] text-slate-500">No Temperature Sensor Found</p>
          ),
        };
      case "nearBy":
        return {
          title: "Near By",
          icon: MapPin,
          body: (rail?.nearBy?.length ?? 0) > 0 ? (
            <div className="space-y-1">
              {rail!.nearBy.map((g) => (
                <div key={g.id} className="flex justify-between text-[10.5px]"><span>{g.name}</span><span className="text-slate-500">{g.type}</span></div>
              ))}
            </div>
          ) : (
            <p className="text-[10.5px] text-slate-500">No geofence landmarks found.</p>
          ),
        };
      case "documents":
        return {
          title: `Documents (${rail?.documents?.length ?? 0})`,
          icon: FileText,
          body: (rail?.documents?.length ?? 0) > 0 ? (
            <div className="space-y-1">
              {rail!.documents.map((d) => (
                <div key={d.id} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate font-semibold">{d.name}</span>
                  <span className="shrink-0 font-mono text-slate-500">{d.expiryDate}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10.5px] text-slate-500">No Documents Found</p>
          ),
        };
      case "driverActivity":
        return {
          title: `Driver Activity (${rail?.driverActivity.totalDrivers ?? 0})`,
          icon: UserCheck,
          body: (rail?.driverActivity.logs?.length ?? 0) > 0 ? (
            <div className="space-y-1">
              {rail!.driverActivity.logs.map((l) => (
                <div key={l.id} className="flex justify-between text-[10px]">
                  <span className="font-semibold">{l.driverName}</span>
                  <span className="font-mono text-slate-500">{l.assignedAt}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10.5px] text-slate-500">No driver activity logs yet.</p>
          ),
        };
      case "tpms":
        return {
          title: `TPMS (${rail?.tpms?.length ?? 0})`,
          icon: BatteryCharging,
          body: (
            <table className="w-full text-[10px]">
              <thead><tr className="border-b text-left text-slate-500"><th>Tire</th><th>PSI</th><th>°C</th><th>V</th></tr></thead>
              <tbody>
                {(rail?.tpms ?? []).map((t) => (
                  <tr key={t.id} className="border-b last:border-b-0">
                    <td className="font-mono py-1">{t.position}</td>
                    <td className="tabular-nums">{t.pressurePsi ?? "—"}</td>
                    <td className="tabular-nums">{t.temperatureC ?? "—"}</td>
                    <td className="tabular-nums">{t.batteryV ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ),
        };
      case "ble":
        return {
          title: `BLE Tags (${rail?.ble?.length ?? 0})`,
          icon: Bluetooth,
          body: (
            <div className="space-y-1">
              {(rail?.ble ?? []).map((b) => (
                <div key={b.id} className="flex justify-between text-[10px]">
                  <span className="font-semibold">{b.name}</span>
                  <span className="text-slate-500">{b.code}</span>
                </div>
              ))}
            </div>
          ),
        };
      default:
        return null;
    }
  };

  return (
    <aside
      aria-label={`Vehicle widget rail for ${vehicle.registrationNumber}`}
      style={widthPx ? { width: `${widthPx}px` } : undefined}
      className="fixed inset-x-0 bottom-0 z-40 flex max-h-[62vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-slate-200 bg-slate-50 shadow-2xl lg:relative lg:inset-auto lg:h-full lg:max-h-none lg:w-[340px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:shadow-none dark:border-[#1E3354] dark:bg-[#081221]"
    >
      <div className="flex items-center justify-between gap-2 bg-[#0B1E3B] px-3 py-2 text-white">
        <div className="min-w-0">
          <div className="truncate font-mono text-xs font-bold">{vehicle.registrationNumber}</div>
          <div className="text-[10px] text-sky-200">
            {isSimple ? "Simple Mode · 5 Widgets" : `Widget Rail · ${orderedKeys.length} active`}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {!isSimple && (
            <button type="button" onClick={onOpenSettings} title="Configure tooltip & widgets" aria-label="Configure widgets" className="rounded p-1 hover:bg-white/15 cursor-pointer">
              <Settings className="h-3.5 w-3.5" />
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Close vehicle widget rail" className="rounded p-1 hover:bg-white/15 cursor-pointer">
            <PanelRightClose className="hidden h-4 w-4 lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2 text-xs">
        {orderedKeys.map((key) => {
          const def = renderWidget(key);
          if (!def) return null;
          const Icon = def.icon;
          const isCollapsed = Boolean(collapsed[key]);
          const isPinned = pinned.has(key);
          return (
            <section
              key={key}
              aria-label={def.title}
              className={`overflow-hidden rounded-xl border bg-white dark:bg-[#0F1E35] ${
                isPinned ? "border-[#1D4ED8]" : "border-slate-200 dark:border-[#1E3354]"
              }`}
            >
              <div className="flex items-center justify-between gap-1 border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                <button
                  type="button"
                  onClick={() => setCollapsed((p) => ({ ...p, [key]: !isCollapsed }))}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                  <span className="truncate">{def.title}</span>
                  <ChevronDown className={`ml-auto h-3 w-3 shrink-0 text-slate-500 transition-transform ${isCollapsed ? "-rotate-90" : ""}`} />
                </button>
                {!isSimple && (
                  <div className="flex shrink-0 items-center gap-0.5 text-slate-500">
                    <button
                      type="button"
                      title={isPinned ? "Unpin widget" : "Pin to top"}
                      aria-label={`${isPinned ? "Unpin" : "Pin"} ${def.title}`}
                      onClick={() =>
                        setPinned((prev) => {
                          const next = new Set(prev);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                      className={`rounded p-0.5 hover:bg-slate-200/70 cursor-pointer ${isPinned ? "text-[#1D4ED8]" : ""}`}
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button type="button" title="Move up" aria-label={`Move ${def.title} up`} onClick={() => moveWidget(key, -1)} className="rounded p-0.5 hover:bg-slate-200/70 cursor-pointer">
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button type="button" title="Move down" aria-label={`Move ${def.title} down`} onClick={() => moveWidget(key, 1)} className="rounded p-0.5 hover:bg-slate-200/70 cursor-pointer">
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button type="button" title="Hide widget" aria-label={`Hide ${def.title}`} onClick={() => toggleHide(key)} className="rounded p-0.5 hover:bg-slate-200/70 cursor-pointer">
                      <EyeOff className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
              {!isCollapsed && <div className="p-2.5">{def.body}</div>}
            </section>
          );
        })}

        {!isSimple && hiddenWidgets.length > 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-2 text-[10px] dark:border-[#1E3354] dark:bg-[#0F1E35]">
            <div className="mb-1 font-semibold text-slate-600 dark:text-slate-300">Hidden Widgets ({hiddenWidgets.length})</div>
            <div className="flex flex-wrap gap-1">
              {hiddenWidgets.map((hk) => (
                <button
                  key={hk}
                  type="button"
                  onClick={() => toggleHide(hk)}
                  className="rounded border border-slate-200 px-1.5 py-0.5 font-semibold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer dark:border-[#1E3354]"
                >
                  + {hk}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
