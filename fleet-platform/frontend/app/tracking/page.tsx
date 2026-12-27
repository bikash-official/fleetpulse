"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import {
  Crosshair,
  Layers,
  Map as MapIcon,
  Maximize2,
  Navigation,
  Play,
  Plus,
  Search,
  Share2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GeofenceModal } from "@/components/GeofenceModal";
import { LiveMap, type GeofenceOverlayItem, type LiveMapLayer } from "@/components/LiveMap";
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

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

export default function TrackingPage() {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | "ALL">("ALL");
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

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) void Promise.resolve().then(() => setSearchQuery(q));
    } catch {
      // Ignore
    }
  }, []);

  const { data: liveVehicles, isLoading: loadingVehicles, mutate } = useSWR<TrackingVehicle[]>(
    ["/api/dashboard/vehicles", DEFAULT_TENANT_ID],
    () => fetchTrackingVehicles(DEFAULT_TENANT_ID),
    { refreshInterval: 10000, revalidateOnFocus: false },
  );

  const { data: geofences = [], mutate: mutateGeofences } = useSWR<GeofenceOverlayItem[]>("/api/settings/geofences", jsonFetcher);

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
            payload?: { vehicleId: string; latitude: number; longitude: number; speedKmh: number; heading: number; status: VehicleStatus };
          };
          if (msg.type === "position" && msg.payload) {
            const p = msg.payload;
            void mutate(
              (prev) =>
                (prev ?? []).map((v) =>
                  v.id === p.vehicleId
                    ? { ...v, latitude: p.latitude, longitude: p.longitude, speedKmh: p.speedKmh, heading: p.heading, status: p.status, lastPositionAt: new Date().toISOString() }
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

  const vehicles = liveVehicles && liveVehicles.length > 0 ? liveVehicles : FALLBACK_SYDNEY_VEHICLES;

  const statusCounts = useMemo(
    () => ({
      RUNNING: vehicles.filter((v) => v.status === "RUNNING").length,
      IDLE: vehicles.filter((v) => v.status === "IDLE").length,
      STOPPED: vehicles.filter((v) => v.status === "STOPPED").length,
      INACTIVE: vehicles.filter((v) => v.status === "INACTIVE").length,
      NO_DATA: vehicles.filter((v) => v.status === "NO_DATA").length,
      TOTAL: vehicles.length,
    }),
    [vehicles],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = vehicles.filter((v) => {
      if (statusFilter !== "ALL" && v.status !== statusFilter) return false;
      if (showSelectedOnly && checkedIds.size > 0 && !checkedIds.has(v.id)) return false;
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
        v.simMasked ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === "speed") return b.speedKmh - a.speedKmh;
      if (sortBy === "distance") return (b.odometerKm ?? 0) - (a.odometerKm ?? 0);
      if (sortBy === "lastUpdate") {
        return new Date(b.lastPositionAt ?? 0).getTime() - new Date(a.lastPositionAt ?? 0).getTime();
      }
      return a.registrationNumber.localeCompare(b.registrationNumber);
    });
  }, [vehicles, searchQuery, statusFilter, showSelectedOnly, checkedIds, sortBy]);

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

  const handleSelectVehicle = useCallback((id: string) => setSelectedVehicleId(id), []);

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

  const handleSelectAllFiltered = useCallback(() => {
    setCheckedIds(new Set(filtered.map((v) => v.id)));
  }, [filtered]);

  const handleClearAllChecked = useCallback(() => {
    setCheckedIds(new Set());
    setShowSelectedOnly(false);
  }, []);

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

  return (
    <AppShell
      title="Live Fleet Tracking"
      subtitle={`${vehicles.length} vehicles · ${wsConnected ? "WebSocket Live" : "SWR 10s polling"}${liveVehicles ? "" : " · Fallback preview"}`}
      fullBleed
      actions={
        <div className="flex items-center gap-2">
          <Link
            href={selectedVehicleId ? `/playback?vehicleId=${encodeURIComponent(selectedVehicleId)}` : "/playback"}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
          >
            <Play className="h-3.5 w-3.5" /> Playback
          </Link>
          <button
            type="button"
            onClick={handleSimulate}
            disabled={ticking}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
          >
            <Navigation className={`h-3.5 w-3.5 ${ticking ? "animate-pulse" : ""}`} />
            {ticking ? "Updating..." : "Simulate Tick"}
          </button>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <TrackingTree
          loading={loadingVehicles && !liveVehicles}
          searchInputRef={searchInputRef}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          sortBy={sortBy}
          onSortByChange={setSortBy}
          showSelectedOnly={showSelectedOnly}
          onShowSelectedOnlyChange={setShowSelectedOnly}
          checkedIds={checkedIds}
          onToggleChecked={handleToggleChecked}
          onToggleGroupChecked={handleToggleGroupChecked}
          onSelectAllFiltered={handleSelectAllFiltered}
          onClearAllChecked={handleClearAllChecked}
          statusCounts={statusCounts}
          hierarchy={hierarchy}
          selectedVehicleId={selectedVehicleId}
          onSelectVehicle={handleSelectVehicle}
          onInspectCode={(v) => setSelectedVehicleId(v.id)}
        />

        <section ref={mapHostRef} className="relative min-h-[420px] flex-1 bg-slate-100">
          <LiveMap
            vehicles={filtered}
            geofences={geofences}
            showGeofences={showGeofences}
            mapLayer={mapLayer}
            selectedVehicleId={selectedVehicleId}
            isDrawerOpen={Boolean(selectedVehicle)}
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

          <VehicleDetailsDrawer
            vehicle={selectedVehicle}
            onClose={() => setSelectedVehicleId(null)}
            onVehicleMutated={() => void mutate()}
          />

          <GeofenceModal
            open={geofenceModalOpen}
            geofences={geofences as never}
            onClose={() => setGeofenceModalOpen(false)}
            onSaved={() => void mutateGeofences()}
          />
        </section>
      </div>
    </AppShell>
  );
}
