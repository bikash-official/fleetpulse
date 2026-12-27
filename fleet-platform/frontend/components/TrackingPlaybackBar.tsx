"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  X,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders, type TrackingVehicle } from "@/lib/api";
import { normalizeCourse } from "@/lib/map-markers";

export interface PlaybackStopItem {
  lat: number;
  lon: number;
  startAt: string;
  endAt: string;
  durationMin: number;
}

export interface PlaybackViolationItem {
  lat: number;
  lon: number;
  speedKmh: number;
  at: string;
}

export interface PlaybackPointItem {
  id: string;
  lat: number;
  lon: number;
  speedKmh: number;
  course: number;
  ignition: boolean;
  fixTime: string;
  dataSource: string;
}

export interface PlaybackOverlayState {
  active: boolean;
  segments: Array<Array<[number, number]>>;
  stops: PlaybackStopItem[];
  idles: PlaybackStopItem[];
  violations: PlaybackViolationItem[];
  currentPoint: PlaybackPointItem | null;
  startPoint: { lat: number; lon: number } | null;
  endPoint: { lat: number; lon: number } | null;
  showRoute: boolean;
  showStops: boolean;
  showIdles: boolean;
  showViolations: boolean;
}

interface PlaybackApiResponse {
  vehicle: { id: string; registrationNumber: string; name: string };
  truncated: boolean;
  invalidDropped: number;
  gapsCount: number;
  points: PlaybackPointItem[];
  segments: Array<Array<[number, number]>>;
  stops: PlaybackStopItem[];
  idles: PlaybackStopItem[];
  speedViolations: PlaybackViolationItem[];
  summary: {
    totalPoints: number;
    totalDistanceKm: number;
    totalDurationMin: number;
    drivingDurationMin: number;
    stopDurationMin: number;
    idleDurationMin: number;
    avgSpeedKmh: number;
    maxSpeedKmh: number;
    startPoint: { lat: number; lon: number; at: string } | null;
    endPoint: { lat: number; lon: number; at: string } | null;
  };
}

export type PlaybackPreset =
  | "today"
  | "24h"
  | "yesterday"
  | "week"
  | "lastWeek"
  | "month"
  | "lastMonth"
  | "custom";

