"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronsRight,
  Layers,
  LocateFixed,
  Maximize2,
  Navigation,
  Pencil,
  Play,
  Search,
  Share2,
  TrafficCone,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import type { GeofenceOverlayItem } from "@/components/LiveMap";
import {
  MapProviderSelector,
  getMapProviderServerSnapshot,
  getMapProviderSnapshot,
  resolveProviderTileConfig,
  setStoredMapProvider,
  subscribeMapProvider,
  type MapProviderId,
} from "@/components/MapProviderSelector";
import { MapSkeleton } from "@/components/Skeleton";
import type { StatusFilterValue } from "@/components/StatusCounterBar";
import type { TreeColumnPrefs } from "@/components/TrackingPreferencesModal";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { PlaybackDropdown, type PlaybackRangeSelection } from "@/components/PlaybackDropdown";
import { VehicleDetailPanel } from "@/components/VehicleDetailPanel";
import { VehicleTree } from "@/components/VehicleTree";
import { DEFAULT_TREE_COLS } from "@/lib/tracking-constants";
import type { TripReplayPoint, TripReplaySpeed } from "@/lib/trip-replay";
import {
  DEFAULT_TENANT_ID,
  FALLBACK_SYDNEY_VEHICLES,
  WS_BASE_URL,
  fetchWithAuthRetry,
  triggerMovementTick,
  type TrackingVehicle,
  type VehicleStatus,
} from "@/lib/api";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  subscribeStoredUserRole,
  subscribeViewMode,
} from "@/lib/navigation";
import { getEffectiveRole, getViewAsServerSnapshot, getViewAsSnapshot, subscribeViewAs } from "@/lib/roles";
import { useApiResource } from "@/lib/use-api-resource";

const LiveMap = dynamic(
  () => import("@/components/LiveMap").then((m) => m.LiveMap),
  {
    ssr: false,
    loading: () => <MapSkeleton />,
  },
);

const GeofenceModal = dynamic(
  () => import("@/components/GeofenceModal").then((m) => m.GeofenceModal),
  { ssr: false },
);

const ShareVehicleModal = dynamic(
  () => import("@/components/ShareVehicleModal").then((m) => m.ShareVehicleModal),
  { ssr: false },
);

const TrackingPreferencesModal = dynamic(
  () => import("@/components/TrackingPreferencesModal").then((m) => m.TrackingPreferencesModal),
  { ssr: false },
);

const PlaybackModal = dynamic(
  () => import("@/components/PlaybackModal").then((m) => m.PlaybackModal),
  { ssr: false },
);

const PlaybackOverlayBar = dynamic(
  () => import("@/components/PlaybackOverlayBar").then((m) => m.PlaybackOverlayBar),
  { ssr: false },
);

interface TripReplayApiResponse {
  vehicleId: string;
  vehicleName: string;
  plate: string;
  vehicleType?: string | null;
  date: string;
  points: TripReplayPoint[];
  totalDistance: number;
  duration: number;
  avgSpeed: number;
  maxSpeed: number;
}

const BASE_REPLAY_DURATION_SEC = 40;

interface TrackingPrefsPayload {
  railWidgets: string[];
  hiddenRailWidgets: string[];
  tooltipWidgets: string[];
  treeColumns: TreeColumnPrefs;
  maxTooltipWidgets: number;
}

