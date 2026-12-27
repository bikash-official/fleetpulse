"use client";

import { useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { TrackingVehicle, VehicleStatus } from "@/lib/api";
import {
  classifyVehicleCategory,
  createMarkerImageData,
  maskImei,
  normalizeCourse,
  resolveHeading,
} from "@/lib/map-markers";
import type { PlaybackOverlayState } from "@/components/TrackingPlaybackBar";

const SYDNEY_CENTER: [number, number] = [151.2093, -33.8688];

export type LiveMapLayer = "voyager" | "satellite" | "light" | "dark";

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

const MAP_TILES: Record<LiveMapLayer, string[]> = {
  voyager: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
  ],
  satellite: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  ],
  light: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  ],
  dark: [
    "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
  ],
};

function buildMapStyle(layer: LiveMapLayer): maplibregl.StyleSpecification {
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

/**
 * Builds a privacy-safe hover/preview popup using strictly masked IMEI
 * and honest heading/speed readouts (F-13).
 */
function buildPopupElement(vehicle: TrackingVehicle): HTMLDivElement {
  const meta = STATUS_META[vehicle.status] ?? STATUS_META.INACTIVE;
  const heading = resolveHeading(
    vehicle.heading,
    vehicle.status,
    vehicle.speedKmh,
    vehicle.lastPositionAt,
  );
  const root = document.createElement("div");
  root.className = "min-w-[240px] overflow-hidden rounded-lg bg-white text-slate-900 font-sans";

  const banner = document.createElement("div");
  banner.className = "flex items-center justify-between bg-[#0B1E3B] px-3 py-2 text-white";
  const regWrap = document.createElement("div");
  const reg = document.createElement("div");
  reg.className = "font-mono text-xs font-bold tracking-wide";
  reg.textContent = vehicle.registrationNumber;
  const model = document.createElement("div");
  model.className = "text-[10px] text-sky-200";
  model.textContent = [vehicle.make, vehicle.model].filter(Boolean).join(" ") || vehicle.name;
  regWrap.appendChild(reg);
  regWrap.appendChild(model);

  const badge = document.createElement("span");
  badge.className = "rounded-full px-2 py-0.5 text-[10px] font-bold text-white";
  badge.style.backgroundColor = meta.color;
  badge.textContent = meta.label;
  banner.appendChild(regWrap);
  banner.appendChild(badge);
  root.appendChild(banner);

  const strip = document.createElement("div");
  strip.className = "flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2";
  const branch = document.createElement("span");
  branch.className = "truncate pr-2 text-[11px] font-medium text-slate-600";
  branch.textContent = vehicle.branchName;
  const speedBig = document.createElement("span");
  speedBig.className = "shrink-0 text-sm font-bold text-[#0B1E3B] tabular-nums";
  speedBig.textContent = `${vehicle.speedKmh.toFixed(0)} km/h${heading !== null ? ` · ${Math.round(heading)}°` : ""}`;
  strip.appendChild(branch);
  strip.appendChild(speedBig);
  root.appendChild(strip);

  const body = document.createElement("div");
  body.className = "space-y-1 px-3 py-2 text-[11px]";
  const addr = document.createElement("div");
  addr.className = "text-slate-600";
  addr.textContent = `${vehicle.companyName} · ${vehicle.latitude.toFixed(4)}, ${vehicle.longitude.toFixed(4)}`;
  body.appendChild(addr);

  const imei = document.createElement("div");
  imei.className = "font-mono text-[10px] text-slate-500";
  const ts = vehicle.lastPositionAt ? new Date(vehicle.lastPositionAt).getTime() : NaN;
  const freshness =
    vehicle.status === "NO_DATA" || Number.isNaN(ts)
      ? "NO GPS"
      : Date.now() - ts > 15 * 60_000
        ? "STALE / LAST KNOWN"
        : "LIVE";
  imei.textContent = `IMEI ${maskImei(vehicle.imei)} · ${freshness}${vehicle.isImmobilized ? " · IMMOBILIZED" : ""}`;
  body.appendChild(imei);
  if (vehicle.assignedDriverName) {
    const drv = document.createElement("div");
    drv.className = "text-[10px] text-slate-600";
    drv.textContent = `Driver: ${vehicle.assignedDriverName}`;
    body.appendChild(drv);
  }
  root.appendChild(body);
  return root;
}

function buildSelectedMarkerElement(vehicle: TrackingVehicle): HTMLDivElement {
  const meta = STATUS_META[vehicle.status] ?? STATUS_META.INACTIVE;
  const heading = resolveHeading(
    vehicle.heading,
    vehicle.status,
    vehicle.speedKmh,
    vehicle.lastPositionAt,
  );
  const el = document.createElement("div");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `Selected vehicle ${vehicle.registrationNumber}`);
  el.style.width = "30px";
  el.style.height = "30px";
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.justifyContent = "center";
  el.style.borderRadius = "9999px";
  el.style.backgroundColor = "#FFFFFF";
  el.style.border = "3px solid #0B1E3B";
  el.style.boxShadow = `0 0 0 6px ${meta.ring}, 0 4px 12px rgba(11,30,59,0.28)`;
  el.style.cursor = "pointer";

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");

  if (heading !== null) {
    svg.style.transform = `rotate(${heading}deg)`;
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M12 2L20 20L12 16L4 20Z");
    path.setAttribute("fill", meta.color);
    path.setAttribute("stroke", "#0B1E3B");
    path.setAttribute("stroke-width", "1.2");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
  } else {
    const shape =
      vehicle.status === "STOPPED"
        ? document.createElementNS(svgNS, "rect")
        : document.createElementNS(svgNS, "circle");
    if (vehicle.status === "STOPPED") {
      shape.setAttribute("x", "6");
      shape.setAttribute("y", "6");
      shape.setAttribute("width", "12");
      shape.setAttribute("height", "12");
      shape.setAttribute("rx", "2.5");
    } else {
      shape.setAttribute("cx", "12");
      shape.setAttribute("cy", "12");
      shape.setAttribute("r", "6");
    }
    shape.setAttribute("fill", meta.color);
    shape.setAttribute("stroke", "#0B1E3B");
    shape.setAttribute("stroke-width", "1.2");
    svg.appendChild(shape);
  }

  el.appendChild(svg);
  return el;
}

