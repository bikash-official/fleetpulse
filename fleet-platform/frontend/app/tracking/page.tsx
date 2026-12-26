"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import {
  BatteryCharging,
  Crosshair,
  Fuel,
  Gauge,
  Layers,
  Map as MapIcon,
  Maximize2,
  Navigation,
  Search,
  Share2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LiveMap, type GeofenceOverlayItem } from "@/components/LiveMap";
import { TrackingTree } from "@/components/TrackingTree";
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

const STATUS_DOT: Record<VehicleStatus, string> = {
  RUNNING: "bg-[#22c55e]",
  IDLE: "bg-[#f59e0b]",
  STOPPED: "bg-[#ef4444]",
  INACTIVE: "bg-[#64748b]",
  NO_DATA: "bg-[#94a3b8]",
};

const jsonFetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

export default function TrackingPage() {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | "ALL">("ALL");
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<"telemetry" | "bms" | "fuel" | "obd">("telemetry");
  const [fitTrigger, setFitTrigger] = useState(0);
  const [mapLayer, setMapLayer] = useState<"voyager" | "light" | "dark">("voyager");
  const [showGeofences, setShowGeofences] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [ticking, setTicking] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Pull ?search= from global topbar redirect
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const q = sp.get("search");
      if (q) void Promise.resolve().then(() => setSearchQuery(q));
    } catch {
      // Ignore
    }
  }, []);

  // SWR 10s polling for live positions
  const { data: liveVehicles, isLoading: loadingVehicles, mutate } = useSWR<TrackingVehicle[]>(
    ["/api/dashboard/vehicles", DEFAULT_TENANT_ID],
    () => fetchTrackingVehicles(DEFAULT_TENANT_ID),
    { refreshInterval: 10000, revalidateOnFocus: false },
  );

  const { data: geofences = [] } = useSWR<GeofenceOverlayItem[]>("/api/settings/geofences", jsonFetcher);
  const { data: bmsLatest } = useSWR(
    selectedVehicleId ? `/api/bms/latest?vehicleId=${selectedVehicleId}` : null,
    jsonFetcher,
  );
  const { data: fuelLatest } = useSWR(
    selectedVehicleId ? `/api/fuel/latest/${selectedVehicleId}` : null,
    jsonFetcher,
  );
  const { data: obdLatest } = useSWR(
    selectedVehicleId ? `/api/obd/latest/${selectedVehicleId}` : null,
    jsonFetcher,
  );

  // Live WebSocket upgrade for real-time marker pushes
  useEffect(() => {
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket(`${WS_BASE_URL}/ws/positions?tenantId=${DEFAULT_TENANT_ID}`);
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
                    ? { ...v, latitude: p.latitude, longitude: p.longitude, speedKmh: p.speedKmh, heading: p.heading, status: p.status }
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
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else if (ws && ws.readyState === WebSocket.CONNECTING) {
        ws.onopen = () => ws?.close();
      }
    };
  }, [mutate]);

  const vehicles = liveVehicles && liveVehicles.length > 0 ? liveVehicles : FALLBACK_SYDNEY_VEHICLES;

  const statusCounts = useMemo(() => ({
    RUNNING: vehicles.filter((v) => v.status === "RUNNING").length,
    IDLE: vehicles.filter((v) => v.status === "IDLE").length,
    STOPPED: vehicles.filter((v) => v.status === "STOPPED").length,
    INACTIVE: vehicles.filter((v) => v.status === "INACTIVE").length,
    NO_DATA: vehicles.filter((v) => v.status === "NO_DATA").length,
    TOTAL: vehicles.length,
  }), [vehicles]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== "ALL" && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.imei.toLowerCase().includes(q) ||
        v.registrationNumber.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        v.branchName.toLowerCase().includes(q) ||
        v.companyName.toLowerCase().includes(q)
      );
    });
  }, [vehicles, searchQuery, statusFilter]);

  const hierarchy = useMemo(() => {
    const map = new Map<string, Map<string, TrackingVehicle[]>>();
    for (const v of filtered) {
      let bMap = map.get(v.companyName);
      if (!bMap) {
        bMap = new Map();
        map.set(v.companyName, bMap);
      }
      const list = bMap.get(v.branchName) ?? [];
      list.push(v);
      bMap.set(v.branchName, list);
    }
    return Array.from(map.entries()).map(([companyName, bMap]) => ({
      companyName,
      branches: Array.from(bMap.entries()).map(([branchName, list]) => ({ branchName, vehicles: list })),
      count: Array.from(bMap.values()).reduce((s, l) => s + l.length, 0),
    }));
  }, [filtered]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId],
  );

  const handleSelectVehicle = useCallback((id: string) => {
    setSelectedVehicleId(id);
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
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void mapHostRef.current.requestFullscreen();
    }
  };

  return (
    <AppShell
      title="Live Fleet Tracking"
      subtitle={`${vehicles.length} vehicles · ${wsConnected ? "WebSocket Live" : "SWR 10s polling"}`}
      fullBleed
      actions={
        <button
          type="button"
          onClick={handleSimulate}
          disabled={ticking}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
        >
          <Navigation className={`h-3.5 w-3.5 ${ticking ? "animate-pulse" : ""}`} />
          {ticking ? "Updating..." : "Simulate Tick"}
        </button>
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
          statusCounts={statusCounts}
          hierarchy={hierarchy}
          selectedVehicleId={selectedVehicleId}
          onSelectVehicle={handleSelectVehicle}
          onInspectCode={(v) => {
            setSelectedVehicleId(v.id);
            setDrawerTab("telemetry");
          }}
        />

        {/* Right Map Workspace + Tool Rail + Vehicle Detail Drawer */}
        <section ref={mapHostRef} className="relative min-h-[420px] flex-1 bg-slate-100">
          <LiveMap
            vehicles={filtered}
            geofences={geofences}
            showGeofences={showGeofences}
            mapLayer={mapLayer}
            selectedVehicleId={selectedVehicleId}
            onSelectVehicle={handleSelectVehicle}
            fitTrigger={fitTrigger}
          />

          {/* Right-side Floating Tool Rail */}
          <div className="absolute top-4 right-4 z-10 flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-md backdrop-blur-md">
            <button
              type="button"
              title="Search Vehicles"
              onClick={() => searchInputRef.current?.focus()}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Switch Map Layer"
              onClick={() => setMapLayer((l) => (l === "voyager" ? "light" : l === "light" ? "dark" : "voyager"))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Layers className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Toggle Geofences"
              onClick={() => setShowGeofences((s) => !s)}
              className={`flex h-8 w-8 items-center justify-center rounded-lg cursor-pointer ${
                showGeofences ? "bg-[#0B1E3B] text-white" : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <MapIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Copy Share Link"
              onClick={() => void navigator.clipboard?.writeText(window.location.href)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Share2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Fit Sydney Fleet"
              onClick={() => setFitTrigger((c) => c + 1)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Fullscreen"
              onClick={handleFullscreen}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          {/* Vehicle Detail Drawer (Telemetry / BMS / Fuel / OBD) */}
          {selectedVehicle && (
            <aside className="absolute right-16 bottom-4 left-4 z-20 max-w-2xl rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0F1E35]/95">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className={`h-3 w-3 rounded-full ${STATUS_DOT[selectedVehicle.status]}`} />
                  <div>
                    <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {selectedVehicle.registrationNumber} · {selectedVehicle.name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {selectedVehicle.companyName} / {selectedVehicle.branchName}
                    </div>
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedVehicleId(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 flex gap-1.5 border-b border-slate-200 pb-2 text-xs dark:border-[#1E3354]">
                {[
                  { id: "telemetry", label: "Telemetry", icon: Navigation },
                  { id: "bms", label: "EV BMS", icon: BatteryCharging },
                  { id: "fuel", label: "Fuel", icon: Fuel },
                  { id: "obd", label: "OBD", icon: Gauge },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDrawerTab(t.id as typeof drawerTab)}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                        drawerTab === t.id ? "bg-[#0B1E3B] text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 text-xs">
                {drawerTab === "telemetry" && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                    <div><span className="block text-[10px] text-slate-400">Speed</span><strong>{selectedVehicle.speedKmh.toFixed(0)} km/h</strong></div>
                    <div><span className="block text-[10px] text-slate-400">Heading</span><strong>{Math.round(selectedVehicle.heading)}°</strong></div>
                    <div><span className="block text-[10px] text-slate-400">IMEI</span><strong className="font-mono">{selectedVehicle.imei}</strong></div>
                    <div><span className="block text-[10px] text-slate-400">Coords</span><strong className="font-mono">{selectedVehicle.latitude.toFixed(4)}, {selectedVehicle.longitude.toFixed(4)}</strong></div>
                  </div>
                )}
                {drawerTab === "bms" && (
                  bmsLatest ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                      <div><span className="block text-[10px] text-slate-400">SOC</span><strong className="text-[#22c55e]">{bmsLatest.socPct}%</strong></div>
                      <div><span className="block text-[10px] text-slate-400">SOH</span><strong>{bmsLatest.sohPct}%</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Voltage</span><strong>{bmsLatest.voltage} V</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Max Temp</span><strong>{bmsLatest.maxTempC}°C</strong></div>
                    </div>
                  ) : (
                    <p className="text-slate-500">No EV BMS module detected on this vehicle. Visit EV BMS for BYD Atto 3, Tesla Model Y, and Ford E-Transit.</p>
                  )
                )}
                {drawerTab === "fuel" && (
                  fuelLatest ? (
                    <div className="grid grid-cols-3 gap-3 tabular-nums">
                      <div><span className="block text-[10px] text-slate-400">Last Event</span><strong>{fuelLatest.type} ({fuelLatest.source})</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Litres</span><strong>{fuelLatest.liters} L</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Cost</span><strong>A${fuelLatest.costAud.toFixed(2)}</strong></div>
                    </div>
                  ) : (
                    <p className="text-slate-500">No fuel records logged (EV assets record BMS telemetry instead).</p>
                  )
                )}
                {drawerTab === "obd" && (
                  obdLatest ? (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tabular-nums">
                      <div><span className="block text-[10px] text-slate-400">RPM</span><strong>{obdLatest.rpm}</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Engine Temp</span><strong>{obdLatest.engineTempC}°C</strong></div>
                      <div><span className="block text-[10px] text-slate-400">Battery</span><strong>{obdLatest.batteryVoltage} V</strong></div>
                      <div><span className="block text-[10px] text-slate-400">DTCs</span><strong>{obdLatest.dtcCodes?.length ? obdLatest.dtcCodes.join(", ") : "None"}</strong></div>
                    </div>
                  ) : (
                    <p className="text-slate-500">No OBD-II snapshot available for this unit.</p>
                  )
                )}
              </div>
            </aside>
          )}
        </section>
      </div>
    </AppShell>
  );
}
