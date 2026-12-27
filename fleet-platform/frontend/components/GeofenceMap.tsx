"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeofenceRecord } from "@/lib/fleet-api";

const SYDNEY_CENTER: [number, number] = [151.14, -33.87];

const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    "esri-streets": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      attribution: "&copy; Esri &copy; OpenStreetMap contributors",
    },
  },
  layers: [
    {
      id: "esri-streets-layer",
      type: "raster",
      source: "esri-streets",
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

interface GeofenceMapProps {
  geofences: GeofenceRecord[];
  draftPoints: Array<[number, number]>;
  onAddPoint: (coord: [number, number]) => void;
  className?: string;
}

export function GeofenceMap({
  geofences,
  draftPoints,
  onAddPoint,
  className,
}: GeofenceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const onAddPointRef = useRef(onAddPoint);

  useEffect(() => {
    onAddPointRef.current = onAddPoint;
  }, [onAddPoint]);

  const syncSources = useRef((fences: GeofenceRecord[], draft: Array<[number, number]>) => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    const existingGeoJson: GeoJSON.FeatureCollection = {
      type: "FeatureCollection",
      features: fences
        .filter((f) => Array.isArray(f.coordinates) && f.coordinates.length >= 3)
        .map((f) => ({
          type: "Feature",
          properties: { name: f.name, color: f.color || "#1D4ED8" },
          geometry: {
            type: "Polygon",
            coordinates: [f.coordinates],
          },
        })),
    };

    const existingSrc = map.getSource("geofences-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (existingSrc) {
      existingSrc.setData(existingGeoJson);
    }

    const draftFeatures: GeoJSON.Feature[] = [];
    if (draft.length >= 3) {
      draftFeatures.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "Polygon",
          coordinates: [[...draft, draft[0]]],
        },
      });
    } else if (draft.length >= 2) {
      draftFeatures.push({
        type: "Feature",
        properties: {},
        geometry: {
          type: "LineString",
          coordinates: draft,
        },
      });
    }
    for (const pt of draft) {
      draftFeatures.push({
        type: "Feature",
        properties: {},
        geometry: { type: "Point", coordinates: pt },
      });
    }

    const draftSrc = map.getSource("draft-src") as
      | maplibregl.GeoJSONSource
      | undefined;
    if (draftSrc) {
      draftSrc.setData({ type: "FeatureCollection", features: draftFeatures });
    }
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    if (typeof maplibregl.setWorkerUrl === "function") {
      maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
    }

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: SYDNEY_CENTER,
      zoom: 10.2,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    map.on("load", () => {
      loadedRef.current = true;

      map.addSource("geofences-src", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "geofences-fill",
        type: "fill",
        source: "geofences-src",
        paint: {
          "fill-color": ["get", "color"],
          "fill-opacity": 0.22,
        },
      });
      map.addLayer({
        id: "geofences-line",
        type: "line",
        source: "geofences-src",
        paint: {
          "line-color": ["get", "color"],
          "line-width": 2,
        },
      });

      map.addSource("draft-src", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "draft-fill",
        type: "fill",
        source: "draft-src",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "fill-color": "#0B1E3B",
          "fill-opacity": 0.2,
        },
      });
      map.addLayer({
        id: "draft-line",
        type: "line",
        source: "draft-src",
        paint: {
          "line-color": "#0B1E3B",
          "line-width": 2.5,
          "line-dasharray": [2, 2],
        },
      });
      map.addLayer({
        id: "draft-points",
        type: "circle",
        source: "draft-src",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 5,
          "circle-color": "#1D4ED8",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#FFFFFF",
        },
      });

      syncSources.current(geofences, draftPoints);
    });

    map.on("click", (e) => {
      onAddPointRef.current([
        Number(e.lngLat.lng.toFixed(5)),
        Number(e.lngLat.lat.toFixed(5)),
      ]);
    });

    mapRef.current = map;

    return () => {
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    syncSources.current(geofences, draftPoints);
  }, [geofences, draftPoints]);

  return (
    <div className={className ?? "relative h-[420px] w-full overflow-hidden rounded-xl border border-slate-200"}>
      <div ref={containerRef} className="h-full w-full cursor-crosshair" />
      <div className="pointer-events-none absolute top-3 left-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-xs">
        Click on the Sydney map to drop polygon vertices ({draftPoints.length}{" "}
        points)
      </div>
    </div>
  );
}
