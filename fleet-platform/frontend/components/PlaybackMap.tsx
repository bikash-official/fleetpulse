"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";

const SYDNEY: [number, number] = [151.2093, -33.8688];

export interface PlaybackStop {
  lat: number;
  lon: number;
  startAt: string;
  endAt: string;
  durationMin: number;
}

export interface PlaybackViolation {
  lat: number;
  lon: number;
  speedKmh: number;
  at: string;
}

interface PlaybackMapProps {
  segments: Array<Array<[number, number]>>;
  stops: PlaybackStop[];
  idles: PlaybackStop[];
  violations: PlaybackViolation[];
  currentPoint: { lat: number; lon: number; course: number; speedKmh: number; fixTime: string } | null;
  startPoint: { lat: number; lon: number } | null;
  endPoint: { lat: number; lon: number } | null;
  showRoute: boolean;
  showStops: boolean;
  showIdles: boolean;
  showViolations: boolean;
}

export function PlaybackMap({
  segments,
  stops,
  idles,
  violations,
  currentPoint,
  startPoint,
  endPoint,
  showRoute,
  showStops,
  showIdles,
  showViolations,
}: PlaybackMapProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const readyRef = useRef(false);
  const cursorMarkerRef = useRef<maplibregl.Marker | null>(null);
  const staticMarkersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!hostRef.current || mapRef.current) return;
    if (typeof maplibregl.setWorkerUrl === "function") {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    }
    const map = new maplibregl.Map({
      container: hostRef.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: "raster",
            tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}"],
            tileSize: 256,
          },
        },
        layers: [{ id: "basemap-layer", type: "raster", source: "basemap", minzoom: 0, maxzoom: 19 }],
      },
      center: SYDNEY,
      zoom: 11,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl(), "bottom-right");
    map.on("load", () => {
      readyRef.current = true;
      map.addSource("playback-route", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "playback-route-line",
        type: "line",
        source: "playback-route",
        paint: { "line-color": "#1D4ED8", "line-width": 4, "line-opacity": 0.85 },
      });
    });
    mapRef.current = map;
    return () => {
      readyRef.current = false;
      staticMarkersRef.current.forEach((m) => m.remove());
      cursorMarkerRef.current?.remove();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Draw multi-segment route (preserves GPS gaps cleanly without fake straight lines)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !readyRef.current) return;
    const src = map.getSource("playback-route") as maplibregl.GeoJSONSource | undefined;
    if (!src) return;
    const features: GeoJSON.Feature[] = showRoute
      ? segments.map((coords) => ({
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates: coords },
        }))
      : [];
    src.setData({ type: "FeatureCollection", features });

    if (segments.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      for (const seg of segments) {
        for (const pt of seg) bounds.extend(pt);
      }
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 500 });
    }
  }, [segments, showRoute]);

  // Draw start, end, stop, idle, and speed-violation markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    staticMarkersRef.current.forEach((m) => m.remove());
    staticMarkersRef.current = [];

    const addDot = (lon: number, lat: number, bg: string, size: number, title: string) => {
      const el = document.createElement("div");
      el.title = title;
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = bg;
      el.style.border = "2px solid #FFFFFF";
      el.style.boxShadow = "0 1px 4px rgba(0,0,0,0.35)";
      staticMarkersRef.current.push(new maplibregl.Marker({ element: el }).setLngLat([lon, lat]).addTo(map));
    };

    if (startPoint) addDot(startPoint.lon, startPoint.lat, "#22c55e", 14, "Trip Start");
    if (endPoint) addDot(endPoint.lon, endPoint.lat, "#0B1E3B", 14, "Trip End");
    if (showStops) {
      for (const s of stops) addDot(s.lon, s.lat, "#ef4444", 10, `Stop ${s.durationMin}m`);
    }
    if (showIdles) {
      for (const i of idles) addDot(i.lon, i.lat, "#f59e0b", 10, `Idle ${i.durationMin}m`);
    }
    if (showViolations) {
      for (const v of violations) addDot(v.lon, v.lat, "#b91c1c", 11, `Overspeed ${v.speedKmh} km/h`);
    }
  }, [startPoint, endPoint, stops, idles, violations, showStops, showIdles, showViolations]);

  // Moving playback cursor marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!currentPoint) {
      cursorMarkerRef.current?.remove();
      cursorMarkerRef.current = null;
      return;
    }
    if (!cursorMarkerRef.current) {
      const el = document.createElement("div");
      el.style.width = "18px";
      el.style.height = "18px";
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = "#0EA5E9";
      el.style.border = "3px solid #0B1E3B";
      el.style.boxShadow = "0 0 0 5px rgba(14,165,233,0.3)";
      cursorMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([currentPoint.lon, currentPoint.lat])
        .addTo(map);
    } else {
      cursorMarkerRef.current.setLngLat([currentPoint.lon, currentPoint.lat]);
    }
  }, [currentPoint]);

  return <div ref={hostRef} className="h-[460px] w-full rounded-xl border border-slate-200 dark:border-[#1E3354]" />;
}
