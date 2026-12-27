"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { booleanPointInPolygon, point, polygon } from "@turf/turf";
import useSWR from "swr";
import {
  Crosshair,
  Download,
  Layers,
  Map as MapIcon,
  Maximize2,
  Navigation,
  PanelLeftOpen,
  Play,
  Plus,
  RefreshCw,
  Search,
  Share2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GeofenceModal } from "@/components/GeofenceModal";
import { LiveMap, type GeofenceOverlayItem, type LiveMapLayer } from "@/components/LiveMap";
import {
  TrackingPlaybackBar,
  type PlaybackOverlayState,
  type PlaybackPreset,
} from "@/components/TrackingPlaybackBar";
import { TrackingTree, type TrackingSortBy } from "@/components/TrackingTree";
import { VehicleDetailsDrawer } from "@/components/VehicleDetailsDrawer";
import {
  API_BASE_URL,
  DEFAULT_TENANT_ID,
  FALLBACK_SYDNEY_VEHICLES,
  WS_BASE_URL,
  fetchTrackingVehicles,
  getAuthHeaders,
  triggerMovementTick,
  type TrackingVehicle,
  type VehicleStatus,
} from "@/lib/api";
import { maskImei } from "@/lib/map-markers";

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function sanitizeCsvCell(val: unknown): string {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
}

type ConnectivityFilter = "ALL" | "ONLINE" | "OFFLINE" | "FAULTY" | "STALE";

const STATUS_CARD_META: Array<{
  key: VehicleStatus | "ALL";
  label: string;
  dot: string;
  activeRing: string;
  accentText: string;
}> = [
  { key: "RUNNING", label: "Running", dot: "bg-[#22c55e]", activeRing: "ring-emerald-500 border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30", accentText: "text-[#15803d] dark:text-emerald-400" },
  { key: "IDLE", label: "Idle", dot: "bg-[#f59e0b]", activeRing: "ring-amber-500 border-amber-500 bg-amber-50/70 dark:bg-amber-950/30", accentText: "text-[#92400e] dark:text-amber-400" },
  { key: "STOPPED", label: "Stopped", dot: "bg-[#ef4444]", activeRing: "ring-red-500 border-red-500 bg-red-50/70 dark:bg-red-950/30", accentText: "text-[#b91c1c] dark:text-red-400" },
  { key: "INACTIVE", label: "Inactive", dot: "bg-[#64748b]", activeRing: "ring-slate-500 border-slate-500 bg-slate-100 dark:bg-slate-800/50", accentText: "text-[#475569] dark:text-slate-300" },
  { key: "NO_DATA", label: "No Data", dot: "bg-[#94a3b8]", activeRing: "ring-slate-400 border-slate-400 bg-slate-100 dark:bg-slate-800/50", accentText: "text-[#64748b] dark:text-slate-400" },
  { key: "ALL", label: "Total Vehicles", dot: "bg-[#0B1E3B]", activeRing: "ring-[#1D4ED8] border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/40", accentText: "text-[#0B1E3B] dark:text-sky-200" },
];

