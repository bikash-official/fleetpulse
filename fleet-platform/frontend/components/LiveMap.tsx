"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { TrackingVehicle, VehicleStatus } from "@/lib/api";

const SYDNEY_CENTER: [number, number] = [151.2093, -33.8688];

const STATUS_META: Record<
  VehicleStatus,
  { color: string; ring: string; label: string }
> = {
  RUNNING: { color: "#22c55e", ring: "rgba(34, 197, 94, 0.3)", label: "Running" },
  IDLE: { color: "#f59e0b", ring: "rgba(245, 158, 11, 0.28)", label: "Idle" },
  STOPPED: { color: "#ef4444", ring: "rgba(239, 68, 68, 0.28)", label: "Stopped" },
  INACTIVE: { color: "#64748b", ring: "rgba(100, 116, 139, 0.24)", label: "Inactive" },
  NO_DATA: { color: "#94a3b8", ring: "rgba(148, 163, 184, 0.24)", label: "No Data" },
};

const MAP_TILES = {
  voyager: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  ],
  light: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  ],
  dark: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  ],
};

function buildMapStyle(layer: "voyager" | "light" | "dark"): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      basemap: {
        type: "raster",
        tiles: MAP_TILES[layer],
        tileSize: 256,
        attribution: "&copy; Esri &copy; OpenStreetMap contributors",
      },
    },
    layers: [{ id: "basemap-layer", type: "raster", source: "basemap", minzoom: 0, maxzoom: 19 }],
  };
}

export interface GeofenceOverlayItem {
  id: string;
  name: string;
  color: string;
  coordinates: Array<[number, number]>;
}

function buildPopupElement(vehicle: TrackingVehicle): HTMLDivElement {
  const meta = STATUS_META[vehicle.status] ?? STATUS_META.INACTIVE;
  const root = document.createElement("div");
  root.className = "min-w-[260px] bg-white text-slate-900 font-sans";

  const banner = document.createElement("div");
  banner.className = "flex items-center justify-between bg-[#0B1E3B] px-3.5 py-2.5 text-white";
  const regWrap = document.createElement("div");
  const reg = document.createElement("div");
  reg.className = "font-mono text-xs font-bold tracking-wide";
  reg.textContent = vehicle.registrationNumber;
  const model = document.createElement("div");
  model.className = "text-[10px] text-sky-200";
  model.textContent = `${vehicle.make ?? "Fleet"} ${vehicle.model ?? "Unit"}`;
  regWrap.appendChild(reg);
  regWrap.appendChild(model);

  const badge = document.createElement("span");
  badge.className = "rounded-full px-2 py-0.5 text-[10px] font-bold text-white";
  badge.style.backgroundColor = meta.color;
  badge.textContent = meta.label;
  banner.appendChild(regWrap);
  banner.appendChild(badge);
  root.appendChild(banner);

  // Vehicle photo placeholder strip
  const photo = document.createElement("div");
  photo.className = "flex h-16 items-center justify-between bg-slate-100 px-3.5 text-slate-500 border-b border-slate-200";
  const photoLabel = document.createElement("span");
  photoLabel.className = "text-[11px] font-medium text-slate-600";
  photoLabel.textContent = vehicle.branchName;
  const speedBig = document.createElement("span");
  speedBig.className = "text-lg font-bold text-[#0B1E3B] tabular-nums";
  speedBig.textContent = `${vehicle.speedKmh.toFixed(0)} km/h`;
  photo.appendChild(photoLabel);
  photo.appendChild(speedBig);
  root.appendChild(photo);

  const body = document.createElement("div");
  body.className = "space-y-1.5 px-3.5 py-2.5 text-[11px]";
  const addr = document.createElement("div");
  addr.className = "text-slate-600";
  addr.textContent = `${vehicle.companyName} · ${vehicle.latitude.toFixed(4)}, ${vehicle.longitude.toFixed(4)} (Sydney NSW)`;
  body.appendChild(addr);

  const imei = document.createElement("div");
  imei.className = "font-mono text-[10px] text-slate-400";
  imei.textContent = `IMEI ${vehicle.imei}${vehicle.isImmobilized ? " · IMMOBILIZED" : ""}`;
  body.appendChild(imei);
  root.appendChild(body);
  return root;
}

