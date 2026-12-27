"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import { normalizeCourse } from "@/lib/map-markers";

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

  // Moving playback cursor marker (rotates using validated GPS course only)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!currentPoint) {
      cursorMarkerRef.current?.remove();
      cursorMarkerRef.current = null;
      return;
    }
    const course = normalizeCourse(currentPoint.course);
    const el = document.createElement("div");
    el.style.width = "26px";
    el.style.height = "26px";
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.justifyContent = "center";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#FFFFFF";
    el.style.border = "2.5px solid #0B1E3B";
    el.style.boxShadow = "0 0 0 5px rgba(14,165,233,0.32)";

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

    cursorMarkerRef.current?.remove();
    cursorMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([currentPoint.lon, currentPoint.lat])
      .addTo(map);
  }, [currentPoint]);

  return <div ref={hostRef} className="h-[460px] w-full rounded-xl border border-slate-200 dark:border-[#1E3354]" />;
}