export default function TrackingPage() {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | "ALL">("ALL");
  const [companyFilter, setCompanyFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [connectivityFilter, setConnectivityFilter] = useState<ConnectivityFilter>("ALL");
  const [driverFilter, setDriverFilter] = useState("");
  const [geofenceFilterId, setGeofenceFilterId] = useState("");
  const [sortBy, setSortBy] = useState<TrackingSortBy>("registration");
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [mapLayer, setMapLayer] = useState<LiveMapLayer>("voyager");
  const [showGeofences, setShowGeofences] = useState(true);
  const [geofenceModalOpen, setGeofenceModalOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [ticking, setTicking] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    void Promise.resolve().then(() => setNowMs(Date.now()));
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Panel sizing & collapse state
  const [leftOpen, setLeftOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(330);
  const [rightWidth, setRightWidth] = useState(390);

  // Integrated bottom historical playback & trip route state
  const [playbackOpen, setPlaybackOpen] = useState(false);
  const [playbackSessionKey, setPlaybackSessionKey] = useState(0);
  const [playbackVehicleId, setPlaybackVehicleId] = useState("");
  const [playbackPreset, setPlaybackPreset] = useState<PlaybackPreset>("week");
  const [playbackFrom, setPlaybackFrom] = useState("");
  const [playbackTo, setPlaybackTo] = useState("");
  const [playbackOverlay, setPlaybackOverlay] = useState<PlaybackOverlayState | null>(null);
  const [tripRoute, setTripRoute] = useState<Array<[number, number]>>([]);

  // Debounce search input (200ms) for 1000+ vehicle smoothness
  useEffect(() => {
    const t = window.setTimeout(() => setSearchQuery(searchInput), 200);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) {
        void Promise.resolve().then(() => {
          setSearchInput(q);
          setSearchQuery(q);
        });
      }
    } catch {
      // Ignore
    }
  }, []);

  const { data: liveVehicles, isLoading: loadingVehicles, isValidating, mutate } = useSWR<TrackingVehicle[]>(
    ["/api/dashboard/vehicles", DEFAULT_TENANT_ID],
    () => fetchTrackingVehicles(DEFAULT_TENANT_ID),
    { refreshInterval: 10000, revalidateOnFocus: false },
  );

  const { data: geofences = [], mutate: mutateGeofences } = useSWR<GeofenceOverlayItem[]>(
    "/api/settings/geofences",
    jsonFetcher,
  );

  // Tenant-scoped WebSocket subscription with clean teardown
  useEffect(() => {
    let ws: WebSocket | null = null;
    try {
      let wsToken: string | null = null;
      try {
        wsToken = window.localStorage.getItem("fleetpulse_access_token");
      } catch {
        // Ignore storage errors
      }
      const wsUrl = wsToken
        ? `${WS_BASE_URL}/ws/positions?token=${encodeURIComponent(wsToken)}`
        : `${WS_BASE_URL}/ws/positions?tenantId=${DEFAULT_TENANT_ID}`;
      ws = new WebSocket(wsUrl);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onerror = () => setWsConnected(false);
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            payload?: {
              vehicleId: string;
              latitude: number;
              longitude: number;
              speedKmh: number;
              heading: number;
              status: VehicleStatus;
            };
          };
          if (msg.type === "position" && msg.payload) {
            const p = msg.payload;
            void mutate(
              (prev) =>
                (prev ?? []).map((v) =>
                  v.id === p.vehicleId
                    ? {
                        ...v,
                        latitude: p.latitude,
                        longitude: p.longitude,
                        speedKmh: p.speedKmh,
                        heading: p.heading,
                        status: p.status,
                        lastPositionAt: new Date().toISOString(),
                      }
                    : v,
                ),
              false,
            );
          }
        } catch {
          // Ignore malformed frames
        }
      };
    } catch {
      void Promise.resolve().then(() => setWsConnected(false));
    }
    return () => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.close();
      else if (ws && ws.readyState === WebSocket.CONNECTING) ws.onopen = () => ws?.close();
    };
  }, [mutate]);

  const vehicles = useMemo(
    () => (liveVehicles && liveVehicles.length > 0 ? liveVehicles : FALLBACK_SYDNEY_VEHICLES),
    [liveVehicles],
  );

  // Filter option catalogs derived from real authorized records
  const filterOptions = useMemo(() => {
    const companies = new Set<string>();
    const branches = new Set<string>();
    const groups = new Set<string>();
    const drivers = new Set<string>();
    for (const v of vehicles) {
      if (v.companyName) companies.add(v.companyName);
      if (v.branchName) branches.add(v.branchName);
      groups.add(v.vehicleGroup || "General Fleet");
      if (v.assignedDriverName) drivers.add(v.assignedDriverName);
    }
    return {
      companies: Array.from(companies).sort(),
      branches: Array.from(branches).sort(),
      groups: Array.from(groups).sort(),
      drivers: Array.from(drivers).sort(),
    };
  }, [vehicles]);

  const statusCounts = useMemo(
    () => ({
      RUNNING: vehicles.filter((v) => v.status === "RUNNING").length,
      IDLE: vehicles.filter((v) => v.status === "IDLE").length,
      STOPPED: vehicles.filter((v) => v.status === "STOPPED").length,
      INACTIVE: vehicles.filter((v) => v.status === "INACTIVE").length,
      NO_DATA: vehicles.filter((v) => v.status === "NO_DATA").length,
      ALL: vehicles.length,
    }),
    [vehicles],
  );

  const selectedGeofencePoly = useMemo(() => {
    if (!geofenceFilterId) return null;
    const gf = geofences.find((g) => g.id === geofenceFilterId);
    if (!gf || !Array.isArray(gf.coordinates) || gf.coordinates.length < 3) return null;
    const coords = [...gf.coordinates];
    const first = coords[0];
    const last = coords[coords.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) coords.push(first);
    if (coords.length < 4) return null;
    try {
      return polygon([coords]);
    } catch {
      return null;
    }
  }, [geofenceFilterId, geofences]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (statusFilter !== "ALL" && v.status !== statusFilter) return false;
      if (companyFilter && v.companyName !== companyFilter) return false;
      if (branchFilter && v.branchName !== branchFilter) return false;
      if (groupFilter && (v.vehicleGroup || "General Fleet") !== groupFilter) return false;
      if (driverFilter && v.assignedDriverName !== driverFilter) return false;
      if (connectivityFilter === "ONLINE" && !v.isOnline) return false;
      if (connectivityFilter === "OFFLINE" && v.isOnline) return false;
      if (connectivityFilter === "FAULTY" && !v.isFaulty) return false;
      if (connectivityFilter === "STALE") {
        const ts = v.lastPositionAt ? new Date(v.lastPositionAt).getTime() : NaN;
        if (v.status !== "NO_DATA" && !Number.isNaN(ts) && nowMs > 0 && nowMs - ts <= 15 * 60_000) return false;
      }
      if (showSelectedOnly && checkedIds.size > 0 && !checkedIds.has(v.id)) return false;
      if (selectedGeofencePoly) {
        if (!Number.isFinite(v.latitude) || !Number.isFinite(v.longitude)) return false;
        if (!booleanPointInPolygon(point([v.longitude, v.latitude]), selectedGeofencePoly)) return false;
      }
      if (!q) return true;
      return [
        v.imei,
        v.registrationNumber,
        v.name,
        v.branchName,
        v.companyName,
        v.vehicleGroup ?? "",
        v.vin ?? "",
        v.deviceModel ?? "",
        v.deviceSerialNumber ?? "",
        v.simMasked ?? "",
        v.assignedDriverName ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    const statusOrder: Record<VehicleStatus, number> = { RUNNING: 0, IDLE: 1, STOPPED: 2, INACTIVE: 3, NO_DATA: 4 };
    return [...list].sort((a, b) => {
      if (sortBy === "speed") return b.speedKmh - a.speedKmh;
      if (sortBy === "distance") return (b.odometerKm ?? 0) - (a.odometerKm ?? 0);
      if (sortBy === "status") return statusOrder[a.status] - statusOrder[b.status];
      if (sortBy === "lastUpdate") {
        return new Date(b.lastPositionAt ?? 0).getTime() - new Date(a.lastPositionAt ?? 0).getTime();
      }
      return a.registrationNumber.localeCompare(b.registrationNumber);
    });
  }, [
    vehicles,
    searchQuery,
    statusFilter,
    companyFilter,
    branchFilter,
    groupFilter,
    driverFilter,
    connectivityFilter,
    showSelectedOnly,
    checkedIds,
    selectedGeofencePoly,
    sortBy,
    nowMs,
  ]);

  // 4-level hierarchy: Company -> Branch -> Vehicle Group -> Vehicle
  const hierarchy = useMemo(() => {
    const cMap = new Map<string, Map<string, Map<string, TrackingVehicle[]>>>();
    for (const v of filtered) {
      let bMap = cMap.get(v.companyName);
      if (!bMap) {
        bMap = new Map();
        cMap.set(v.companyName, bMap);
      }
      let gMap = bMap.get(v.branchName);
      if (!gMap) {
        gMap = new Map();
        bMap.set(v.branchName, gMap);
      }
      const gName = v.vehicleGroup || "General Fleet";
      const list = gMap.get(gName) ?? [];
      list.push(v);
      gMap.set(gName, list);
    }
    return Array.from(cMap.entries()).map(([companyName, bMap]) => {
      const branches = Array.from(bMap.entries()).map(([branchName, gMap]) => {
        const groups = Array.from(gMap.entries()).map(([groupName, list]) => ({ groupName, vehicles: list }));
        return { branchName, groups, count: groups.reduce((s, g) => s + g.vehicles.length, 0) };
      });
      return { companyName, branches, count: branches.reduce((s, b) => s + b.count, 0) };
    });
  }, [filtered]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId],
  );

  const handleSelectVehicle = useCallback((id: string) => {
    setSelectedVehicleId(id);
    setTripRoute([]);
  }, []);

  const handleToggleChecked = useCallback((id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleGroupChecked = useCallback((ids: string[], checked: boolean) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const handleOpenPlayback = useCallback(
    (vehicleId: string, preset: PlaybackPreset = "week", from = "", to = "") => {
      setPlaybackVehicleId(vehicleId);
      setPlaybackPreset(preset);
      setPlaybackFrom(from);
      setPlaybackTo(to);
      setPlaybackSessionKey((k) => k + 1);
      setPlaybackOpen(true);
    },
    [],
  );

  const handleOverlayChange = useCallback((state: PlaybackOverlayState) => {
    setPlaybackOverlay(state);
  }, []);

  const startResizeLeft = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: MouseEvent) => setLeftWidth(Math.max(260, Math.min(480, startW + (ev.clientX - startX))));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startResizeRight = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: MouseEvent) => setRightWidth(Math.max(320, Math.min(540, startW - (ev.clientX - startX))));
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const handleExportCsv = () => {
    const header = ["Plate", "Name", "Company", "Branch", "Group", "Status", "SpeedKmh", "Driver", "Online", "IMEIMasked", "Lat", "Lon", "LastUpdate"];
    const lines = [header.map(sanitizeCsvCell).join(",")];
    for (const v of filtered) {
      lines.push(
        [
          v.registrationNumber,
          v.name,
          v.companyName,
          v.branchName,
          v.vehicleGroup ?? "",
          v.status,
          v.speedKmh.toFixed(1),
          v.assignedDriverName ?? "",
          v.isOnline ? "ONLINE" : "OFFLINE",
          maskImei(v.imei),
          v.latitude,
          v.longitude,
          v.lastPositionAt ?? "",
        ]
          .map(sanitizeCsvCell)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleetpulse-tracking-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSimulate = async () => {
    setTicking(true);
    try {
      await triggerMovementTick(DEFAULT_TENANT_ID);
      await mutate();
    } finally {
      setTicking(false);
    }
  };

  const handleFullscreen = () => {
    if (!mapHostRef.current) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void mapHostRef.current.requestFullscreen();
  };

  const resetAllFilters = () => {
    setSearchInput("");
    setSearchQuery("");
    setStatusFilter("ALL");
    setCompanyFilter("");
    setBranchFilter("");
    setGroupFilter("");
    setConnectivityFilter("ALL");
    setDriverFilter("");
    setGeofenceFilterId("");
    setShowSelectedOnly(false);
  };

  const hasActiveFilter = Boolean(
    searchQuery || statusFilter !== "ALL" || companyFilter || branchFilter || groupFilter || connectivityFilter !== "ALL" || driverFilter || geofenceFilterId || showSelectedOnly,
  );

  return (
    <AppShell
      title="Unified Tracking Command Centre"
      subtitle={`${vehicles.length} vehicles · ${wsConnected ? "WebSocket Live" : "SWR 10s polling"}${liveVehicles ? "" : " · Fallback preview"}`}
      fullBleed
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleOpenPlayback(selectedVehicleId || vehicles[0]?.id || "", "week")}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
              playbackOpen
                ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
            }`}
          >
            <Play className="h-3.5 w-3.5" /> Playback
          </button>
          <button
            type="button"
            onClick={handleSimulate}
            disabled={ticking}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1E3B] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
          >
            <Navigation className={`h-3.5 w-3.5 ${ticking ? "animate-pulse" : ""}`} />
            {ticking ? "Updating..." : "Simulate Tick"}
          </button>
        </div>
      }
    >
      {/* Top Fleet Status Bar (Clickable Cards with Counts & %) */}
      <div className="grid shrink-0 grid-cols-3 gap-1.5 border-b border-slate-200 bg-white px-3 py-2 sm:grid-cols-6 dark:border-[#1E3354] dark:bg-[#0B182C]">
        {STATUS_CARD_META.map((card) => {
          const count = statusCounts[card.key];
          const pct = statusCounts.ALL > 0 && card.key !== "ALL" ? `${((count / statusCounts.ALL) * 100).toFixed(1)}%` : "100%";
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              aria-pressed={active}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-all cursor-pointer ${
                active
                  ? `ring-1 ${card.activeRing}`
                  : "border-slate-200 bg-slate-50/60 hover:bg-slate-100 dark:border-[#1E3354] dark:bg-[#10213A]/60"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${card.dot}`} />
                  <span className="truncate">{card.label}</span>
                </div>
                <div className={`text-sm font-bold leading-tight tabular-nums ${card.accentText}`}>
                  {count.toLocaleString()}
                </div>
              </div>
              <span className="hidden text-[10px] font-mono font-medium text-slate-500 xl:inline">{pct}</span>
            </button>
          );
        })}
      </div>

      {/* Unified Multi-Filter Toolbar (scrollable single row on mobile, wrapping neatly on desktop) */}
      <div className="flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-slate-50/90 px-3 py-1.5 text-[11px] lg:flex-wrap lg:overflow-x-visible dark:border-[#1E3354] dark:bg-[#0F1E35]">
        {!leftOpen && (
          <button
            type="button"
            title="Expand vehicle panel"
            aria-label="Expand vehicle panel"
            onClick={() => setLeftOpen(true)}
            className="hidden items-center justify-center rounded border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 lg:inline-flex dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" />
          </button>
        )}

        <div className="relative min-w-[200px] flex-1 max-w-[300px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search fleet vehicles"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Plate, IMEI, VIN, model, SIM, serial, driver..."
            className="w-full rounded-md border border-slate-200 bg-white py-1 pl-8 pr-2 text-[11px] text-slate-900 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
          />
        </div>

        <select aria-label="Filter by company" value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="max-w-[140px] rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Companies</option>
          {filterOptions.companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>

        <select aria-label="Filter by branch" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="max-w-[140px] rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Branches</option>
          {filterOptions.branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>

        <select aria-label="Filter by vehicle group" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="max-w-[130px] rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Groups</option>
          {filterOptions.groups.map((g) => <option key={g} value={g}>{g}</option>)}
        </select>

        <select aria-label="Filter by connectivity" value={connectivityFilter} onChange={(e) => setConnectivityFilter(e.target.value as ConnectivityFilter)} className="rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="ALL">All Devices</option>
          <option value="ONLINE">Online</option>
          <option value="OFFLINE">Offline</option>
          <option value="FAULTY">Faulty</option>
          <option value="STALE">Stale (&gt;15m)</option>
        </select>

        <select aria-label="Filter by driver" value={driverFilter} onChange={(e) => setDriverFilter(e.target.value)} className="max-w-[130px] rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Drivers</option>
          {filterOptions.drivers.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>

        <select aria-label="Filter by geofence" value={geofenceFilterId} onChange={(e) => setGeofenceFilterId(e.target.value)} className="max-w-[130px] rounded-md border border-slate-200 bg-white px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Geofences</option>
          {geofences.map((gf) => <option key={gf.id} value={gf.id}>{gf.name}</option>)}
        </select>

        {hasActiveFilter && (
          <button type="button" onClick={resetAllFilters} className="rounded px-2 py-1 font-semibold text-[#1D4ED8] hover:underline cursor-pointer">
            Reset
          </button>
        )}

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            title="Refresh telemetry"
            aria-label="Refresh telemetry"
            onClick={() => void mutate()}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${isValidating ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            title="Export filtered vehicles CSV"
            aria-label="Export filtered vehicles CSV"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
          >
            <Download className="h-3 w-3" /> Export
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Left Tree | Resizer | Central Live Map | Resizer | Docked Right Details Panel */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {leftOpen && (
          <>
            <TrackingTree
              loading={loadingVehicles && !liveVehicles}
              widthPx={leftWidth}
              onCollapse={() => setLeftOpen(false)}
              sortBy={sortBy}
              onSortByChange={setSortBy}
              showSelectedOnly={showSelectedOnly}
              onShowSelectedOnlyChange={setShowSelectedOnly}
              checkedIds={checkedIds}
              onToggleChecked={handleToggleChecked}
              onToggleGroupChecked={handleToggleGroupChecked}
              onSelectAllFiltered={() => setCheckedIds(new Set(filtered.map((v) => v.id)))}
              onClearAllChecked={() => {
                setCheckedIds(new Set());
                setShowSelectedOnly(false);
              }}
              filteredCount={filtered.length}
              hierarchy={hierarchy}
              selectedVehicleId={selectedVehicleId}
              onSelectVehicle={handleSelectVehicle}
              onOpenPlayback={(vid) => handleOpenPlayback(vid, "week")}
              onInspectCode={(v) => handleSelectVehicle(v.id)}
            />
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left panel"
              onMouseDown={startResizeLeft}
              className="hidden w-1 shrink-0 cursor-col-resize bg-slate-200/70 transition-colors hover:bg-[#1D4ED8] lg:block dark:bg-[#1E3354]"
            />
          </>
        )}

        <section ref={mapHostRef} className="relative min-h-[380px] flex-1 bg-slate-100">
          <LiveMap
            vehicles={filtered}
            geofences={geofences}
            showGeofences={showGeofences}
            mapLayer={mapLayer}
            selectedVehicleId={selectedVehicleId}
            checkedIds={checkedIds}
            tripRoute={tripRoute}
            playbackOverlay={playbackOverlay}
            isDrawerOpen={false}
            onSelectVehicle={handleSelectVehicle}
            fitTrigger={fitTrigger}
          />

          <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-md backdrop-blur-md">
            <button type="button" title="Search Vehicles" onClick={() => searchInputRef.current?.focus()} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={`Map Layer: ${mapLayer} (click to cycle street / satellite / light / dark)`}
              aria-label={`Cycle map layer (current: ${mapLayer})`}
              onClick={() =>
                setMapLayer((l) =>
                  l === "voyager" ? "satellite" : l === "satellite" ? "light" : l === "light" ? "dark" : "voyager",
                )
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Layers className="h-4 w-4" />
            </button>
            <button type="button" title="Toggle Geofences" onClick={() => setShowGeofences((s) => !s)} className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${showGeofences ? "bg-[#0B1E3B] text-white" : "text-slate-700 hover:bg-slate-100"}`}>
              <MapIcon className="h-4 w-4" />
            </button>
            <button type="button" title="Create Geofence" aria-label="Create Geofence" onClick={() => setGeofenceModalOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Plus className="h-4 w-4" />
            </button>
            <button type="button" title="Copy Share Link" onClick={() => void navigator.clipboard?.writeText(window.location.href)} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Share2 className="h-4 w-4" />
            </button>
            <button type="button" title="Fit Fleet" onClick={() => setFitTrigger((c) => c + 1)} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Crosshair className="h-4 w-4" />
            </button>
            <button type="button" title="Fullscreen" onClick={handleFullscreen} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer">
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          <GeofenceModal
            open={geofenceModalOpen}
            geofences={geofences as never}
            onClose={() => setGeofenceModalOpen(false)}
            onSaved={() => void mutateGeofences()}
          />
        </section>

        {selectedVehicle && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right details panel"
              onMouseDown={startResizeRight}
              className="hidden w-1 shrink-0 cursor-col-resize bg-slate-200/70 transition-colors hover:bg-[#1D4ED8] lg:block dark:bg-[#1E3354]"
            />
            <VehicleDetailsDrawer
              vehicle={selectedVehicle}
              widthPx={rightWidth}
              nowMs={nowMs}
              onClose={() => setSelectedVehicleId(null)}
              onOpenPlayback={(vid, preset, from, to) => handleOpenPlayback(vid, preset ?? "week", from ?? "", to ?? "")}
              onSelectTripRoute={(coords) => setTripRoute(coords)}
              onVehicleMutated={() => void mutate()}
            />
          </>
        )}
      </div>

      {/* Expandable Bottom Historical Playback Engine (inside SAME workspace) */}
      <TrackingPlaybackBar
        key={playbackSessionKey}
        open={playbackOpen}
        vehicles={vehicles}
        vehicleId={playbackVehicleId}
        initialPreset={playbackPreset}
        initialFrom={playbackFrom}
        initialTo={playbackTo}
        onVehicleIdChange={setPlaybackVehicleId}
        onClose={() => setPlaybackOpen(false)}
        onOverlayChange={handleOverlayChange}
      />
    </AppShell>
  );
}