interface LiveMapProps {
  vehicles: TrackingVehicle[];
  geofences?: GeofenceOverlayItem[];
  showGeofences?: boolean;
  mapLayer?: "voyager" | "light" | "dark";
  selectedVehicleId: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  fitTrigger: number;
}

export function LiveMap({
  vehicles,
  geofences = [],
  showGeofences = false,
  mapLayer = "voyager",
  selectedVehicleId,
  onSelectVehicle,
  fitTrigger,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const selectedMarkerRef = useRef<maplibregl.Marker | null>(null);
  const readyRef = useRef(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const sync = () => setIsOffline(!navigator.onLine);
    void Promise.resolve().then(sync);
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  const onSelectRef = useRef(onSelectVehicle);

  useEffect(() => {
    onSelectRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

  const toGeoJson = (list: TrackingVehicle[]): GeoJSON.FeatureCollection => ({
    type: "FeatureCollection",
    features: list.map((v) => ({
      type: "Feature",
      properties: {
        id: v.id,
        reg: v.registrationNumber,
        status: v.status,
        color: (STATUS_META[v.status] ?? STATUS_META.INACTIVE).color,
      },
      geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
    })),
  });

  const toGeofenceGeoJson = (fences: GeofenceOverlayItem[]): GeoJSON.FeatureCollection => ({
    type: "FeatureCollection",
    features: fences
      .filter((f) => Array.isArray(f.coordinates) && f.coordinates.length >= 3)
      .map((f) => ({
        type: "Feature",
        properties: { name: f.name, color: f.color || "#1D4ED8" },
        geometry: { type: "Polygon", coordinates: [f.coordinates] },
      })),
  });

  const installLayers = useRef((map: maplibregl.Map, list: TrackingVehicle[], fences: GeofenceOverlayItem[], showFences: boolean) => {
    if (!map.getSource("geofences")) {
      map.addSource("geofences", { type: "geojson", data: toGeofenceGeoJson(fences) });
      map.addLayer({
        id: "geofences-fill",
        type: "fill",
        source: "geofences",
        layout: { visibility: showFences ? "visible" : "none" },
        paint: { "fill-color": ["get", "color"], "fill-opacity": 0.16 },
      });
      map.addLayer({
        id: "geofences-line",
        type: "line",
        source: "geofences",
        layout: { visibility: showFences ? "visible" : "none" },
        paint: { "line-color": ["get", "color"], "line-width": 2 },
      });
    }

    if (!map.getSource("fleet")) {
      map.addSource("fleet", {
        type: "geojson",
        data: toGeoJson(list),
        cluster: true,
        clusterMaxZoom: 12,
        clusterRadius: 48,
      });

      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "fleet",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#0B1E3B",
          "circle-radius": ["step", ["get", "point_count"], 18, 25, 24, 100, 30],
          "circle-stroke-width": 3,
          "circle-stroke-color": "#38BDF8",
        },
      });

      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "fleet",
        filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12 },
        paint: { "text-color": "#FFFFFF" },
      });

      map.addLayer({
        id: "unclustered-ring",
        type: "circle",
        source: "fleet",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": 11,
          "circle-color": ["get", "color"],
          "circle-opacity": 0.25,
        },
      });

      map.addLayer({
        id: "unclustered-point",
        type: "circle",
        source: "fleet",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": 6.5,
          "circle-color": ["get", "color"],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#FFFFFF",
        },
      });

      map.on("click", "clusters", (e) => {
        const feature = e.features?.[0];
        if (!feature || feature.geometry.type !== "Point") return;
        const clusterId = feature.properties?.cluster_id as number;
        const src = map.getSource("fleet") as maplibregl.GeoJSONSource;
        void src.getClusterExpansionZoom(clusterId).then((zoom) => {
          map.easeTo({ center: (feature.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
        });
      });

      map.on("click", "unclustered-point", (e) => {
        const id = e.features?.[0]?.properties?.id as string | undefined;
        if (id) onSelectRef.current(id);
      });

      map.on("mouseenter", "clusters", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "clusters", () => { map.getCanvas().style.cursor = ""; });
      map.on("mouseenter", "unclustered-point", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "unclustered-point", () => { map.getCanvas().style.cursor = ""; });
    }
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (typeof maplibregl.setWorkerUrl === "function") {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    }
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildMapStyle(mapLayer),
      center: SYDNEY_CENTER,
      zoom: 10.5,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
    map.on("load", () => {
      readyRef.current = true;
      installLayers.current(map, vehicles, geofences, showGeofences);
    });
    mapRef.current = map;

    return () => {
      readyRef.current = false;
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap basemap layer dynamically
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("basemap") as maplibregl.RasterTileSource | undefined;
    if (src && typeof src.setTiles === "function") {
      src.setTiles(MAP_TILES[mapLayer]);
    }
  }, [mapLayer]);

  // Update clustered fleet source
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("fleet") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(toGeoJson(vehicles));
  }, [vehicles]);

  // Update geofence polygons visibility & data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("geofences") as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(toGeofenceGeoJson(geofences));
    if (map.getLayer("geofences-fill")) {
      map.setLayoutProperty("geofences-fill", "visibility", showGeofences ? "visible" : "none");
      map.setLayoutProperty("geofences-line", "visibility", showGeofences ? "visible" : "none");
    }
  }, [geofences, showGeofences]);

  // Highlight selected vehicle with rich popup card
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    selectedMarkerRef.current?.remove();
    selectedMarkerRef.current = null;
    if (!selectedVehicleId) return;

    const target = vehicles.find((v) => v.id === selectedVehicleId);
    if (!target) return;

    const meta = STATUS_META[target.status] ?? STATUS_META.INACTIVE;
    const el = document.createElement("div");
    el.style.width = "22px";
    el.style.height = "22px";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = meta.color;
    el.style.border = "3px solid #0B1E3B";
    el.style.boxShadow = `0 0 0 6px ${meta.ring}`;

    const popup = new maplibregl.Popup({ offset: 18, closeButton: true }).setDOMContent(buildPopupElement(target));
    const marker = new maplibregl.Marker({ element: el }).setLngLat([target.longitude, target.latitude]).setPopup(popup).addTo(map);
    marker.togglePopup();
    selectedMarkerRef.current = marker;

    map.flyTo({ center: [target.longitude, target.latitude], zoom: Math.max(map.getZoom(), 13.5), duration: 650 });
  }, [selectedVehicleId, vehicles]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitTrigger === 0) return;
    if (vehicles.length === 0) {
      map.flyTo({ center: SYDNEY_CENTER, zoom: 10.5 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const v of vehicles) bounds.extend([v.longitude, v.latitude]);
    map.fitBounds(bounds, { padding: 64, maxZoom: 13, duration: 700 });
  }, [fitTrigger, vehicles]);

  return (
    <div className="fp-no-pull-refresh relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      {isOffline && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 bottom-12 z-20 flex justify-center"
        >
          <span className="rounded-full bg-[#0B1E3B]/85 px-4 py-1.5 text-xs font-semibold text-white shadow-lg backdrop-blur-sm">
            Offline Map · Showing Cached Tiles
          </span>
        </div>
      )}
      <div className="pointer-events-auto absolute top-4 left-4 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/92 px-3.5 py-2 text-xs shadow-sm backdrop-blur-md">
        <span className="font-bold text-[#0B1E3B]">Sydney Live</span>
        <span className="h-3.5 w-px bg-slate-200" />
        {(["RUNNING", "IDLE", "STOPPED", "INACTIVE", "NO_DATA"] as VehicleStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_META[s].color }} />
            {STATUS_META[s].label}
          </span>
        ))}
      </div>
    </div>
  );
}
