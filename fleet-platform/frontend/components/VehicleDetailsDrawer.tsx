"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import useSWR from "swr";
import {
  BatteryCharging,
  Check,
  Copy,
  FileText,
  Fuel,
  Gauge,
  Lock,
  MapPin,
  Navigation,
  PanelRightClose,
  Play,
  Plus,
  Radio,
  ShieldAlert,
  Thermometer,
  Truck,
  Unlock,
  X,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders, type TrackingVehicle, type VehicleStatus } from "@/lib/api";
import { maskImei, resolveHeading } from "@/lib/map-markers";

const STATUS_DOT: Record<VehicleStatus, string> = {
  RUNNING: "bg-[#22c55e]",
  IDLE: "bg-[#f59e0b]",
  STOPPED: "bg-[#ef4444]",
  INACTIVE: "bg-[#64748b]",
  NO_DATA: "bg-[#94a3b8]",
};

const CONTROL_ROLES = new Set(["SUPER_ADMIN", "OWNER", "ADMIN", "MANAGER", "DISPATCHER", "OPERATOR"]);

type DrawerTab =
  | "overview"
  | "trip"
  | "location"
  | "device"
  | "fuel"
  | "sensors"
  | "security"
  | "docs";

type TripPreset = "today" | "24h" | "yesterday" | "week" | "lastWeek" | "month" | "lastMonth" | "custom";

interface VehicleDetailPayload {
  vehicle?: {
    id: string;
    registrationNumber: string;
    name: string;
    make?: string | null;
    model?: string | null;
    year?: number | null;
    vin?: string | null;
    fuelType?: string;
    isEv?: boolean;
    tankCapacityL?: number | null;
    odometerKm?: number;
    engineHourHrs?: number | null;
    externalBatteryVoltage?: number | null;
    installationDate?: string | null;
    vehicleGroup?: string | null;
    gpsDevice?: {
      id: string;
      model?: string | null;
      serialNumber?: string | null;
      protocol?: string | null;
      imei?: string | null;
      imeiMasked?: string | null;
      isOnline?: boolean;
      isFaulty?: boolean;
      hasElock?: boolean;
      lastCommunicationAt?: string | null;
      createdAt?: string | null;
      heartbeat?: { status: string; expectedIntervalSec: number; lastHeartbeatAt: string | null; missedHeartbeats: number } | null;
      simCards?: Array<{ id: string; iccid: string | null; phoneNumber: string | null; carrier: string; apn: string; status: string; dataUsedMb: number; dataLimitMb: number }>;
      errorLogs?: Array<{ id: string; errorCode: string; description: string; at: string }>;
    } | null;
    drivers?: Array<{ id: string; name: string; phone?: string | null; licenseNumber?: string }>;
    driverAssignments?: Array<{ id: string; assignedAt: string; unassignedAt?: string | null; driver: { name: string } }>;
    fuelRecords?: Array<{ id: string; type: string; liters: number; costAud: number; source: string; at: string; notes?: string | null }>;
    trips?: Array<{ id: string; code: string; startAt: string; endAt: string | null; startAddress?: string; endAddress?: string; startLat?: number; startLon?: number; endLat?: number; endLon?: number; distanceKm: number; maxSpeed: number; avgSpeed: number; idleMin?: number; classification: string }>;
    positions?: Array<{ id: string; latitude: number; longitude: number; altitude: number; speedKmh: number; course: number; ignition: boolean; valid: boolean; dataSource: string; fixTime: string; attributes?: Record<string, unknown> | null }>;
    alerts?: Array<{ id: string; title?: string; message?: string; type?: string; severity: string; occurredAt: string }>;
    commandLogs?: Array<{ id: string; commandType: string; status: string; engineDispatched: boolean; sentBy: string | null; sentAt: string; notes: string | null }>;
    sensorBindings?: Array<{ id: string; active: boolean; connectionType: string; readingType: string; unit: string | null; channelNo: number; sensorCatalog: { code: string; name: string; category: string } }>;
    temperatureReadings?: Array<{ id: string; probeId: string; tempC: number; thresholdMaxC: number; isExcursion: boolean; at: string }>;
    obdReadings?: Array<{ id: string; rpm: number; engineTempC: number; batteryVoltage: number; dtcCodes: string[]; at: string }>;
    technicianTasks?: Array<{ id: string; title: string; status: string; scheduledFor: string }>;
  };
  documents?: Array<{ id: string; name?: string; docType?: string; number?: string; status?: string; computedStatus?: string; expiryDate?: string | null; fileUrl?: string | null }>;
}

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function computeTripRange(preset: TripPreset, customFrom: string, customTo: string) {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (preset === "custom" && customFrom && customTo) {
    return { from: new Date(customFrom).toISOString(), to: new Date(customTo).toISOString() };
  }
  if (preset === "today") return { from: startOfDay(now).toISOString(), to: now.toISOString() };
  if (preset === "yesterday") {
    const y = startOfDay(new Date(now.getTime() - 86_400_000));
    return { from: y.toISOString(), to: new Date(y.getTime() + 86_399_000).toISOString() };
  }
  if (preset === "week") return { from: new Date(now.getTime() - 7 * 86_400_000).toISOString(), to: now.toISOString() };
  if (preset === "lastWeek") {
    return { from: new Date(now.getTime() - 14 * 86_400_000).toISOString(), to: new Date(now.getTime() - 7 * 86_400_000).toISOString() };
  }
  if (preset === "month") return { from: new Date(now.getTime() - 30 * 86_400_000).toISOString(), to: now.toISOString() };
  if (preset === "lastMonth") {
    const firstThis = new Date(now.getFullYear(), now.getMonth(), 1);
    const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return { from: firstPrev.toISOString(), to: new Date(firstThis.getTime() - 1000).toISOString() };
  }
  return { from: new Date(now.getTime() - 86_400_000).toISOString(), to: now.toISOString() };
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

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-1.5 last:border-b-0 dark:border-[#1E3354]">
      <span className="text-[11px] text-slate-500">{label}</span>
      <span className={`text-right text-[11px] font-semibold text-slate-900 dark:text-slate-100 ${mono ? "font-mono" : ""}`}>
        {value}
      </span>
    </div>
  );
}

