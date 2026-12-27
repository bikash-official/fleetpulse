"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { Pause, Play, SkipBack, SkipForward, Square } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PlaybackMap, type PlaybackStop, type PlaybackViolation } from "@/components/PlaybackMap";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, DEFAULT_TENANT_ID, fetchTrackingVehicles, getAuthHeaders, type TrackingVehicle } from "@/lib/api";
import { normalizeCourse } from "@/lib/map-markers";

interface PlaybackResponse {
  vehicle: { id: string; registrationNumber: string; name: string };
  truncated: boolean;
  invalidDropped: number;
  gapsCount: number;
  points: Array<{
    id: string;
    lat: number;
    lon: number;
    speedKmh: number;
    course: number;
    ignition: boolean;
    fixTime: string;
    dataSource: string;
  }>;
  segments: Array<Array<[number, number]>>;
  stops: PlaybackStop[];
  idles: PlaybackStop[];
  speedViolations: PlaybackViolation[];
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

type Preset = "today" | "24h" | "yesterday" | "week" | "lastWeek" | "month" | "lastMonth" | "custom";

function computeRange(preset: Preset, customFrom: string, customTo: string) {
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

export default function PlaybackPage() {
  const [vehicleId, setVehicleId] = useState("");
  const [preset, setPreset] = useState<Preset>("24h");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [speedLimit, setSpeedLimit] = useState(100);
  const [speedMult, setSpeedMult] = useState<1 | 2 | 4 | 6>(1);
  const [playing, setPlaying] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [showRoute, setShowRoute] = useState(true);
  const [showStops, setShowStops] = useState(true);
  const [showIdles, setShowIdles] = useState(true);
  const [showViolations, setShowViolations] = useState(true);

  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const { data: vehicles = [] } = useSWR<TrackingVehicle[]>(
    ["/api/dashboard/vehicles", DEFAULT_TENANT_ID],
    () => fetchTrackingVehicles(DEFAULT_TENANT_ID),
  );

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qv = sp.get("vehicleId");
      if (qv) void Promise.resolve().then(() => setVehicleId(qv));
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => setRange(computeRange(preset, customFrom, customTo)));
  }, [preset, customFrom, customTo]);

  const effectiveVehicleId = vehicleId || vehicles[0]?.id || "";

  const { data, error, isLoading } = useSWR<PlaybackResponse>(
    effectiveVehicleId && range
      ? `/api/trips/playback?vehicleId=${encodeURIComponent(effectiveVehicleId)}&from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}&speedLimitKmh=${speedLimit}`
      : null,
    async (path: string) => {
      const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const points = data?.points ?? [];
  const safeCursor = Math.min(cursor, Math.max(0, points.length - 1));
  const currentPoint = points[safeCursor] ?? null;

  useEffect(() => {
    if (!playing || points.length <= 1) return;
    const ms = Math.max(120, Math.round(900 / speedMult));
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
  }, [playing, speedMult, points.length]);

  return (
    <AppShell title="Trip Playback & Route History" subtitle="Gap-safe historical GPS replay with stop, idle & overspeed analysis">
      <PageHeader
        breadcrumbs={[{ label: "Live Tracking", href: "/tracking" }, { label: "Playback" }]}
        title="Trip Playback"
        description="Replay real persisted GPS points. Invalid coordinates and signal gaps are never connected artificially."
      />

      <div className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <div>
          <label className="mb-1 block text-[10.5px] font-semibold text-slate-500">Vehicle</label>
          <select value={effectiveVehicleId} onChange={(e) => { setVehicleId(e.target.value); setCursor(0); setPlaying(false); }} className="w-56 rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            {vehicles.length === 0 && <option value="">No vehicles loaded</option>}
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>{v.registrationNumber} — {v.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10.5px] font-semibold text-slate-500">Range</label>
          <select value={preset} onChange={(e) => { setPreset(e.target.value as Preset); setCursor(0); setPlaying(false); }} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="today">Today</option>
            <option value="24h">Last 24 Hours</option>
            <option value="yesterday">Yesterday</option>
            <option value="week">This Week</option>
            <option value="lastWeek">Last Week</option>
            <option value="month">This Month</option>
            <option value="lastMonth">Last Month</option>
            <option value="custom">Custom Range</option>
          </select>
        </div>

        {preset === "custom" && (
          <>
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold text-slate-500">From</label>
              <input type="datetime-local" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-lg border px-2 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold text-slate-500">To</label>
              <input type="datetime-local" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-lg border px-2 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </div>
          </>
        )}

        <div>
          <label className="mb-1 block text-[10.5px] font-semibold text-slate-500">Speed Limit (km/h)</label>
          <input type="number" min={20} max={200} value={speedLimit} onChange={(e) => setSpeedLimit(Number(e.target.value) || 100)} className="w-24 rounded-lg border px-2 py-1.5 tabular-nums dark:border-[#1E3354] dark:bg-[#10213A]" />
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          Unable to load playback history: {error instanceof Error ? error.message : "Backend unavailable."}
        </div>
      )}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Distance", value: `${data?.summary.totalDistanceKm ?? 0} km`, accent: "#0B1E3B" },
          { label: "Driving / Stop / Idle", value: `${data?.summary.drivingDurationMin ?? 0} / ${data?.summary.stopDurationMin ?? 0} / ${data?.summary.idleDurationMin ?? 0}m`, accent: "#1D4ED8" },
          { label: "Avg / Max Speed", value: `${data?.summary.avgSpeedKmh ?? 0} / ${data?.summary.maxSpeedKmh ?? 0} km/h`, accent: "#22c55e" },
          { label: "GPS Gaps / Violations", value: `${data?.gapsCount ?? 0} / ${data?.speedViolations.length ?? 0}`, accent: "#ef4444" },
        ]}
      />

      <div className="fp-card space-y-3 p-4">
        <PlaybackMap
          segments={data?.segments ?? []}
          stops={data?.stops ?? []}
          idles={data?.idles ?? []}
          violations={data?.speedViolations ?? []}
          currentPoint={currentPoint}
          startPoint={data?.summary.startPoint ?? null}
          endPoint={data?.summary.endPoint ?? null}
          showRoute={showRoute}
          showStops={showStops}
          showIdles={showIdles}
          showViolations={showViolations}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => { setPlaying(false); setCursor(0); }} className="rounded-lg border p-2 hover:bg-slate-50 cursor-pointer" title="Stop / Reset"><Square className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setCursor((c) => Math.max(0, c - 1))} className="rounded-lg border p-2 hover:bg-slate-50 cursor-pointer" title="Previous Point"><SkipBack className="h-3.5 w-3.5" /></button>
            <button type="button" disabled={points.length <= 1} onClick={() => setPlaying((p) => !p)} className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#16335F] disabled:opacity-40 cursor-pointer">
              {playing ? <><Pause className="h-3.5 w-3.5" /> Pause</> : <><Play className="h-3.5 w-3.5" /> Play</>}
            </button>
            <button type="button" onClick={() => setCursor((c) => Math.min(Math.max(0, points.length - 1), c + 1))} className="rounded-lg border p-2 hover:bg-slate-50 cursor-pointer" title="Next Point"><SkipForward className="h-3.5 w-3.5" /></button>
            <div className="ml-2 flex gap-1">
              {([1, 2, 4, 6] as const).map((m) => (
                <button key={m} type="button" onClick={() => setSpeedMult(m)} className={`rounded px-2 py-1 text-[11px] font-bold cursor-pointer ${speedMult === m ? "bg-[#1D4ED8] text-white" : "bg-slate-100 text-slate-700"}`}>
                  {m}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-[11px]">
            <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showRoute} onChange={(e) => setShowRoute(e.target.checked)} /> Route</label>
            <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showStops} onChange={(e) => setShowStops(e.target.checked)} /> Stops ({data?.stops.length ?? 0})</label>
            <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showIdles} onChange={(e) => setShowIdles(e.target.checked)} /> Idles ({data?.idles.length ?? 0})</label>
            <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showViolations} onChange={(e) => setShowViolations(e.target.checked)} /> Overspeed ({data?.speedViolations.length ?? 0})</label>
          </div>
        </div>

        <div className="space-y-1">
          <input
            type="range"
            min={0}
            max={Math.max(0, points.length - 1)}
            value={safeCursor}
            onChange={(e) => { setPlaying(false); setCursor(Number(e.target.value)); }}
            className="w-full"
            aria-label="Playback timeline"
          />
          <div className="flex flex-wrap justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
            <span>
              {isLoading
                ? "Loading historical positions..."
                : currentPoint
                  ? `Point ${safeCursor + 1}/${points.length} · ${currentPoint.fixTime.slice(0, 19).replace("T", " ")} UTC · ${currentPoint.speedKmh.toFixed(1)} km/h · Hdg ${normalizeCourse(currentPoint.course) !== null ? `${Math.round(normalizeCourse(currentPoint.course)!)}°` : "N/A"} · Ign ${currentPoint.ignition ? "ON" : "OFF"} · Total ${data?.summary.totalDistanceKm ?? 0} km · ${currentPoint.lat.toFixed(5)}, ${currentPoint.lon.toFixed(5)} (${currentPoint.dataSource})`
                  : "No persisted GPS points found in the selected time range."}
            </span>
            {(data?.invalidDropped ?? 0) > 0 && (
              <span className="text-amber-700">{data!.invalidDropped} invalid coordinate point(s) excluded</span>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