function registerMarkerIcons(map: maplibregl.Map): void {
  const statuses: VehicleStatus[] = ["RUNNING", "IDLE", "STOPPED", "INACTIVE", "NO_DATA"];
  for (const s of statuses) {
    const color = STATUS_META[s].color;
    const arrowId = `fp-arrow-${s}`;
    const evArrowId = `fp-ev-arrow-${s}`;
    const dotId = `fp-dot-${s}`;
    const evDotId = `fp-ev-dot-${s}`;
    const squareId = `fp-square-${s}`;
    if (!map.hasImage(arrowId)) map.addImage(arrowId, createMarkerImageData(color, "arrow"));
    if (!map.hasImage(evArrowId)) map.addImage(evArrowId, createMarkerImageData(color, "ev-arrow"));
    if (!map.hasImage(dotId)) map.addImage(dotId, createMarkerImageData(color, "dot"));
    if (!map.hasImage(evDotId)) map.addImage(evDotId, createMarkerImageData(color, "ev-dot"));
    if (!map.hasImage(squareId)) map.addImage(squareId, createMarkerImageData(color, "square"));
  }
}

interface LiveMapProps {
  vehicles: TrackingVehicle[];
  geofences?: GeofenceOverlayItem[];
  showGeofences?: boolean;
  mapLayer?: LiveMapLayer;
  selectedVehicleId: string | null;
  checkedIds?: Set<string>;
  tripRoute?: Array<[number, number]>;
  playbackOverlay?: PlaybackOverlayState | null;
  isDrawerOpen?: boolean;
  onSelectVehicle: (vehicleId: string) => void;
  fitTrigger: number;
}