interface VehicleDetailsDrawerProps {
  vehicle: TrackingVehicle | null;
  widthPx?: number;
  nowMs?: number;
  onClose: () => void;
  onOpenPlayback: (vehicleId: string, preset?: TripPreset, from?: string, to?: string) => void;
  onSelectTripRoute?: (coords: Array<[number, number]>) => void;
  onVehicleMutated?: () => void;
}

export function VehicleDetailsDrawer({
  vehicle,
  widthPx,
  nowMs,
  onClose,
  onOpenPlayback,
  onSelectTripRoute,
  onVehicleMutated,
}: VehicleDetailsDrawerProps) {
  const currentNowMs = nowMs ?? 0;
  const [tab, setTab] = useState<DrawerTab>("overview");
  const [copied, setCopied] = useState(false);
  const [tripPreset, setTripPreset] = useState<TripPreset>("month");
  const [tripFrom, setTripFrom] = useState("");
  const [tripTo, setTripTo] = useState("");

  // Security OTP workflow state
  const [otpTarget, setOtpTarget] = useState<"engineStop" | "engineResume" | null>(null);
  const [otpChallenge, setOtpChallenge] = useState<{ challengeId: string; devPreviewCode?: string; note: string; movingWarning: boolean; deviceOnline: boolean } | null>(null);
  const [otpCode, setOtpCode] = useState("");
  const [cmdReason, setCmdReason] = useState("");
  const [movingOverride, setMovingOverride] = useState(false);
  const [cmdFeedback, setCmdFeedback] = useState<string | null>(null);
  const [submittingCmd, setSubmittingCmd] = useState(false);

  // Document inline create state
  const [showDocForm, setShowDocForm] = useState(false);
  const [newDoc, setNewDoc] = useState({ name: "", docType: "REGISTRATION", number: "", expiryDate: "" });
  const [docSaving, setDocSaving] = useState(false);

  const id = vehicle?.id ?? null;
  const isReal = Boolean(id && !id.startsWith("fallback-"));

  const { data: detail, mutate: mutateDetail } = useSWR<VehicleDetailPayload>(
    isReal ? `/api/vehicles/${id}` : null,
    jsonFetcher,
  );
  const tripRange = useMemo(
    () => (tab === "trip" && isReal ? computeTripRange(tripPreset, tripFrom, tripTo) : null),
    [tab, isReal, tripPreset, tripFrom, tripTo],
  );
  const { data: filteredTrips } = useSWR<{ trips?: NonNullable<VehicleDetailPayload["vehicle"]>["trips"] }>(
    tripRange && id
      ? `/api/trips?vehicleId=${encodeURIComponent(id)}&from=${encodeURIComponent(tripRange.from)}&to=${encodeURIComponent(tripRange.to)}&pageSize=25`
      : null,
    jsonFetcher,
  );
  const { data: bmsLatest } = useSWR<{ socPct?: number; sohPct?: number; voltage?: number; currentA?: number; capacityAh?: number; maxTempC?: number; cellVoltDiffMv?: number; chargerStatus?: string }>(
    isReal ? `/api/bms/latest?vehicleId=${id}` : null,
    jsonFetcher,
  );
  const { data: fuelLatest } = useSWR<{ type?: string; source?: string; liters?: number; costAud?: number }>(
    isReal ? `/api/fuel/latest/${id}` : null,
    jsonFetcher,
  );
  const { data: obdLatest } = useSWR<{ rpm?: number; engineTempC?: number; batteryVoltage?: number; dtcCodes?: string[] }>(
    isReal ? `/api/obd/latest/${id}` : null,
    jsonFetcher,
  );
  const { data: tempLatest } = useSWR<{ probeId?: string; tempC?: number; thresholdMaxC?: number; isExcursion?: boolean; at?: string }>(
    isReal ? `/api/temperature/latest/${id}` : null,
    jsonFetcher,
  );
  const { data: tyresData } = useSWR<{ items?: Array<{ id: string; serialNumber: string; position: string; pressurePsi: number | null; temperatureC: number | null; status?: string }> }>(
    isReal ? `/api/tyres?vehicleId=${id}` : null,
    jsonFetcher,
  );

  if (!vehicle) return null;

  const vMeta = detail?.vehicle;
  const driver = vMeta?.drivers?.[0] ?? null;
  const latestPos = vMeta?.positions?.[0] ?? null;
  const posAttrs = (latestPos?.attributes ?? {}) as Record<string, unknown>;
  const simCard = vMeta?.gpsDevice?.simCards?.[0] ?? null;
  const tripsList = tab === "trip" && filteredTrips?.trips ? filteredTrips.trips : (vMeta?.trips ?? []);
  const latestTrip = vMeta?.trips?.[0] ?? null;
  const role = getStoredRole();
  const canControl = !role || CONTROL_ROLES.has(role);

  const lastTs = vehicle.lastPositionAt ? new Date(vehicle.lastPositionAt).getTime() : NaN;
  const isStale = vehicle.status === "NO_DATA" || Number.isNaN(lastTs) || (currentNowMs > 0 && currentNowMs - lastTs > 15 * 60_000);

  const copyCoords = async () => {
    const txt = `${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const requestOtp = async (cmd: "engineStop" | "engineResume") => {
    setSubmittingCmd(true);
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
        setCmdFeedback(`OTP request denied (HTTP ${res.status}): ${(body as { message?: string }).message ?? "Unauthorized."}`);
        setOtpTarget(null);
        return;
      }
      setOtpChallenge(body as { challengeId: string; devPreviewCode?: string; note: string; movingWarning: boolean; deviceOnline: boolean });
    } catch {
      setCmdFeedback("Unable to request OTP challenge from FleetPulse API.");
      setOtpTarget(null);
    } finally {
      setSubmittingCmd(false);
    }
  };

  const submitVerifiedCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpTarget || !otpChallenge) return;
    setSubmittingCmd(true);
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
          notes: cmdReason.trim() || `Submitted from Tracking Workspace (${otpTarget})`,
          challengeId: otpChallenge.challengeId,
          otpCode: otpCode.trim(),
          confirmMovingOverride: movingOverride,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCmdFeedback(`Command rejected (HTTP ${res.status}): ${(body as { message?: string }).message ?? "Verification failed."}`);
      } else {
        const resData = body as { lifecycleStage?: string; status?: string; engineDispatched?: boolean; executedConfirmed?: boolean };
        setCmdFeedback(
          resData.engineDispatched
            ? `Stage: ${resData.lifecycleStage ?? "DELIVERED_TO_ENGINE"} (${resData.status}). Hardware execution NOT yet confirmed — awaiting device ACK.`
            : `Stage: ${resData.lifecycleStage ?? "ACCEPTED_LOCAL_QUEUE"} (${resData.status}). Device/engine dispatch did NOT occur; no relay action executed.`,
        );
        setOtpTarget(null);
        setOtpChallenge(null);
        setOtpCode("");
        setCmdReason("");
        await mutateDetail();
        onVehicleMutated?.();
      }
    } catch {
      setCmdFeedback("Unable to reach FleetPulse command API. No command was sent.");
    } finally {
      setSubmittingCmd(false);
    }
  };

  const handleAddDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDoc.name.trim() || !newDoc.number.trim() || !newDoc.expiryDate) return;
    setDocSaving(true);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/documents`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          ownerType: "VEHICLE",
          ownerId: vehicle.id,
          name: newDoc.name.trim(),
          docType: newDoc.docType,
          number: newDoc.number.trim(),
          expiryDate: newDoc.expiryDate,
        }),
      });
      if (res.ok) {
        setNewDoc({ name: "", docType: "REGISTRATION", number: "", expiryDate: "" });
        setShowDocForm(false);
        await mutateDetail();
      }
    } finally {
      setDocSaving(false);
    }
  };

  const tabs: Array<{ id: DrawerTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "Overview", icon: Navigation },
    { id: "trip", label: "Trip", icon: Gauge },
    { id: "location", label: "Location", icon: MapPin },
    { id: "device", label: "Device", icon: Radio },
    { id: "fuel", label: "Fuel", icon: Fuel },
    { id: "sensors", label: "Sensors", icon: BatteryCharging },
    { id: "security", label: "Security", icon: ShieldAlert },
    { id: "docs", label: "Docs", icon: FileText },
  ];

  const todayDist = (vMeta?.trips ?? [])
    .filter((t) => t.startAt.slice(0, 10) === new Date().toISOString().slice(0, 10))
    .reduce((s, t) => s + (t.distanceKm || 0), 0);

  return (
    <aside
      aria-label={`Vehicle details for ${vehicle.registrationNumber}`}
      style={widthPx ? { width: `${widthPx}px` } : undefined}
      className="fixed inset-y-2 right-2 z-40 flex w-[calc(100%-1rem)] max-w-[420px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl lg:relative lg:inset-auto lg:h-full lg:w-[390px] lg:max-w-none lg:shrink-0 lg:rounded-none lg:border-y-0 lg:border-r-0 lg:shadow-none dark:border-[#1E3354] dark:bg-[#0B182C]"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 bg-[#0B1E3B] px-3.5 py-2.5 text-white dark:border-[#1E3354]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[vehicle.status]}`} />
            <h2 className="truncate font-mono text-sm font-bold">{vehicle.registrationNumber}</h2>
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase">{vehicle.status}</span>
            <span className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${isStale ? "bg-amber-500/25 text-amber-200" : "bg-emerald-500/25 text-emerald-200"}`}>
              {isStale ? "STALE" : "LIVE"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-sky-200">{vehicle.name}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onOpenPlayback(vehicle.id, "week")}
            title="Open integrated Playback panel"
            className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-blue-600 cursor-pointer"
          >
            <Play className="h-3 w-3" /> Playback
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close vehicle details"
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <PanelRightClose className="hidden h-4 w-4 lg:block" />
            <X className="h-4 w-4 lg:hidden" />
          </button>
        </div>
      </div>

      {/* 8 Internal Tabs */}
      <div className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? "bg-[#0B1E3B] text-white"
                  : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-[#183155]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 text-xs">
        {tab === "overview" && (
          <div className="space-y-2.5">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0B1E3B] text-white">
                <Truck className="h-6 w-6 text-[#38BDF8]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-slate-900 dark:text-white">
                  {[vehicle.make ?? vMeta?.make, vehicle.model ?? vMeta?.model].filter(Boolean).join(" ") || vehicle.name}
                </div>
                <div className="text-[10.5px] text-slate-500">
                  {vehicle.companyName} · {vehicle.branchName}
                </div>
                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                  {vehicle.latitude.toFixed(5)}, {vehicle.longitude.toFixed(5)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                <span className="text-[9.5px] text-slate-500">Speed</span>
                <div className="text-sm font-bold tabular-nums">{vehicle.speedKmh.toFixed(0)} km/h</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                <span className="text-[9.5px] text-slate-500">Heading</span>
                <div className="text-sm font-bold tabular-nums">
                  {(() => {
                    const h = resolveHeading(vehicle.heading, vehicle.status, vehicle.speedKmh, vehicle.lastPositionAt);
                    return h !== null ? `${Math.round(h)}°` : "N/A";
                  })()}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                <span className="text-[9.5px] text-slate-500">Today Dist</span>
                <div className="text-sm font-bold tabular-nums">{todayDist.toFixed(1)} km</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-[#1E3354]">
              <Row label="Current Driver" value={driver?.name ?? vehicle.assignedDriverName ?? "Unassigned"} />
              <Row label="Ignition" value={latestPos ? (latestPos.ignition ? "ON" : "OFF") : vehicle.status === "NO_DATA" ? "Not Reported" : vehicle.status === "RUNNING" || vehicle.status === "IDLE" ? "ON (inferred)" : "OFF"} />
              <Row label="Total Distance (Odo)" value={`${(vehicle.odometerKm ?? vMeta?.odometerKm ?? 0).toLocaleString()} km`} />
              <Row label="Current / Last Trip" value={latestTrip ? `${latestTrip.code} (${latestTrip.distanceKm.toFixed(1)} km)` : "No trips logged"} mono />
              <Row label="Connectivity" value={vehicle.isFaulty ? "FAULTY" : vehicle.isOnline || vMeta?.gpsDevice?.isOnline ? "ONLINE" : "OFFLINE"} />
              <Row label="External Voltage" value={(vehicle.externalBatteryVoltage ?? vMeta?.externalBatteryVoltage ?? obdLatest?.batteryVoltage) != null ? `${vehicle.externalBatteryVoltage ?? vMeta?.externalBatteryVoltage ?? obdLatest?.batteryVoltage} V` : "Not Reported"} />
              <Row label="Last GPS Update" value={vehicle.lastPositionAt ? vehicle.lastPositionAt.slice(0, 19).replace("T", " ") + " UTC" : "No GPS data"} mono />
            </div>

            <Link
              href={`/vehicles/${vehicle.id}`}
              className="block w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-center text-[11px] font-semibold text-[#0B1E3B] hover:bg-slate-100 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-sky-200"
            >
              Open Full Asset Configuration →
            </Link>
          </div>
        )}

        {tab === "trip" && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1">
              <select
                aria-label="Trip date range"
                value={tripPreset}
                onChange={(e) => setTripPreset(e.target.value as TripPreset)}
                className="flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-[#1E3354] dark:bg-[#10213A]"
              >
                <option value="today">Today</option>
                <option value="24h">Last 24 hours</option>
                <option value="yesterday">Yesterday</option>
                <option value="week">This week</option>
                <option value="lastWeek">Last week</option>
                <option value="month">This month</option>
                <option value="lastMonth">Last month</option>
                <option value="custom">Custom range</option>
              </select>
              <button
                type="button"
                onClick={() => onOpenPlayback(vehicle.id, tripPreset, tripFrom, tripTo)}
                className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2.5 py-1 text-[10.5px] font-semibold text-white cursor-pointer"
              >
                <Play className="h-3 w-3" /> Replay Bar
              </button>
            </div>
            {tripPreset === "custom" && (
              <div className="grid grid-cols-2 gap-1.5">
                <input type="datetime-local" value={tripFrom} onChange={(e) => setTripFrom(e.target.value)} className="rounded border px-2 py-1 text-[10px] dark:border-[#1E3354] dark:bg-[#10213A]" />
                <input type="datetime-local" value={tripTo} onChange={(e) => setTripTo(e.target.value)} className="rounded border px-2 py-1 text-[10px] dark:border-[#1E3354] dark:bg-[#10213A]" />
              </div>
            )}

            <div className="space-y-2">
              {tripsList.length === 0 ? (
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-center text-[11px] text-slate-500 dark:border-[#1E3354] dark:bg-[#10213A]">
                  No trips recorded in the selected date range.
                </p>
              ) : (
                tripsList.map((t) => (
                  <div
                    key={t.id}
                    className="space-y-1 rounded-lg border border-slate-200 p-2.5 hover:border-[#1D4ED8] dark:border-[#1E3354]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] font-bold">{t.code}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold dark:bg-[#10213A]">
                        {t.classification}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {t.startAt.slice(0, 16).replace("T", " ")} → {t.endAt ? t.endAt.slice(0, 16).replace("T", " ") : "Active"}
                    </div>
                    <div className="flex justify-between text-[10.5px] font-medium tabular-nums">
                      <span>{t.distanceKm.toFixed(1)} km</span>
                      <span>Avg {t.avgSpeed.toFixed(0)} / Max {t.maxSpeed.toFixed(0)} km/h</span>
                    </div>
                    {(t.startAddress || t.endAddress) && (
                      <div className="truncate text-[9.5px] text-slate-500">
                        {t.startAddress ?? "Origin"} → {t.endAddress ?? "Destination"}
                      </div>
                    )}
                    <div className="flex gap-1.5 pt-1">
                      {t.startLat != null && t.startLon != null && t.endLat != null && t.endLon != null && onSelectTripRoute && (
                        <button
                          type="button"
                          onClick={() => onSelectTripRoute([[t.startLon!, t.startLat!], [t.endLon!, t.endLat!]])}
                          className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer dark:border-[#1E3354]"
                        >
                          Show Endpoints
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenPlayback(vehicle.id, "custom", t.startAt.slice(0, 16), (t.endAt ?? new Date().toISOString()).slice(0, 16))}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[10px] font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]"
                      >
                        Replay Trip
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === "location" && (
          <div className="space-y-2.5">
            {isStale && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                Showing last-known / stale GPS location ({vehicle.status}). Not a real-time fix.
              </div>
            )}
            <div className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-[#1E3354]">
              <Row label="Latitude / Longitude" value={`${vehicle.latitude.toFixed(6)}, ${vehicle.longitude.toFixed(6)}`} mono />
              <Row label="Branch / Site Context" value={vehicle.branchName} />
              <Row label="GPS Fix Validity" value={latestPos ? (latestPos.valid ? "VALID" : "INVALID") : "Not Reported"} />
              <Row label="Accuracy / HDOP" value={posAttrs.accuracy != null ? `${String(posAttrs.accuracy)} m` : posAttrs.hdop != null ? `HDOP ${String(posAttrs.hdop)}` : "Not Reported"} />
              <Row label="Satellites" value={posAttrs.satellites != null ? String(posAttrs.satellites) : "Not Reported"} />
              <Row label="Altitude" value={latestPos ? `${latestPos.altitude.toFixed(1)} m` : "Not Reported"} />
              <Row label="Heading / Speed" value={`${resolveHeading(vehicle.heading, vehicle.status, vehicle.speedKmh, vehicle.lastPositionAt) ?? "N/A"}° · ${vehicle.speedKmh.toFixed(1)} km/h`} />
              <Row label="Network / RSSI" value={posAttrs.rssi != null ? `${String(posAttrs.rssi)}%` : "Not Reported"} />
              <Row label="Last Comm Time" value={vMeta?.gpsDevice?.lastCommunicationAt ? vMeta.gpsDevice.lastCommunicationAt.slice(0, 19).replace("T", " ") + " UTC" : "Not Reported"} mono />
            </div>

            <button
              type="button"
              onClick={() => void copyCoords()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Coordinates Copied" : "Copy Lat/Lon Coordinates"}
            </button>

            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                Recent Position History ({vMeta?.positions?.length ?? 0})
              </div>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {(vMeta?.positions ?? []).slice(0, 12).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded border border-slate-100 px-2 py-1 text-[10px] font-mono dark:border-[#1E3354]">
                    <span>{p.fixTime.slice(5, 19).replace("T", " ")}</span>
                    <span>{p.speedKmh.toFixed(0)} km/h · {p.ignition ? "IGN" : "OFF"}</span>
                    <span className="text-slate-400">{p.dataSource}</span>
                  </div>
                ))}
                {(vMeta?.positions?.length ?? 0) === 0 && (
                  <p className="text-[11px] text-slate-500">No historical positions stored yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "device" && (
          <div className="space-y-2.5">
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10.5px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              IMEI, SIM, and ICCID are masked. Credentials and APN passwords are never returned to the tracking UI.
            </p>
            <div className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-[#1E3354]">
              <Row label="Model" value={vehicle.deviceModel ?? vMeta?.gpsDevice?.model ?? "Not Paired"} />
              <Row label="Protocol" value={vehicle.protocol ?? vMeta?.gpsDevice?.protocol ?? "N/A"} mono />
              <Row label="Device Serial ID" value={vMeta?.gpsDevice?.serialNumber ?? vehicle.deviceSerialNumber ?? "Not Reported"} mono />
              <Row label="IMEI (Masked)" value={maskImei(vMeta?.gpsDevice?.imeiMasked ?? vehicle.imei)} mono />
              <Row label="SIM (Masked)" value={maskImei(simCard?.phoneNumber ?? vehicle.simMasked)} mono />
              <Row label="ICCID (Masked)" value={maskImei(simCard?.iccid)} mono />
              <Row label="APN (Non-secret)" value={simCard?.apn ?? vehicle.apn ?? "Not Reported"} mono />
              <Row label="Heartbeat Status" value={vMeta?.gpsDevice?.heartbeat?.status ?? (vMeta?.gpsDevice?.isOnline ? "ONLINE" : "NEVER_CONNECTED")} />
              <Row label="Missed Heartbeats" value={vMeta?.gpsDevice?.heartbeat ? String(vMeta.gpsDevice.heartbeat.missedHeartbeats) : "N/A"} />
              <Row label="Firmware / Signal" value={`${typeof posAttrs.firmware === "string" ? posAttrs.firmware : "Not Reported"} · ${posAttrs.rssi != null ? `${String(posAttrs.rssi)}%` : "N/A"}`} />
              <Row label="Battery (Int / Ext)" value={`${posAttrs.batteryLevel != null ? `${String(posAttrs.batteryLevel)}%` : "N/A"} / ${(vehicle.externalBatteryVoltage ?? vMeta?.externalBatteryVoltage) != null ? `${vehicle.externalBatteryVoltage ?? vMeta?.externalBatteryVoltage}V` : "N/A"}`} />
              <Row label="Installed At" value={vMeta?.installationDate ? vMeta.installationDate.slice(0, 10) : "Not Recorded"} mono />
            </div>

            {(vMeta?.gpsDevice?.errorLogs?.length ?? 0) > 0 && (
              <div>
                <div className="mb-1 text-[10.5px] font-bold text-red-700">Recent Diagnostics / Errors</div>
                <div className="space-y-1">
                  {vMeta!.gpsDevice!.errorLogs!.map((el) => (
                    <div key={el.id} className="rounded border border-red-100 bg-red-50 px-2 py-1 text-[10px] text-red-900">
                      <span className="font-mono font-bold">{el.errorCode}</span> · {el.description}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Link href={`/troubleshooting?q=${encodeURIComponent(vehicle.registrationNumber)}`} className="flex-1 rounded-lg bg-[#0B1E3B] py-1.5 text-center text-[11px] font-semibold text-white">
                Diagnose Device
              </Link>
              <Link href="/devices/mapping" className="flex-1 rounded-lg border border-slate-200 py-1.5 text-center text-[11px] font-semibold dark:border-[#1E3354]">
                Protocol Map
              </Link>
            </div>
          </div>
        )}

        {tab === "fuel" && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-[#1E3354]">
              <Row label="Fuel Type" value={vehicle.fuelType ?? vMeta?.fuelType ?? "N/A"} />
              <Row label="Tank Capacity" value={vehicle.tankCapacityL ?? vMeta?.tankCapacityL ? `${vehicle.tankCapacityL ?? vMeta?.tankCapacityL} L` : "Not Configured"} />
              <Row label="Last Fuel Event" value={fuelLatest ? `${fuelLatest.type ?? "LOG"} · ${fuelLatest.liters ?? 0} L` : "Not Supported / No Logs"} />
              <Row label="Last Cost" value={fuelLatest?.costAud !== undefined ? `A$${fuelLatest.costAud.toFixed(2)}` : "N/A"} />
              <Row label="Engine RPM" value={obdLatest?.rpm !== undefined ? String(obdLatest.rpm) : "Not Supported"} />
              <Row label="Engine Temp" value={obdLatest?.engineTempC !== undefined ? `${obdLatest.engineTempC}°C` : "Not Supported"} />
              <Row label="Engine Hours" value={vMeta?.engineHourHrs != null ? `${vMeta.engineHourHrs} hrs` : "Not Reported"} />
              <Row label="Battery Voltage" value={obdLatest?.batteryVoltage !== undefined ? `${obdLatest.batteryVoltage} V` : "Not Supported"} />
              <Row label="DTC Codes" value={obdLatest?.dtcCodes?.length ? obdLatest.dtcCodes.join(", ") : "None"} />
            </div>

            <div>
              <div className="mb-1 text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                Recent Fuel & Refill Events ({vMeta?.fuelRecords?.length ?? 0})
              </div>
              {(vMeta?.fuelRecords?.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-500">Not Supported / no fuel records logged for this vehicle.</p>
              ) : (
                <div className="space-y-1">
                  {vMeta!.fuelRecords!.slice(0, 8).map((fr) => (
                    <div key={fr.id} className="flex items-center justify-between rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                      <span className="font-semibold">{fr.type}</span>
                      <span className="font-mono tabular-nums">{fr.liters} L · A${fr.costAud.toFixed(2)}</span>
                      <span className="text-slate-400">{fr.at.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "sensors" && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold">
                <BatteryCharging className="h-3.5 w-3.5 text-[#22c55e]" /> EV Battery (BMS)
              </div>
              {bmsLatest ? (
                <div className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                  <Row label="SOC / SOH" value={`${bmsLatest.socPct ?? "N/A"}% / ${bmsLatest.sohPct ?? "N/A"}%`} />
                  <Row label="Pack Voltage / Current" value={`${bmsLatest.voltage ?? "N/A"} V / ${bmsLatest.currentA ?? "N/A"} A`} />
                  <Row label="Max Cell Temp" value={bmsLatest.maxTempC !== undefined ? `${bmsLatest.maxTempC}°C` : "N/A"} />
                  <Row label="Cell Volt Diff" value={bmsLatest.cellVoltDiffMv !== undefined ? `${bmsLatest.cellVoltDiffMv} mV` : "N/A"} />
                  <Row label="Charger Status" value={bmsLatest.chargerStatus ?? "N/A"} />
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">Not Supported — no EV BMS telemetry for this vehicle.</p>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center gap-1.5 text-[11px] font-bold">
                <Thermometer className="h-3.5 w-3.5 text-[#0EA5E9]" /> Temperature & Cold-Chain
              </div>
              {tempLatest ? (
                <div className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                  <Row label={`Probe (${tempLatest.probeId ?? "PROBE"})`} value={`${tempLatest.tempC}°C ${tempLatest.isExcursion ? "⚠ EXCURSION" : "(OK)"}`} />
                  <Row label="Max Threshold" value={`${tempLatest.thresholdMaxC ?? "—"}°C`} />
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">Not Supported — no temperature probe readings.</p>
              )}
            </div>

            <div>
              <div className="mb-1 text-[11px] font-bold">Mounted Tyres (TPMS)</div>
              {(tyresData?.items?.length ?? 0) > 0 ? (
                <div className="space-y-1">
                  {tyresData!.items!.map((t) => (
                    <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                      <span className="font-mono text-[10px] font-semibold">{t.serialNumber} · {t.position}</span>
                      <span className="text-[10px] tabular-nums">
                        {t.pressurePsi !== null ? `${t.pressurePsi} PSI` : "N/A"} · {t.temperatureC !== null ? `${t.temperatureC}°C` : "N/A"}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">Not Supported — no TPMS tyres mounted.</p>
              )}
            </div>

            <div>
              <div className="mb-1 text-[11px] font-bold">Configured Sensor Bindings ({vMeta?.sensorBindings?.length ?? 0})</div>
              {(vMeta?.sensorBindings?.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-500">No sensors bound yet. Configure in Vehicle Workspace.</p>
              ) : (
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {vMeta!.sensorBindings!.map((sb) => (
                    <div key={sb.id} className="flex items-center justify-between rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                      <span className="truncate font-semibold">{sb.sensorCatalog.name}</span>
                      <span className="font-mono text-slate-500">{sb.connectionType} · CH{sb.channelNo}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "security" && (
          <div className="space-y-2.5">
            <div className="rounded-xl border border-slate-200 px-3 py-1.5 dark:border-[#1E3354]">
              <Row label="Immobilizer State" value={vehicle.isImmobilized ? "IMMOBILIZED (ON)" : "NORMAL (OFF)"} />
              <Row label="Device Connectivity" value={vMeta?.gpsDevice?.isOnline ? "ONLINE" : "OFFLINE (cannot ACK live)"} />
              <Row label="Speed Safety Check" value={vehicle.speedKmh >= 5 ? `MOVING (${vehicle.speedKmh.toFixed(0)} km/h)` : "SAFE / STATIONARY"} />
              <Row label="Open Alerts" value={String(vehicle.alertsCount)} />
            </div>

            <p className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10.5px] text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
              Commands require OTP verification and are logged immutably. FleetPulse distinguishes Accepted, Delivered to Engine, and Confirmed Executed — never claiming relay execution without hardware ACK.
            </p>

            {canControl ? (
              !otpChallenge ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submittingCmd}
                    onClick={() => void requestOtp("engineStop")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#b91c1c] py-2 text-[11px] font-semibold text-white hover:bg-red-800 cursor-pointer"
                  >
                    <Lock className="h-3.5 w-3.5" /> Immobilize
                  </button>
                  <button
                    type="button"
                    disabled={submittingCmd}
                    onClick={() => void requestOtp("engineResume")}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#15803d] py-2 text-[11px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" /> Release
                  </button>
                </div>
              ) : (
                <form onSubmit={(e) => void submitVerifiedCommand(e)} className="space-y-2 rounded-xl border border-amber-300 bg-amber-50/60 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                  <div className="font-bold text-slate-900 dark:text-white">
                    Verify OTP — {otpTarget === "engineStop" ? "Immobilize Engine" : "Release Engine"}
                  </div>
                  <p className="text-[10px] text-slate-600 dark:text-slate-300">{otpChallenge.note}</p>
                  {otpChallenge.devPreviewCode && (
                    <div className="rounded bg-white px-2 py-1 font-mono text-[11px] font-bold text-[#0B1E3B] dark:bg-[#0B182C] dark:text-sky-200">
                      Local Dev OTP: {otpChallenge.devPreviewCode}
                    </div>
                  )}
                  <input
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="Enter 6-digit OTP"
                    className="w-full rounded border bg-white px-2.5 py-1.5 font-mono text-xs dark:border-[#1E3354] dark:bg-[#0B182C]"
                  />
                  <input
                    required
                    value={cmdReason}
                    onChange={(e) => setCmdReason(e.target.value)}
                    placeholder="Operational reason (audited)"
                    className="w-full rounded border bg-white px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#0B182C]"
                  />
                  {otpChallenge.movingWarning && (
                    <label className="flex items-start gap-1.5 text-[10px] text-red-800 dark:text-red-300 cursor-pointer">
                      <input type="checkbox" checked={movingOverride} onChange={(e) => setMovingOverride(e.target.checked)} className="mt-0.5" />
                      Emergency override: vehicle last reported moving. I confirm operational safety review.
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { setOtpChallenge(null); setOtpTarget(null); }} className="flex-1 rounded border bg-white py-1.5 font-semibold cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C]">Cancel</button>
                    <button type="submit" disabled={submittingCmd || otpCode.length !== 6} className="flex-1 rounded bg-[#0B1E3B] py-1.5 font-semibold text-white disabled:opacity-50 cursor-pointer">Confirm & Submit</button>
                  </div>
                </form>
              )
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                Your role ({role}) has read-only access. Remote immobilization controls are hidden.
              </div>
            )}

            {cmdFeedback && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-[10.5px] text-slate-800 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                {cmdFeedback}
              </div>
            )}

            <div>
              <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                Command Audit History ({vMeta?.commandLogs?.length ?? 0})
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {(vMeta?.commandLogs ?? []).slice(0, 10).map((cl) => (
                  <div key={cl.id} className="rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                    <div className="flex justify-between font-mono">
                      <span className="font-bold">{cl.commandType}</span>
                      <span className="text-slate-500">{cl.status}</span>
                    </div>
                    <div className="text-[9.5px] text-slate-500">{cl.sentAt.slice(0, 16).replace("T", " ")} · {cl.sentBy ?? "operator"}</div>
                  </div>
                ))}
                {(vMeta?.commandLogs?.length ?? 0) === 0 && <p className="text-[11px] text-slate-500">No commands recorded.</p>}
              </div>
            </div>
          </div>
        )}

        {tab === "docs" && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-[11px] font-bold">Assigned Driver</div>
              <div className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                <Row label="Driver" value={driver?.name ?? "Unassigned"} />
                <Row label="Contact" value={canControl ? (driver?.phone ?? "N/A") : "Restricted"} mono />
                <Row label="License" value={driver?.licenseNumber ?? "N/A"} mono />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-bold">Vehicle Documents ({detail?.documents?.length ?? 0})</span>
                <button
                  type="button"
                  onClick={() => setShowDocForm((s) => !s)}
                  className="inline-flex items-center gap-0.5 rounded bg-[#0B1E3B] px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add
                </button>
              </div>
              {showDocForm && (
                <form onSubmit={(e) => void handleAddDoc(e)} className="mb-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <input required placeholder="Document name" value={newDoc.name} onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })} className="w-full rounded border bg-white px-2 py-1 text-[11px] dark:border-[#1E3354] dark:bg-[#0B182C]" />
                  <div className="grid grid-cols-2 gap-1.5">
                    <select value={newDoc.docType} onChange={(e) => setNewDoc({ ...newDoc, docType: e.target.value })} className="rounded border bg-white px-2 py-1 text-[10.5px] dark:border-[#1E3354] dark:bg-[#0B182C]">
                      <option value="REGISTRATION">Registration</option><option value="INSURANCE">Insurance</option><option value="FITNESS">Fitness</option><option value="PERMIT">Permit</option><option value="POLLUTION">Pollution</option>
                    </select>
                    <input required placeholder="Number" value={newDoc.number} onChange={(e) => setNewDoc({ ...newDoc, number: e.target.value })} className="rounded border bg-white px-2 py-1 text-[10.5px] dark:border-[#1E3354] dark:bg-[#0B182C]" />
                  </div>
                  <input required type="date" value={newDoc.expiryDate} onChange={(e) => setNewDoc({ ...newDoc, expiryDate: e.target.value })} className="w-full rounded border bg-white px-2 py-1 text-[10.5px] dark:border-[#1E3354] dark:bg-[#0B182C]" />
                  <button type="submit" disabled={docSaving} className="w-full rounded bg-[#1D4ED8] py-1 text-[10.5px] font-semibold text-white cursor-pointer">{docSaving ? "Saving..." : "Save Document"}</button>
                </form>
              )}
              {(detail?.documents?.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-500">No documents attached yet.</p>
              ) : (
                <div className="space-y-1">
                  {detail!.documents!.map((d) => {
                    const st = d.computedStatus ?? d.status ?? "VALID";
                    return (
                      <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354]">
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{d.name ?? d.docType ?? "Document"}</div>
                          <div className="font-mono text-[9.5px] text-slate-500">
                            {d.number ? `#${d.number} · ` : ""}{d.expiryDate ? d.expiryDate.slice(0, 10) : "—"}
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${
                          st === "EXPIRED" ? "bg-red-100 text-red-800" : st.includes("EXPIRING") ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                        }`}>
                          {st}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 text-[11px] font-bold">Driver Assignment History ({vMeta?.driverAssignments?.length ?? 0})</div>
              {(vMeta?.driverAssignments?.length ?? 0) === 0 ? (
                <p className="text-[11px] text-slate-500">No historical driver assignments logged.</p>
              ) : (
                <div className="space-y-1">
                  {vMeta!.driverAssignments!.slice(0, 5).map((da) => (
                    <div key={da.id} className="flex justify-between rounded border border-slate-100 px-2 py-1 text-[10px] dark:border-[#1E3354]">
                      <span className="font-semibold">{da.driver.name}</span>
                      <span className="font-mono text-slate-500">{da.assignedAt.slice(0, 10)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