function computeRange(preset: PlaybackPreset, customFrom: string, customTo: string) {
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

interface TrackingPlaybackBarProps {
  open: boolean;
  vehicles: TrackingVehicle[];
  vehicleId: string;
  initialPreset?: PlaybackPreset;
  initialFrom?: string;
  initialTo?: string;
  onVehicleIdChange: (id: string) => void;
  onClose: () => void;
  onOverlayChange: (state: PlaybackOverlayState) => void;
}

const SPEED_OPTIONS = [1, 2, 4, 8, 16] as const;

export function TrackingPlaybackBar({
  open,
  vehicles,
  vehicleId,
  initialPreset = "week",
  initialFrom = "",
  initialTo = "",
  onVehicleIdChange,
  onClose,
  onOverlayChange,
}: TrackingPlaybackBarProps) {
  const [minimized, setMinimized] = useState(false);
  const [preset, setPreset] = useState<PlaybackPreset>(initialPreset);
  const [customFrom, setCustomFrom] = useState(initialFrom);
  const [customTo, setCustomTo] = useState(initialTo);
  const [speedLimit, setSpeedLimit] = useState(100);
  const [speedMult, setSpeedMult] = useState<(typeof SPEED_OPTIONS)[number]>(1);
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [showRoute, setShowRoute] = useState(true);
  const [showStops, setShowStops] = useState(true);
  const [showIdles, setShowIdles] = useState(true);
  const [showViolations, setShowViolations] = useState(true);

  const range = useMemo(
    () => (open ? computeRange(preset, customFrom, customTo) : null),
    [open, preset, customFrom, customTo],
  );

  const effectiveVehicleId = vehicleId || vehicles[0]?.id || "";
  const isFallback = effectiveVehicleId.startsWith("fallback-");

  const { data, error, isLoading } = useSWR<PlaybackApiResponse>(
    open && effectiveVehicleId && !isFallback && range
      ? `/api/trips/playback?vehicleId=${encodeURIComponent(effectiveVehicleId)}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&speedLimitKmh=${speedLimit}`
      : null,
    async (path: string) => {
      const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
    { revalidateOnFocus: false },
  );

  const points = useMemo(() => data?.points ?? [], [data?.points]);
  const safeCursor = Math.min(cursor, Math.max(0, points.length - 1));
  const currentPoint = points[safeCursor] ?? null;

  // Build ordered event index list (stops, idles, overspeed) for Prev/Next Event jumping
  const eventIndices = useMemo(() => {
    if (points.length === 0) return [];
    const targetTimes = new Set<number>();
    for (const s of data?.stops ?? []) targetTimes.add(new Date(s.startAt).getTime());
    for (const i of data?.idles ?? []) targetTimes.add(new Date(i.startAt).getTime());
    for (const v of data?.speedViolations ?? []) targetTimes.add(new Date(v.at).getTime());
    const found: number[] = [];
    for (const ts of Array.from(targetTimes).sort((a, b) => a - b)) {
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < points.length; i++) {
        const diff = Math.abs(new Date(points[i].fixTime).getTime() - ts);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      if (!found.includes(bestIdx)) found.push(bestIdx);
    }
    return found.sort((a, b) => a - b);
  }, [points, data?.stops, data?.idles, data?.speedViolations]);

  useEffect(() => {
    if (!open || !playing || points.length <= 1) return;
    const ms = Math.max(80, Math.round(900 / speedMult));
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        if (prev + 1 >= points.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [open, playing, speedMult, points.length]);

  useEffect(() => {
    if (!open) {
      onOverlayChange({
        active: false,
        segments: [],
        stops: [],
        idles: [],
        violations: [],
        currentPoint: null,
        startPoint: null,
        endPoint: null,
        showRoute,
        showStops,
        showIdles,
        showViolations,
      });
      return;
    }
    onOverlayChange({
      active: true,
      segments: data?.segments ?? [],
      stops: data?.stops ?? [],
      idles: data?.idles ?? [],
      violations: data?.speedViolations ?? [],
      currentPoint,
      startPoint: data?.summary.startPoint ?? null,
      endPoint: data?.summary.endPoint ?? null,
      showRoute,
      showStops,
      showIdles,
      showViolations,
    });
  }, [
    open,
    data,
    currentPoint,
    showRoute,
    showStops,
    showIdles,
    showViolations,
    onOverlayChange,
  ]);

  if (!open) return null;

  const jumpEvent = (dir: -1 | 1) => {
    setPlaying(false);
    if (eventIndices.length === 0) {
      setCursor((c) => Math.max(0, Math.min(Math.max(0, points.length - 1), c + dir)));
      return;
    }
    if (dir === 1) {
      const next = eventIndices.find((idx) => idx > safeCursor);
      if (next !== undefined) setCursor(next);
    } else {
      const prev = [...eventIndices].reverse().find((idx) => idx < safeCursor);
      if (prev !== undefined) setCursor(prev);
    }
  };

  return (
    <section
      aria-label="Historical playback panel"
      className="z-30 shrink-0 border-t border-slate-300 bg-white/98 text-xs shadow-[0_-6px_24px_rgba(11,30,59,0.12)] backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0B182C]/98"
    >
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-[#0B1E3B] px-3 py-1.5 text-white dark:border-[#1E3354]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold tracking-wide">Historical Playback</span>
          <select
            aria-label="Playback vehicle"
            value={effectiveVehicleId}
            onChange={(e) => {
              setPlaying(false);
              setCursor(0);
              onVehicleIdChange(e.target.value);
            }}
            className="max-w-[200px] rounded bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white outline-none [&>option]:text-slate-900"
          >
            {vehicles.slice(0, 250).map((v) => (
              <option key={v.id} value={v.id}>
                {v.registrationNumber} — {v.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Playback date range"
            value={preset}
            onChange={(e) => {
              setPlaying(false);
              setCursor(0);
              setPreset(e.target.value as PlaybackPreset);
            }}
            className="rounded bg-white/15 px-2 py-0.5 text-[11px] text-white outline-none [&>option]:text-slate-900"
          >
            <option value="today">Today</option>
            <option value="24h">Last 24 Hours</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">This Week</option>
            <option value="lastWeek">Last Week</option>
            <option value="month">This Month</option>
            <option value="lastMonth">Last Month</option>
            <option value="custom">Custom</option>
          </select>
          {preset === "custom" && (
            <div className="flex items-center gap-1">
              <input
                type="datetime-local"
                aria-label="Playback start time"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="rounded bg-white/15 px-1.5 py-0.5 text-[10.5px] text-white"
              />
              <span className="text-[10px] opacity-75">→</span>
              <input
                type="datetime-local"
                aria-label="Playback end time"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="rounded bg-white/15 px-1.5 py-0.5 text-[10.5px] text-white"
              />
            </div>
          )}
          <label className="hidden items-center gap-1 text-[10.5px] text-sky-200 sm:flex">
            Limit
            <input
              type="number"
              min={20}
              max={200}
              value={speedLimit}
              onChange={(e) => setSpeedLimit(Number(e.target.value) || 100)}
              className="w-12 rounded bg-white/15 px-1.5 py-0.5 text-center text-[10.5px] text-white tabular-nums"
            />
            km/h
          </label>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={minimized ? "Expand playback panel" : "Minimize playback panel"}
            onClick={() => setMinimized((m) => !m)}
            className="rounded p-1 hover:bg-white/15 cursor-pointer"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${minimized ? "rotate-180" : ""}`} />
          </button>
          <button
            type="button"
            aria-label="Close playback panel"
            onClick={() => {
              setPlaying(false);
              onClose();
            }}
            className="rounded p-1 hover:bg-white/15 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!minimized && (
        <div className="space-y-2 px-3 py-2.5">
          {error && (
            <div className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-800">
              Unable to load playback history: {error instanceof Error ? error.message : "Backend error."}
            </div>
          )}

          {/* Controls + Layer Toggles + Trip Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                title="Stop & Reset"
                aria-label="Stop and reset playback"
                onClick={() => {
                  setPlaying(false);
                  setCursor(0);
                }}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <Square className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Replay from start"
                aria-label="Replay from start"
                disabled={points.length <= 1}
                onClick={() => {
                  setCursor(0);
                  setPlaying(true);
                }}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 disabled:opacity-40 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Previous Event"
                aria-label="Previous event"
                onClick={() => jumpEvent(-1)}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <SkipBack className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Previous Point"
                aria-label="Previous GPS point"
                onClick={() => {
                  setPlaying(false);
                  setCursor((c) => Math.max(0, c - 1));
                }}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <ChevronLeft className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={points.length <= 1}
                onClick={() => setPlaying((p) => !p)}
                className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#16335F] disabled:opacity-40 cursor-pointer"
              >
                {playing ? (
                  <>
                    <Pause className="h-3 w-3" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" /> Play
                  </>
                )}
              </button>
              <button
                type="button"
                title="Next Point"
                aria-label="Next GPS point"
                onClick={() => {
                  setPlaying(false);
                  setCursor((c) => Math.min(Math.max(0, points.length - 1), c + 1));
                }}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <ChevronRight className="h-3 w-3" />
              </button>
              <button
                type="button"
                title="Next Event"
                aria-label="Next event"
                onClick={() => jumpEvent(1)}
                className="rounded border border-slate-200 p-1.5 hover:bg-slate-100 dark:border-[#1E3354] dark:hover:bg-[#10213A] cursor-pointer"
              >
                <SkipForward className="h-3 w-3" />
              </button>

              <div className="ml-1 flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-[#10213A]">
                {SPEED_OPTIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSpeedMult(m)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                      speedMult === m
                        ? "bg-[#1D4ED8] text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {m}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[10.5px]">
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} />
                Route ({data?.segments.length ?? 0} seg)
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showStops} onChange={(e) => setShowStops(e.target.checked)} />
                Stops ({data?.stops.length ?? 0})
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showIdles} onChange={(e) => setShowIdles(e.target.checked)} />
                Idles ({data?.idles.length ?? 0})
              </label>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={showViolations} onChange={(e) => setShowViolations(e.target.checked)} />
                Overspeed ({data?.speedViolations.length ?? 0})
              </label>
            </div>
          </div>

          {/* Timeline scrubber */}
          <input
            type="range"
            min={0}
            max={Math.max(0, points.length - 1)}
            value={safeCursor}
            onChange={(e) => {
              setPlaying(false);
              setCursor(Number(e.target.value));
            }}
            aria-label="Historical playback timeline scrubber"
            className="h-1.5 w-full cursor-pointer accent-[#1D4ED8]"
          />

          {/* Synchronized readout strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-600 tabular-nums dark:text-slate-300">
            <span>
              {isLoading
                ? "Loading persisted GPS telemetry..."
                : currentPoint
                  ? `Pt ${safeCursor + 1}/${points.length} · ${currentPoint.fixTime.slice(0, 19).replace("T", " ")} UTC · ${currentPoint.speedKmh.toFixed(1)} km/h · Hdg ${normalizeCourse(currentPoint.course) !== null ? `${Math.round(normalizeCourse(currentPoint.course)!)}°` : "N/A"} · Ign ${currentPoint.ignition ? "ON" : "OFF"} · ${currentPoint.lat.toFixed(5)}, ${currentPoint.lon.toFixed(5)} (${currentPoint.dataSource})`
                  : "No persisted GPS points found in this range. Choose a wider range or confirm device telemetry."}
            </span>
            <span className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span>Dist: {data?.summary.totalDistanceKm ?? 0} km</span>
              <span>Drv/Stp/Idl: {data?.summary.drivingDurationMin ?? 0}/{data?.summary.stopDurationMin ?? 0}/{data?.summary.idleDurationMin ?? 0}m</span>
              <span>Avg/Max: {data?.summary.avgSpeedKmh ?? 0}/{data?.summary.maxSpeedKmh ?? 0} km/h</span>
              {(data?.gapsCount ?? 0) > 0 && <span className="text-amber-700 dark:text-amber-400">Gaps: {data?.gapsCount}</span>}
              {(data?.invalidDropped ?? 0) > 0 && <span className="text-amber-700 dark:text-amber-400">Dropped: {data?.invalidDropped}</span>}
              {data?.truncated && <span className="text-amber-700">Capped 5,000 pts</span>}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