export default function TrackingPage() {
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const storedViewMode = useSyncExternalStore(
    subscribeViewMode,
    getViewModeSnapshot,
    getViewModeServerSnapshot,
  );
  const rawRole = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );
  const effectiveRole = getEffectiveRole(rawRole, viewAsCustomer);
  const canSimulate = effectiveRole === "SUPER_ADMIN" || process.env.NODE_ENV !== "production";
  const effectiveViewMode: "FULL" | "CUSTOMER_SIMPLE" =
    storedViewMode === "CUSTOMER_SIMPLE" ? "CUSTOMER_SIMPLE" : "FULL";

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>("ALL");
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [fitTrigger, setFitTrigger] = useState(0);
  const [mapProviderMenuOpen, setMapProviderMenuOpen] = useState(false);
  const mapProviderAnchorRef = useRef<HTMLDivElement | null>(null);
  const mapProvider = useSyncExternalStore(
    subscribeMapProvider,
    getMapProviderSnapshot,
    getMapProviderServerSnapshot,
  );
  const [showGeofences] = useState(true);
  const [followCamera, setFollowCamera] = useState(false);
  const [geofenceModalOpen, setGeofenceModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [prefsModalOpen, setPrefsModalOpen] = useState(false);
  const [prefsTab, setPrefsTab] = useState<"tooltip" | "columns">("tooltip");
  const [wsConnected, setWsConnected] = useState(false);
  const [ticking, setTicking] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [playbackModalOpen, setPlaybackModalOpen] = useState(false);
  const [playbackDropdownOpen, setPlaybackDropdownOpen] = useState(false);
  const [playbackInitialRange, setPlaybackInitialRange] = useState<PlaybackRangeSelection | null>(null);
  const [playbackModalSeq, setPlaybackModalSeq] = useState(0);
  const playbackAnchorRef = useRef<HTMLDivElement | null>(null);
  const [replaySession, setReplaySession] = useState<{ vehicleId: string; date: string } | null>(null);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replayManualSpeed, setReplayManualSpeed] = useState<TripReplaySpeed | null>(null);
  const [replayProgress, setReplayProgress] = useState(0);
  const [replayCompleted, setReplayCompleted] = useState(false);
  const [livePausedNotice, setLivePausedNotice] = useState(false);
  const replayActiveRef = useRef(false);
  const replayPlayingRef = useRef(false);
  const replayProgressRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    void Promise.resolve().then(() => setNowMs(Date.now()));
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => setSearchQuery(searchInput), 200);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const share = sp.get("share");
      if (share) {
        window.location.replace(`/share/${encodeURIComponent(share)}`);
        return;
      }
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

  const liveVehiclesRes = useApiResource<{ vehicles: TrackingVehicle[] }>(
    "/api/dashboard/vehicles",
    { refreshInterval: 10000, revalidateOnFocus: false },
  );
  const liveVehicles = liveVehiclesRes.data?.vehicles;
  const mutate = liveVehiclesRes.mutate;

  const geofencesRes = useApiResource<GeofenceOverlayItem[]>("/api/settings/geofences");
  const geofences = useMemo(() => geofencesRes.data ?? [], [geofencesRes.data]);
  const mutateGeofences = geofencesRes.mutate;

  const prefsRes = useApiResource<TrackingPrefsPayload>(
    "/api/tracking/preferences",
    { revalidateOnFocus: false },
  );
  const prefs = prefsRes.data;
  const mutatePrefs = prefsRes.mutate;

  const trailRes = useApiResource<{ coordinates?: Array<[number, number]> }>(
    selectedVehicleId && !selectedVehicleId.startsWith("fallback-")
      ? `/api/tracking/vehicles/${selectedVehicleId}/trail?limit=40`
      : null,
    { revalidateOnFocus: false },
  );
  const trailData = trailRes.data;

  const replayRes = useApiResource<TripReplayApiResponse>(
    replaySession && !replaySession.vehicleId.startsWith("fallback-")
      ? `/api/tracking/trips?vehicleId=${encodeURIComponent(replaySession.vehicleId)}&date=${encodeURIComponent(replaySession.date)}`
      : null,
    { revalidateOnFocus: false },
  );
  const replayPoints = useMemo(() => replayRes.data?.points ?? [], [replayRes.data?.points]);
  const replayDuration = replayRes.data?.duration ?? 0;
  const replaySpeed: TripReplaySpeed =
    replayManualSpeed ?? (replayDuration >= 8 * 3600 ? 4 : 1);

  useEffect(() => {
    replayActiveRef.current = Boolean(replaySession);
    replayPlayingRef.current = replayPlaying;
  }, [replaySession, replayPlaying]);

  // Smooth requestAnimationFrame trip replay animation
  useEffect(() => {
    if (!replaySession || !replayPlaying || replayPoints.length < 2) return;
    let frameId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const next = Math.min(1, replayProgressRef.current + (dtSec * replaySpeed) / BASE_REPLAY_DURATION_SEC);
      replayProgressRef.current = next;
      setReplayProgress(next);

      if (next >= 1) {
        setReplayPlaying(false);
        setReplayCompleted(true);
        return;
      }
      frameId = window.requestAnimationFrame(step);
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [replaySession, replayPlaying, replaySpeed, replayPoints.length]);

  const exitReplayMode = useCallback(() => {
    setReplayPlaying(false);
    setReplayCompleted(false);
    setLivePausedNotice(false);
    replayProgressRef.current = 0;
    setReplayProgress(0);
    setReplayManualSpeed(null);
    setReplaySession(null);
  }, []);

  const startReplay = useCallback((vehicleId: string, date: string) => {
    setPlaybackModalOpen(false);
    setReplaySession({ vehicleId, date });
    replayProgressRef.current = 0;
    setReplayProgress(0);
    setReplayCompleted(false);
    setLivePausedNotice(false);
    setReplayManualSpeed(null);
    setReplayPlaying(true);
  }, []);

  const handleSelectPlaybackRange = useCallback((selection: PlaybackRangeSelection) => {
    setPlaybackDropdownOpen(false);
    setPlaybackInitialRange(selection);
    setPlaybackModalSeq((s) => s + 1);
    setPlaybackModalOpen(true);
  }, []);

  // Escape exits playback mode (when dropdown and modal are closed)
  useEffect(() => {
    if (!replaySession || playbackModalOpen || playbackDropdownOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") exitReplayMode();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replaySession, playbackModalOpen, playbackDropdownOpen, exitReplayMode]);

  // Tenant-scoped WebSocket subscription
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
              fixTime?: string;
              timestamp?: string;
              dataSource?: string;
            };
          };
          if (msg.type === "position" && msg.payload) {
            const p = msg.payload;
            if (replayActiveRef.current && replayPlayingRef.current) {
              setReplayPlaying(false);
              setLivePausedNotice(true);
            }
            void mutate(
              (prev) => ({
                vehicles: (prev?.vehicles ?? []).map((v) =>
                  v.id === p.vehicleId
                    ? {
                        ...v,
                        latitude: p.latitude,
                        longitude: p.longitude,
                        speedKmh: p.speedKmh,
                        heading: p.heading,
                        status: p.status,
                        lastPositionAt: p.fixTime ?? p.timestamp ?? v.lastPositionAt,
                        dataSource: p.dataSource ?? "LIVE",
                      }
                    : v,
                ),
              }),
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

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== "ALL" && v.status !== statusFilter) return false;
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
        v.assignedDriverName ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [vehicles, searchQuery, statusFilter]);

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) ?? null,
    [vehicles, selectedVehicleId],
  );

  const handleSelectVehicle = useCallback((id: string) => {
    setSelectedVehicleId(id);
    setRightPanelOpen(true);
  }, []);

  const handleToggleChecked = useCallback((id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleGroupChecked = useCallback((ids: string[]) => {
    setCheckedIds((prev) => {
      const allSelected = ids.length > 0 && ids.every((id) => prev.has(id));
      const next = new Set(prev);
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }, []);

  const savePrefs = async (patch: Partial<TrackingPrefsPayload>) => {
    const res = await fetchWithAuthRetry("/api/tracking/preferences", DEFAULT_TENANT_ID, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await mutatePrefs();
    }
  };

  const handleFullscreen = () => {
    if (!mapHostRef.current) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void mapHostRef.current.requestFullscreen();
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

  const focusTreeSearch = () => {
    setLeftPanelOpen(true);
    window.setTimeout(() => {
      const el = document.querySelector<HTMLInputElement>('input[aria-label="Search vehicles"]');
      el?.focus();
    }, 120);
  };

  const handleSelectMapProvider = useCallback(
    (next: MapProviderId) => {
      setStoredMapProvider(next);
      setMapProviderMenuOpen(false);
      const cfg = resolveProviderTileConfig(next);
      if (cfg.warning) {
        showToast(cfg.warning);
      } else {
        showToast("Switched map to OpenStreetMap (OSM).");
      }
    },
    [showToast],
  );

  const handleMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showToast("Geolocation is unavailable in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        showToast(
          `Your location: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        );
        setFitTrigger((c) => c + 1);
      },
      () => {
        showToast("Location permission unavailable. Showing fleet bounds.");
        setFitTrigger((c) => c + 1);
      },
      { timeout: 6000 },
    );
  };

  return (
    <AppShell
      title="Live Map"
      subtitle={`${vehicles.length} vehicles · ${wsConnected ? "WebSocket Live" : "SWR 10s polling"}${effectiveViewMode === "CUSTOMER_SIMPLE" ? " · Simple Mode" : ""}`}
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          {selectedVehicle?.dataSource && (
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                selectedVehicle.dataSource === "SIMULATOR"
                  ? "bg-amber-100 text-amber-900"
                  : selectedVehicle.dataSource === "TRACCAR_BRIDGE"
                    ? "bg-sky-100 text-sky-900"
                    : "bg-emerald-100 text-emerald-900"
              }`}
            >
              {selectedVehicle.dataSource === "TRACCAR_BRIDGE" ? "BRIDGE" : selectedVehicle.dataSource}
            </span>
          )}
          {canSimulate && (
            <button
              type="button"
              onClick={handleSimulate}
              disabled={ticking}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0B1E3B] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              <Navigation className={`h-3.5 w-3.5 ${ticking ? "animate-pulse" : ""}`} />
              {ticking ? "Updating..." : "Simulate Tick"}
            </button>
          )}
        </div>
      }
    >
      {liveVehiclesRes.isAuthError && (
        <div className="shrink-0 px-3 py-2">
          <ResourceStatusBanner resources={[liveVehiclesRes]} />
        </div>
      )}

      {/* Main Split Workspace: Collapsible Left 500px VehicleTree | Center Map + Collapsible Right VehicleDetailPanel */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <VehicleTree
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          searchQuery={searchInput}
          onSearchQueryChange={setSearchInput}
          fallbackVehicles={vehicles}
          checkedIds={checkedIds}
          onToggleChecked={handleToggleChecked}
          onToggleGroupChecked={handleToggleGroupChecked}
          selectedVehicleId={selectedVehicleId}
          onSelectVehicle={handleSelectVehicle}
          open={leftPanelOpen}
          onCollapse={() => setLeftPanelOpen(false)}
          onOpenSettings={() => {
            setPrefsTab("tooltip");
            setPrefsModalOpen(true);
          }}
        />

        {!leftPanelOpen && (
          <button
            type="button"
            data-testid="left-panel-expand"
            onClick={() => setLeftPanelOpen(true)}
            title="Expand fleet panel"
            aria-label="Expand fleet panel"
            aria-expanded={false}
            className="absolute left-0 top-3 z-20 flex h-9 w-8 items-center justify-center rounded-r-lg border border-l-0 border-slate-200 bg-white text-blue-600 shadow-md transition-colors hover:bg-blue-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C] dark:text-sky-300"
          >
            <ChevronsRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        {/* Map Host (shifts cleanly right by 500px when left panel is open; expands to 100% when closed) */}
        <section
          ref={mapHostRef}
          className={`relative h-full min-h-[380px] min-w-0 overflow-hidden bg-slate-100 transition-[margin,width] duration-300 ease-in-out ${
            leftPanelOpen
              ? "w-full lg:ml-[500px] lg:w-[calc(100%-500px)]"
              : "ml-0 w-full"
          }`}
        >
          <LiveMap
            vehicles={filteredVehicles}
            geofences={geofences}
            showGeofences={showGeofences}
            mapProvider={mapProvider}
            selectedVehicleId={selectedVehicleId}
            checkedIds={checkedIds}
            tripRoute={trailData?.coordinates ?? []}
            tripReplay={
              replaySession
                ? {
                    active: true,
                    vehicleType:
                      replayRes.data?.vehicleType ??
                      vehicles.find((v) => v.id === replaySession.vehicleId)?.vehicleType,
                    plate:
                      replayRes.data?.plate ??
                      vehicles.find((v) => v.id === replaySession.vehicleId)?.registrationNumber,
                    points: replayPoints,
                    progress: replayProgress,
                  }
                : null
            }
            tooltipWidgets={prefs?.tooltipWidgets}
            followCamera={followCamera}
            onManualPan={() => setFollowCamera(false)}
            leftPanelOpen={leftPanelOpen}
            rightPanelOpen={rightPanelOpen}
            onSelectVehicle={handleSelectVehicle}
            fitTrigger={fitTrigger}
          />

          {/* Top-Center Blue Playback Button + Time Range Dropdown */}
          {!replaySession && (
            <div
              ref={playbackAnchorRef}
              style={{
                left: rightPanelOpen ? "calc(50% - 160px)" : "50%",
                transition: "left 300ms ease-in-out",
              }}
              className="absolute top-4 z-40 -translate-x-1/2"
            >
              <button
                type="button"
                data-testid="playback-button"
                aria-haspopup="menu"
                aria-expanded={playbackDropdownOpen}
                onClick={() => setPlaybackDropdownOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-blue-700 cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
                Playback
              </button>
              <PlaybackDropdown
                open={playbackDropdownOpen}
                containerRef={playbackAnchorRef}
                onSelect={handleSelectPlaybackRange}
                onClose={() => setPlaybackDropdownOpen(false)}
              />
            </div>
          )}

          {toast && (
            <div
              role="status"
              aria-live="polite"
              data-testid="tracking-toast"
              className="absolute top-16 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900/95 px-4 py-2 text-xs font-semibold text-white shadow-xl"
            >
              {toast}
            </div>
          )}

          {followCamera && selectedVehicle && !toast && (
            <div className="absolute top-16 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1D4ED8] px-3 py-1 text-[10.5px] font-semibold text-white shadow-md">
              Following {selectedVehicle.registrationNumber} · drag map to release
            </div>
          )}

          {/* Right-Side Vertical Map Toolbar (Techtonika-style) */}
          <div
            data-testid="right-map-toolbar"
            style={{
              right: rightPanelOpen ? "336px" : "16px",
              transition: "right 300ms ease-in-out",
            }}
            className="absolute top-1/2 z-30 flex -translate-y-1/2 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-1.5 shadow-lg dark:border-[#1E3354] dark:bg-[#0B182C]"
          >
            <button
              type="button"
              data-testid="toolbar-search"
              title="Search Vehicles"
              aria-label="Search vehicles"
              onClick={focusTreeSearch}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>

            <div ref={mapProviderAnchorRef} className="relative">
              <button
                type="button"
                data-testid="toolbar-layers"
                title="Map Providers"
                aria-label="Open map provider selector"
                aria-haspopup="menu"
                aria-expanded={mapProviderMenuOpen}
                onClick={() => setMapProviderMenuOpen((o) => !o)}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors cursor-pointer ${
                  mapProviderMenuOpen
                    ? "bg-blue-600 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-blue-600 dark:text-slate-200 dark:hover:bg-[#10213A]"
                }`}
              >
                <Layers className="h-4 w-4" aria-hidden="true" />
              </button>
              <MapProviderSelector
                open={mapProviderMenuOpen}
                selected={mapProvider}
                containerRef={mapProviderAnchorRef}
                onSelect={handleSelectMapProvider}
                onClose={() => setMapProviderMenuOpen(false)}
              />
            </div>

            <button
              type="button"
              data-testid="toolbar-traffic"
              title="Traffic (Coming soon)"
              aria-label="Traffic overlay"
              onClick={() => showToast("Traffic overlay — Coming soon")}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <TrafficCone className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="toolbar-draw"
              title="Draw (Coming soon)"
              aria-label="Draw geofence tool"
              onClick={() => showToast("Draw tool — Coming soon")}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="toolbar-share"
              title="Share"
              aria-label="Share map view"
              onClick={() => {
                if (selectedVehicle) setShareModalOpen(true);
                else showToast("Share live link — Coming soon");
              }}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="toolbar-fullscreen"
              title="Fullscreen"
              aria-label="Toggle fullscreen map"
              onClick={handleFullscreen}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              data-testid="toolbar-my-location"
              title="My Location"
              aria-label="Center on my location"
              onClick={handleMyLocation}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-700 transition-colors hover:bg-slate-100 hover:text-blue-600 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A]"
            >
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Phase 3: Collapsible Right Vehicle Detail Panel */}
          <VehicleDetailPanel
            vehicle={selectedVehicle}
            open={rightPanelOpen}
            nowMs={nowMs}
            onToggleOpen={() => setRightPanelOpen((o) => !o)}
            onOpenShare={() => {
              if (selectedVehicle) setShareModalOpen(true);
            }}
            onToggleFollow={() => setFollowCamera((f) => !f)}
            onOpenSettings={() => {
              setPrefsTab("tooltip");
              setPrefsModalOpen(true);
            }}
            onFocusSearch={focusTreeSearch}
            onNotify={showToast}
          />

          {/* Trip Replay Timeline Scrubber & Controls */}
          {replaySession && (
            <PlaybackOverlayBar
              loading={replayRes.isInitialLoad}
              errorText={replayRes.error ? "Could not load trip points." : null}
              vehicles={vehicles}
              vehicleId={replaySession.vehicleId}
              plate={
                replayRes.data?.plate ??
                vehicles.find((v) => v.id === replaySession.vehicleId)?.registrationNumber ??
                ""
              }
              vehicleName={
                replayRes.data?.vehicleName ??
                vehicles.find((v) => v.id === replaySession.vehicleId)?.name ??
                ""
              }
              vehicleType={
                replayRes.data?.vehicleType ??
                vehicles.find((v) => v.id === replaySession.vehicleId)?.vehicleType
              }
              date={replaySession.date}
              points={replayPoints}
              totalDistance={replayRes.data?.totalDistance ?? 0}
              duration={replayDuration}
              avgSpeed={replayRes.data?.avgSpeed ?? 0}
              playing={replayPlaying}
              speed={replaySpeed}
              progress={replayProgress}
              completed={replayCompleted}
              livePausedNotice={livePausedNotice}
              rightPanelOpen={rightPanelOpen}
              onTogglePlay={() => {
                setLivePausedNotice(false);
                if (replayCompleted) {
                  replayProgressRef.current = 0;
                  setReplayProgress(0);
                  setReplayCompleted(false);
                  setReplayPlaying(true);
                } else {
                  setReplayPlaying((p) => !p);
                }
              }}
              onReplay={() => {
                replayProgressRef.current = 0;
                setReplayProgress(0);
                setReplayCompleted(false);
                setLivePausedNotice(false);
                setReplayPlaying(true);
              }}
              onSeek={(next) => {
                replayProgressRef.current = next;
                setReplayProgress(next);
                setReplayCompleted(next >= 1);
                setLivePausedNotice(false);
              }}
              onSpeedChange={(spd) => setReplayManualSpeed(spd)}
              onSwitchVehicle={(nextVehicleId) => {
                if (nextVehicleId === replaySession.vehicleId) return;
                startReplay(nextVehicleId, replaySession.date);
              }}
              onChangeDate={() => {
                setReplayPlaying(false);
                setPlaybackModalSeq((s) => s + 1);
                setPlaybackModalOpen(true);
              }}
              onResumeLivePause={() => {
                setLivePausedNotice(false);
                setReplayPlaying(true);
              }}
              onClose={exitReplayMode}
            />
          )}
        </section>
      </div>

      <PlaybackModal
        key={`pb-modal-${playbackInitialRange?.key ?? "default"}-${playbackModalSeq}`}
        open={playbackModalOpen}
        vehicles={vehicles}
        initialVehicleId={replaySession?.vehicleId ?? selectedVehicleId}
        initialRange={playbackInitialRange}
        onClose={() => setPlaybackModalOpen(false)}
        onStart={startReplay}
      />

      <GeofenceModal
        open={geofenceModalOpen}
        geofences={geofences as never}
        onClose={() => setGeofenceModalOpen(false)}
        onSaved={() => void mutateGeofences()}
      />

      {selectedVehicle && (
        <ShareVehicleModal
          open={shareModalOpen}
          vehicleId={selectedVehicle.id}
          plate={selectedVehicle.registrationNumber}
          latitude={selectedVehicle.latitude}
          longitude={selectedVehicle.longitude}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      <TrackingPreferencesModal
        key={`${prefsTab}-${prefsModalOpen}`}
        open={prefsModalOpen}
        initialTab={prefsTab}
        tooltipWidgets={prefs?.tooltipWidgets ?? ["status", "speed", "driverInfo", "locationAddress", "geofence", "fuel"]}
        treeColumns={prefs?.treeColumns ?? DEFAULT_TREE_COLS}
        maxTooltipWidgets={prefs?.maxTooltipWidgets ?? 12}
        onClose={() => setPrefsModalOpen(false)}
        onSave={async (next) => savePrefs(next)}
      />
    </AppShell>
  );
}
