"use client";

import { useState, type ReactNode } from "react";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Flame,
  Gauge,
  Info,
  Lock,
  MapPin,
  Route,
  Signal,
  Thermometer,
  ToggleRight,
} from "lucide-react";
import type { TrackingVehicle } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";
import { getVehicleTypeEntry } from "@/lib/vehicle-type-registry";

interface VehicleRailResponse {
  vehicleId: string;
  dataFreshness?: string;
  lastPositionAt?: string | null;
  summary?: {
    id: string;
    name: string;
    plate: string;
    status: string;
    speedKmh?: number;
    heading?: number;
    currentTripKm?: number;
    odometerKm?: number;
    driverName?: string | null;
    driverPhone?: string | null;
  };
  network?: {
    gsmStrength?: number | null;
    cellId?: string | null;
    networkMode?: string | null;
    operator?: string | null;
    networkType?: string | null;
  };
  location?: {
    address?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    lastFixTime?: string | null;
    accuracyM?: number | null;
  };
  deviceInfo?: {
    model?: string | null;
    protocol?: string | null;
    connected?: boolean;
    heartbeatStatus?: string | null;
    lastPacketAgeSec?: number | null;
    imeiMasked?: string | null;
    simMasked?: string | null;
    installationDate?: string | null;
  };
  todayActivity?: {
    runningMin?: number | null;
    idleMin?: number | null;
    stopMin?: number | null;
    inactiveMin?: number | null;
    workHours?: number | null;
    lastStopAt?: string | null;
    lastStopAddress?: string | null;
  };
  deviceParams?: {
    altitudeM?: number | null;
    hdop?: number | null;
    satellites?: number | null;
  };
}

interface VehicleDetailPanelProps {
  vehicle: TrackingVehicle | null;
  open: boolean;
  nowMs?: number;
  onToggleOpen: () => void;
  onOpenShare?: () => void;
  onToggleFollow?: () => void;
  onOpenSettings?: () => void;
  onFocusSearch?: () => void;
  onNotify?: (message: string) => void;
}

const NOT_REPORTED = "Not reported";
const HW_UNAVAILABLE = "Not available — connect a physical device to enable this feature.";

const STATUS_BADGE_STYLE: Record<string, { label: string; className: string }> = {
  RUNNING: { label: "RUNNING", className: "bg-emerald-600 text-white" },
  IDLE: { label: "IDLE", className: "bg-amber-500 text-white" },
  STOPPED: { label: "STOPPED", className: "bg-red-600 text-white" },
  INACTIVE: { label: "INACTIVE", className: "bg-purple-600 text-white" },
  NO_DATA: { label: "NO DATA", className: "bg-slate-500 text-white" },
};

function formatDateTime(iso?: string | null): string {
  if (!iso) return NOT_REPORTED;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return NOT_REPORTED;
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

function formatAgeSec(sec?: number | null): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return NOT_REPORTED;
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  return `${hrs}h ${mins}m ago`;
}

function maskTail(val?: string | null): string | null {
  if (!val || val === "UNASSIGNED") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("••••")
    ? trimmed
    : trimmed.length > 4
      ? `••••${trimmed.slice(-4)}`
      : "••••";
}