export function LiveMap({
  vehicles,
  geofences = [],
  showGeofences = false,
  mapLayer = "voyager",
  selectedVehicleId,
  checkedIds,
  tripRoute = [],
  playbackOverlay = null,
  isDrawerOpen = false,
  onSelectVehicle,
  fitTrigger,
}: LiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const hoverPopupRef = useRef<maplibregl.Popup | null>(null);
  const selectedMarkerRef = useRef<maplibregl.Marker | null>(null);
  const playbackCursorRef = useRef<maplibregl.Marker | null>(null);
  const playbackStaticRef = useRef<maplibregl.Marker[]>([]);
  const lastFlownIdRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const vehiclesRef = useRef<TrackingVehicle[]>(vehicles);
  const isDrawerOpenRef = useRef(isDrawerOpen);
  const onSelectRef = useRef(onSelectVehicle);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    vehiclesRef.current = vehicles;
  }, [vehicles]);

  useEffect(() => {
    isDrawerOpenRef.current = isDrawerOpen;
    if (isDrawerOpen) {
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = null;
    }
  }, [isDrawerOpen]);

  useEffect(() => {
    onSelectRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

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

  const toGeoJson = (list: TrackingVehicle[]): GeoJSON.FeatureCollection => ({
    type: "FeatureCollection",
    features: list
      .filter((v) => Number.isFinite(v.latitude) && Number.isFinite(v.longitude))
      .map((v) => {
        const heading = resolveHeading(v.heading, v.status, v.speedKmh, v.lastPositionAt);
        const category = classifyVehicleCategory(v);
        const iconName =
          heading !== null
            ? category === "ev"
              ? `fp-ev-arrow-${v.status}`
              : `fp-arrow-${v.status}`
            : category === "ev"
              ? `fp-ev-dot-${v.status}`
              : v.status === "STOPPED"
                ? `fp-square-${v.status}`
                : `fp-dot-${v.status}`;
        return {
          type: "Feature",
          properties: {
            id: v.id,
            reg: v.registrationNumber,
            status: v.status,
            category,
            iconName,
            heading: heading ?? 0,
            hasValidHeading: heading !== null,
          },
          geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
        };
      }),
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

  const installLayers = useRef(
    (
      map: maplibregl.Map,
      list: TrackingVehicle[],
      fences: GeofenceOverlayItem[],
      showFences: boolean,
    ) => {
      registerMarkerIcons(map);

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

      if (!map.getSource("multi-selected")) {
        map.addSource("multi-selected", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "multi-selected-ring",
          type: "circle",
          source: "multi-selected",
          paint: {
            "circle-radius": 13,
            "circle-color": "rgba(14, 165, 233, 0.14)",
            "circle-stroke-width": 2.5,
            "circle-stroke-color": "#0EA5E9",
          },
        });
      }

      if (!map.getSource("trip-route")) {
        map.addSource("trip-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({
          id: "trip-route-line",
          type: "line",
          source: "trip-route",
          paint: { "line-color": "#1D4ED8", "line-width": 4, "line-opacity": 0.85 },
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

        // WebGL symbol layer for high-performance directional heading arrows (F-11)
        map.addLayer({
          id: "unclustered-point",
          type: "symbol",
          source: "fleet",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": ["get", "iconName"],
            "icon-size": [
              "case",
              ["get", "hasValidHeading"],
              0.48,
              0.42,
            ],
            "icon-rotate": ["get", "heading"],
            "icon-rotation-alignment": "map",
            "icon-allow-overlap": true,
            "icon-ignore-placement": true,
          },
        });

        map.on("click", "clusters", (e) => {
          hoverPopupRef.current?.remove();
          hoverPopupRef.current = null;
          const feature = e.features?.[0];
          if (!feature || feature.geometry.type !== "Point") return;
          const clusterId = feature.properties?.cluster_id as number;
          const src = map.getSource("fleet") as maplibregl.GeoJSONSource;
          void src.getClusterExpansionZoom(clusterId).then((zoom) => {
            map.easeTo({
              center: (feature.geometry as GeoJSON.Point).coordinates as [number, number],
              zoom,
            });
          });
        });

        // Clicking a marker dismisses any preview popup (F-12) and opens the right-side drawer
        map.on("click", "unclustered-point", (e) => {
          hoverPopupRef.current?.remove();
          hoverPopupRef.current = null;
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (id) onSelectRef.current(id);
        });

        map.on("mouseenter", "unclustered-point", (e) => {
          map.getCanvas().style.cursor = "pointer";
          // Never open floating popup behind the VehicleDetailsDrawer (F-12)
          if (isDrawerOpenRef.current) return;
          const id = e.features?.[0]?.properties?.id as string | undefined;
          if (!id) return;
          const target = vehiclesRef.current.find((v) => v.id === id);
          if (!target) return;
          hoverPopupRef.current?.remove();
          hoverPopupRef.current = new maplibregl.Popup({
            offset: 16,
            closeButton: false,
            closeOnClick: true,
          })
            .setLngLat([target.longitude, target.latitude])
            .setDOMContent(buildPopupElement(target))
            .addTo(map);
        });

        map.on("mouseleave", "unclustered-point", () => {
          map.getCanvas().style.cursor = "";
          hoverPopupRef.current?.remove();
          hoverPopupRef.current = null;
        });

        map.on("mouseenter", "clusters", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "clusters", () => {
          map.getCanvas().style.cursor = "";
        });
      }
    },
  );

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

    const resizeObs =
      typeof ResizeObserver !== "undefined" && containerRef.current
        ? new ResizeObserver(() => map.resize())
        : null;
    if (resizeObs && containerRef.current) resizeObs.observe(containerRef.current);

    return () => {
      resizeObs?.disconnect();
      readyRef.current = false;
      hoverPopupRef.current?.remove();
      hoverPopupRef.current = null;
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      playbackStaticRef.current.forEach((m) => m.remove());
      playbackStaticRef.current = [];
      playbackCursorRef.current?.remove();
      playbackCursorRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap basemap tiles dynamically without destroying map layers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("basemap") as maplibregl.RasterTileSource | undefined;
    if (src && typeof src.setTiles === "function") {
      src.setTiles(MAP_TILES[mapLayer]);
    }
  }, [mapLayer]);

  // Update clustered fleet source in-place on telemetry updates (no map reload!)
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

  // Highlight checked multi-selected vehicles with cyan rings
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("multi-selected") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const feats: GeoJSON.Feature[] =
      checkedIds && checkedIds.size > 0
        ? vehicles
            .filter((v) => checkedIds.has(v.id) && Number.isFinite(v.latitude) && Number.isFinite(v.longitude))
            .map((v) => ({
              type: "Feature",
              properties: { id: v.id },
              geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
            }))
        : [];
    src.setData({ type: "FeatureCollection", features: feats });
  }, [checkedIds, vehicles]);

  // Draw selected trip route or active historical playback segments
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("trip-route") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const feats: GeoJSON.Feature[] = [];
    if (playbackOverlay?.active && playbackOverlay.showRoute) {
      for (const seg of playbackOverlay.segments) {
        if (seg.length >= 2) {
          feats.push({
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: seg },
          });
        }
      }
    } else if (tripRoute.length >= 2) {
      feats.push({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: tripRoute },
      });
    }
    src.setData({ type: "FeatureCollection", features: feats });
    if (feats.length > 0 && playbackOverlay?.active) {
      const bounds = new maplibregl.LngLatBounds();
      for (const seg of playbackOverlay.segments) {
        for (const pt of seg) bounds.extend(pt);
      }
      if (!bounds.isEmpty()) {
        map.fitBounds(bounds, { padding: { top: 70, bottom: 130, left: 48, right: 48 }, maxZoom: 14, duration: 500 });
      }
    }
  }, [playbackOverlay?.active, playbackOverlay?.showRoute, playbackOverlay?.segments, tripRoute]);

  // Draw playback static markers (start, end, stops, idles, violations)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    playbackStaticRef.current.forEach((m) => m.remove());
    playbackStaticRef.current = [];
    if (!playbackOverlay?.active) return;

    const addDot = (lon: number, lat: number, bg: string, size: number, title: string) => {
      const el = document.createElement("div");
      el.title = title;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = bg;
      el.style.border = "2px solid #FFFFFF";
      el.style.boxShadow = "0 1px 4px rgba(0,0,0,0.35)";
      playbackStaticRef.current.push(new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map));
    };

    if (playbackOverlay.startPoint) addDot(playbackOverlay.startPoint.lon, playbackOverlay.startPoint.lat, "#22c55e", 14, "Trip Start");
    if (playbackOverlay.endPoint) addDot(playbackOverlay.endPoint.lon, playbackOverlay.endPoint.lat, "#0B1E3B", 14, "Trip End");
    if (playbackOverlay.showStops) {
      for (const s of playbackOverlay.stops) addDot(s.lon, s.lat, "#ef4444", 10, `Stop ${s.durationMin}m`);
    }
    if (playbackOverlay.showIdles) {
      for (const i of playbackOverlay.idles) addDot(i.lon, i.lat, "#f59e0b", 10, `Idle ${i.durationMin}m`);
    }
    if (playbackOverlay.showViolations) {
      for (const v of playbackOverlay.violations) addDot(v.lon, v.lat, "#b91c1c", 11, `Overspeed ${v.speedKmh} km/h`);
    }
  }, [playbackOverlay?.active, playbackOverlay?.startPoint, playbackOverlay?.endPoint, playbackOverlay?.stops, playbackOverlay?.idles, playbackOverlay?.violations, playbackOverlay?.showStops, playbackOverlay?.showIdles, playbackOverlay?.showViolations]);

  // Moving historical playback cursor marker synchronized with bottom bar
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pt = playbackOverlay?.active ? playbackOverlay.currentPoint : null;
    if (!pt) {
      playbackCursorRef.current?.remove();
      playbackCursorRef.current = null;
      return;
    }
    const course = normalizeCourse(pt.course);
    const el = document.createElement("div");
    el.style.width = "28px";
    el.style.height = "28px";
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.justifyContent = "center";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#FFFFFF";
    el.style.border = "2.5px solid #0B1E3B";
    el.style.boxShadow = "0 0 0 6px rgba(14,165,233,0.35)";

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    if (course !== null) {
      svg.style.transform = `rotate(${course}deg)`;
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", "M12 2L20 20L12 16L4 20Z");
      path.setAttribute("fill", "#0EA5E9");
      path.setAttribute("stroke", "#0B1E3B");
      path.setAttribute("stroke-width", "1.2");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
    } else {
      const circle = document.createElementNS(svgNS, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "6");
      circle.setAttribute("fill", "#0EA5E9");
      circle.setAttribute("stroke", "#0B1E3B");
      circle.setAttribute("stroke-width", "1.2");
      svg.appendChild(circle);
    }
    el.appendChild(svg);

    playbackCursorRef.current?.remove();
    playbackCursorRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([pt.lon, pt.lat])
      .addTo(map);
  }, [playbackOverlay?.active, playbackOverlay?.currentPoint]);

  // Update selected vehicle highlight marker without hijacking camera on every telemetry tick
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedVehicleId) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      lastFlownIdRef.current = null;
      return;
    }

    const target = vehicles.find((v) => v.id === selectedVehicleId);
    if (!target) {
      selectedMarkerRef.current?.remove();
      selectedMarkerRef.current = null;
      return;
    }

    hoverPopupRef.current?.remove();
    hoverPopupRef.current = null;

    selectedMarkerRef.current?.remove();
    const el = buildSelectedMarkerElement(target);
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([target.longitude, target.latitude])
      .addTo(map);
    selectedMarkerRef.current = marker;

    // Only fly camera when selection changes, accounting for the right-side drawer width (F-12)
    if (lastFlownIdRef.current !== selectedVehicleId) {
      lastFlownIdRef.current = selectedVehicleId;
      const rightPad = isDrawerOpen && window.innerWidth >= 1024 ? 420 : 32;
      map.flyTo({
        center: [target.longitude, target.latitude],
        zoom: Math.max(map.getZoom(), 13.5),
        padding: { top: 64, bottom: 32, left: 24, right: rightPad },
        duration: 650,
      });
    }
  }, [selectedVehicleId, vehicles, isDrawerOpen]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fitTrigger === 0) return;
    if (vehicles.length === 0) {
      map.flyTo({ center: SYDNEY_CENTER, zoom: 10.5 });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const v of vehicles) bounds.extend([v.longitude, v.latitude]);
    const rightPad = isDrawerOpen && window.innerWidth >= 1024 ? 420 : 64;
    map.fitBounds(bounds, { padding: { top: 64, bottom: 48, left: 48, right: rightPad }, maxZoom: 13, duration: 700 });
  }, [fitTrigger, vehicles, isDrawerOpen]);

  return (
    <div className="fp-no-pull-refresh relative z-0 h-full w-full">
      <div ref={containerRef} className="z-0 h-full w-full" />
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
      <div
        className={`pointer-events-auto absolute top-4 left-4 z-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-200 bg-white/92 px-3.5 py-2 text-xs shadow-sm backdrop-blur-md ${
          isDrawerOpen ? "max-w-[calc(100%-2rem)] lg:max-w-[calc(100%-27rem)]" : "max-w-[calc(100%-5rem)]"
        }`}
      >
        <span className="font-bold text-[#0B1E3B]">Sydney Live</span>
        <span className="h-3.5 w-px bg-slate-200" />
        {(["RUNNING", "IDLE", "STOPPED", "INACTIVE", "NO_DATA"] as VehicleStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5 text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_META[s].color }} />
            {STATUS_META[s].label}
          </span>
        ))}
        <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />
        <span className="hidden text-[10.5px] text-slate-500 sm:inline">Arrow = live heading · Ring = EV · Cyan = selected</span>
      </div>
    </div>
  );
}