function formatDurationMin(val?: number | null): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return NOT_REPORTED;
  const hrs = Math.floor(val / 60);
  const mins = Math.round(val % 60);
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m`;
  return `${mins} min`;
}

interface CollapsibleCardProps {
  id: string;
  title: string;
  icon: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

function CollapsibleCard({ id, title, icon, open, onToggle, children }: CollapsibleCardProps) {
  return (
    <section
      data-detail-card={id}
      className="border-b border-slate-200 dark:border-[#1E3354]"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
      >
        <span className="inline-flex items-center gap-1.5">
          {icon}
          {title}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        )}
      </button>
      {open && <div className="space-y-1.5 px-4 pb-3 pt-0.5 text-[11px]">{children}</div>}
    </section>
  );
}

function MetricRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  const isMissing = value === NOT_REPORTED;
  return (
    <div className="flex items-start justify-between gap-2">
      <dt className="shrink-0 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd
        className={`min-w-0 text-right ${
          isMissing
            ? "italic text-slate-400 dark:text-slate-500"
            : mono
              ? "font-mono font-semibold text-slate-900 tabular-nums dark:text-white"
              : "font-semibold text-slate-900 dark:text-white"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

const HARDWARE_FEATURES = [
  { key: "rpm", label: "RPM", icon: Gauge },
  { key: "fuel", label: "Fuel", icon: Flame },
  { key: "temperature", label: "Temperature", icon: Thermometer },
  { key: "sensors", label: "Sensors & I/O", icon: ToggleRight },
  { key: "immobilizer", label: "Immobilizer", icon: Lock },
] as const;

export function VehicleDetailPanel({
  vehicle,
  open,
  onToggleOpen,
  onNotify,
}: VehicleDetailPanelProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    location: true,
    movement: true,
    trip: true,
    network: true,
    device: true,
    activity: true,
  });

  const isFallback = Boolean(vehicle?.id?.startsWith("fallback-"));
  const railRes = useApiResource<VehicleRailResponse>(
    open && vehicle && !isFallback
      ? `/api/tracking/vehicles/${encodeURIComponent(vehicle.id)}/rail`
      : null,
    { refreshInterval: 15000, revalidateOnFocus: false },
  );

  const rail = railRes.data;
  const typeEntry = getVehicleTypeEntry(vehicle?.vehicleType);
  const statusInfo =
    STATUS_BADGE_STYLE[vehicle?.status ?? "INACTIVE"] ?? STATUS_BADGE_STYLE.INACTIVE;

  const lat = rail?.location?.latitude ?? vehicle?.latitude ?? null;
  const lng = rail?.location?.longitude ?? vehicle?.longitude ?? null;
  const hasCoords = lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);
  const coordsLabel = hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : NOT_REPORTED;
  const addressLabel =
    rail?.location?.address?.trim() ||
    (vehicle?.branchName ? `${vehicle.branchName}, Sydney NSW` : NOT_REPORTED);

  const speedVal = rail?.summary?.speedKmh ?? vehicle?.speedKmh ?? null;
  const headingVal = rail?.summary?.heading ?? vehicle?.heading ?? null;
  const altitudeVal = rail?.deviceParams?.altitudeM ?? null;
  const hdopVal = rail?.deviceParams?.hdop ?? null;

  const currentTripKm = rail?.summary?.currentTripKm;
  const tripDistanceLabel =
    typeof currentTripKm === "number" && currentTripKm > 0
      ? `${currentTripKm.toFixed(1)} km`
      : NOT_REPORTED;

  const gsmVal = rail?.network?.gsmStrength;
  const cellIdVal = rail?.network?.cellId;
  const netModeVal = rail?.network?.networkMode || rail?.network?.networkType || null;

  const imeiMasked = rail?.deviceInfo?.imeiMasked ?? maskTail(vehicle?.imei);
  const simMasked = rail?.deviceInfo?.simMasked ?? maskTail(vehicle?.simMasked);
  const modelLabel = rail?.deviceInfo?.model ?? vehicle?.deviceModel ?? NOT_REPORTED;
  const installDateLabel = rail?.deviceInfo?.installationDate ?? NOT_REPORTED;
  const lastCommLabel =
    rail?.deviceInfo?.lastPacketAgeSec !== null &&
    rail?.deviceInfo?.lastPacketAgeSec !== undefined
      ? formatAgeSec(rail.deviceInfo.lastPacketAgeSec)
      : rail?.lastPositionAt || vehicle?.lastPositionAt
        ? formatDateTime(rail?.lastPositionAt ?? vehicle?.lastPositionAt)
        : NOT_REPORTED;

  const toggleCard = (key: string) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCopyCoords = async () => {
    if (!hasCoords) return;
    const text = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.(`Coordinates copied: ${text}`);
    } catch {
      onNotify?.("Clipboard copy unavailable.");
    }
  };

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex items-start">
      {/* Slide handle: << when expanded, >> when collapsed */}
      <button
        type="button"
        data-testid="right-panel-toggle"
        onClick={onToggleOpen}
        aria-expanded={open}
        aria-label={open ? "Collapse vehicle details panel" : "Expand vehicle details panel"}
        title={open ? "Collapse panel" : "Expand panel"}
        style={{
          transform: open ? "translateX(-320px)" : "translateX(0px)",
          transition: "transform 300ms ease-in-out",
        }}
        className="pointer-events-auto absolute right-0 top-3 z-30 flex h-9 w-8 items-center justify-center rounded-l-lg border border-r-0 border-slate-300 bg-white font-mono text-xs font-bold text-slate-700 shadow-md hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C] dark:text-slate-100"
      >
        {open ? "<<" : ">>"}
      </button>

      {/* Fixed 320px right sliding panel (transform-only animation for zero CLS) */}
      <aside
        data-testid="vehicle-detail-panel"
        aria-hidden={!open}
        style={{
          width: "320px",
          transform: open ? "translateX(0px)" : "translateX(100%)",
          transition: "transform 300ms ease-in-out",
        }}
        className={`pointer-events-auto flex h-full w-[320px] flex-col overflow-hidden border-l border-slate-200 bg-white dark:border-[#1E3354] dark:bg-[#0B182C] ${
          open ? "shadow-2xl" : "shadow-none"
        }`}
      >
        {!vehicle ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            <Info className="mb-2 h-6 w-6 text-slate-400" aria-hidden="true" />
            Select a vehicle from the list or map to view real telemetry.
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto text-xs">
            {/* Header: Name, Registration, Emoji, Status Badge, Last Update */}
            <div className="shrink-0 border-b border-slate-200 bg-slate-50/70 px-4 py-3 dark:border-[#1E3354] dark:bg-[#10213A]">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-2xl shadow-xs dark:border-[#1E3354] dark:bg-[#0B182C]"
                    role="img"
                    aria-label={typeEntry.label}
                  >
                    {typeEntry.emoji}
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {vehicle.name}
                    </h2>
                    <p className="truncate font-mono text-[11px] font-semibold text-blue-700 dark:text-sky-300">
                      {vehicle.registrationNumber}
                    </p>
                  </div>
                </div>
                <span
                  data-testid="detail-status-badge"
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold tracking-wide ${statusInfo.className}`}
                >
                  {statusInfo.label}
                </span>
              </div>
              <p className="mt-2 font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
                Updated: {formatDateTime(rail?.lastPositionAt ?? vehicle.lastPositionAt)}
              </p>
            </div>

            {railRes.isInitialLoad && (
              <div className="border-b border-slate-200 bg-blue-50/60 px-4 py-1.5 text-[10.5px] text-blue-700 dark:border-[#1E3354] dark:bg-blue-950/30 dark:text-sky-200">
                Loading live vehicle telemetry...
              </div>
            )}

            {/* 1. Location Card */}
            <CollapsibleCard
              id="location"
              title="Location"
              icon={<MapPin className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />}
              open={expanded.location}
              onToggle={() => toggleCard("location")}
            >
              <dl className="space-y-1.5">
                <MetricRow label="Address" value={addressLabel} />
                <MetricRow label="Coordinates" value={coordsLabel} mono />
              </dl>
              <button
                type="button"
                data-testid="copy-coordinates-button"
                disabled={!hasCoords}
                onClick={() => void handleCopyCoords()}
                className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200"
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                Copy coordinates
              </button>
            </CollapsibleCard>

            {/* 2. Movement Card */}
            <CollapsibleCard
              id="movement"
              title="Movement"
              icon={<Activity className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />}
              open={expanded.movement}
              onToggle={() => toggleCard("movement")}
            >
              <dl className="space-y-1.5">
                <MetricRow
                  label="Speed"
                  value={
                    typeof speedVal === "number" && Number.isFinite(speedVal)
                      ? `${speedVal.toFixed(1)} km/h`
                      : NOT_REPORTED
                  }
                  mono
                />
                <MetricRow
                  label="Heading"
                  value={
                    typeof headingVal === "number" && Number.isFinite(headingVal)
                      ? `${Math.round(headingVal)}°`
                      : NOT_REPORTED
                  }
                  mono
                />
                <MetricRow
                  label="Altitude"
                  value={
                    typeof altitudeVal === "number" && Number.isFinite(altitudeVal)
                      ? `${Math.round(altitudeVal)} m`
                      : NOT_REPORTED
                  }
                  mono
                />
                <MetricRow
                  label="HDOP"
                  value={
                    typeof hdopVal === "number" && Number.isFinite(hdopVal)
                      ? hdopVal.toFixed(1)
                      : NOT_REPORTED
                  }
                  mono
                />
              </dl>
            </CollapsibleCard>

            {/* 3. Trip Card */}
            <CollapsibleCard
              id="trip"
              title="Trip"
              icon={<Route className="h-3.5 w-3.5 text-indigo-600" aria-hidden="true" />}
              open={expanded.trip}
              onToggle={() => toggleCard("trip")}
            >
              <dl className="space-y-1.5">
                <MetricRow label="Current Trip Distance" value={tripDistanceLabel} mono />
                <MetricRow label="Trip Start Time" value={NOT_REPORTED} />
              </dl>
            </CollapsibleCard>

            {/* 4. Network Card */}
            <CollapsibleCard
              id="network"
              title="Network"
              icon={<Signal className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />}
              open={expanded.network}
              onToggle={() => toggleCard("network")}
            >
              <dl className="space-y-1.5">
                <MetricRow
                  label="GSM Signal"
                  value={
                    gsmVal !== null && gsmVal !== undefined && Number.isFinite(gsmVal)
                      ? String(gsmVal)
                      : NOT_REPORTED
                  }
                  mono
                />
                <MetricRow label="Cell ID" value={cellIdVal || NOT_REPORTED} mono />
                <MetricRow label="Network Mode" value={netModeVal || NOT_REPORTED} />
              </dl>
            </CollapsibleCard>

            {/* 5. Device Info Card */}
            <CollapsibleCard
              id="device"
              title="Device Info"
              icon={<Cpu className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />}
              open={expanded.device}
              onToggle={() => toggleCard("device")}
            >
              <dl className="space-y-1.5">
                <MetricRow label="GPS Model" value={modelLabel} />
                <MetricRow label="IMEI (masked)" value={imeiMasked || NOT_REPORTED} mono />
                <MetricRow label="SIM (masked)" value={simMasked || NOT_REPORTED} mono />
                <MetricRow label="Installation Date" value={installDateLabel} mono />
                <MetricRow label="Last Communication" value={lastCommLabel} mono />
              </dl>
            </CollapsibleCard>

            {/* 6. Today Activity Card */}
            <CollapsibleCard
              id="activity"
              title="Today Activity"
              icon={<Clock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />}
              open={expanded.activity}
              onToggle={() => toggleCard("activity")}
            >
              <dl className="space-y-1.5">
                <MetricRow
                  label="Running Time"
                  value={formatDurationMin(rail?.todayActivity?.runningMin)}
                  mono
                />
                <MetricRow
                  label="Idle Time"
                  value={formatDurationMin(rail?.todayActivity?.idleMin)}
                  mono
                />
                <MetricRow
                  label="Stop Time"
                  value={formatDurationMin(rail?.todayActivity?.stopMin)}
                  mono
                />
                <MetricRow
                  label="Inactive Time"
                  value={formatDurationMin(rail?.todayActivity?.inactiveMin)}
                  mono
                />
                <MetricRow
                  label="Work Hours"
                  value={
                    typeof rail?.todayActivity?.workHours === "number"
                      ? `${rail.todayActivity.workHours.toFixed(1)} h`
                      : NOT_REPORTED
                  }
                  mono
                />
                <MetricRow
                  label="Last Stop"
                  value={
                    rail?.todayActivity?.lastStopAddress
                      ? `${rail.todayActivity.lastStopAddress}${rail.todayActivity.lastStopAt ? ` · ${formatDateTime(rail.todayActivity.lastStopAt)}` : ""}`
                      : rail?.todayActivity?.lastStopAt
                        ? formatDateTime(rail.todayActivity.lastStopAt)
                        : NOT_REPORTED
                  }
                />
              </dl>
            </CollapsibleCard>

            {/* 7. Hardware Features (Honest Not Available states) */}
            <section
              data-testid="hardware-features-section"
              className="space-y-2 bg-slate-50/70 px-4 py-3 dark:bg-[#0F1E35]"
            >
              <div className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Hardware Features
              </div>
              <div className="space-y-1.5">
                {HARDWARE_FEATURES.map(({ key, label, icon: Icon }) => (
                  <div
                    key={key}
                    data-hw-card={key}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-[#1E3354] dark:bg-[#0B182C]"
                  >
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      <Icon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {label}
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                      {HW_UNAVAILABLE}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </aside>
    </div>
  );
}
