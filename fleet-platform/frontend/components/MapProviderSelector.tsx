"use client";

import { useEffect } from "react";
import { AlertTriangle, Check, KeyRound, X } from "lucide-react";

export type MapProviderId =
  | "carto-voyager"
  | "carto-positron"
  | "osm"
  | "google-road"
  | "google-satellite"
  | "google-hybrid"
  | "google-terrain"
  | "mapbox-street"
  | "mapbox-satellite"
  | "mapbox-outdoors"
  | "mapbox-light"
  | "mapbox-dark"
  | "locationiq-street"
  | "locationiq-dark"
  | "locationiq-light";

export interface MapProviderOption {
  id: MapProviderId;
  label: string;
}

export interface MapProviderGroup {
  group: "CartoDB" | "OSM" | "Google" | "Mapbox" | "LocationIQ";
  requiresKey: boolean;
  envKeyName?: string;
  options: MapProviderOption[];
}

export const MAP_PROVIDER_GROUPS: readonly MapProviderGroup[] = [
  {
    group: "CartoDB",
    requiresKey: false,
    options: [
      { id: "carto-voyager", label: "Voyager (Default · Global)" },
      { id: "carto-positron", label: "Positron (Clean Light)" },
    ],
  },
  {
    group: "OSM",
    requiresKey: false,
    options: [{ id: "osm", label: "OpenStreetMap" }],
  },
  {
    group: "Google",
    requiresKey: true,
    envKeyName: "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY",
    options: [
      { id: "google-road", label: "Road" },
      { id: "google-satellite", label: "Satellite" },
      { id: "google-hybrid", label: "Hybrid" },
      { id: "google-terrain", label: "Terrain" },
    ],
  },
  {
    group: "Mapbox",
    requiresKey: true,
    envKeyName: "NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN",
    options: [
      { id: "mapbox-street", label: "Street" },
      { id: "mapbox-satellite", label: "Satellite" },
      { id: "mapbox-outdoors", label: "Outdoors" },
      { id: "mapbox-light", label: "Light" },
      { id: "mapbox-dark", label: "Dark" },
    ],
  },
  {
    group: "LocationIQ",
    requiresKey: true,
    envKeyName: "NEXT_PUBLIC_LOCATIONIQ_KEY",
    options: [
      { id: "locationiq-street", label: "Street" },
      { id: "locationiq-dark", label: "Dark" },
      { id: "locationiq-light", label: "Light" },
    ],
  },
];

export const ALL_MAP_PROVIDER_IDS: ReadonlySet<string> = new Set(
  MAP_PROVIDER_GROUPS.flatMap((g) => g.options.map((o) => o.id)),
);

export const MAP_PROVIDER_STORAGE_KEY = "fleetpulse_map_provider";
const MAP_PROVIDER_EVENT = "fleetpulse:map-provider";

export const CARTO_VOYAGER_TILE_URLS: string[] = [
  "https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
  "https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
  "https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
  "https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
];

export const CARTO_POSITRON_TILE_URLS: string[] = [
  "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
  "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
  "https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
  "https://d.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
];

export const OSM_TILE_URLS: string[] = [
  "https://a.tile.openstreetmap.org/{z}/{x}/{y}.png",
  "https://b.tile.openstreetmap.org/{z}/{x}/{y}.png",
  "https://c.tile.openstreetmap.org/{z}/{x}/{y}.png",
];

export function isProviderKeyConfigured(providerId: MapProviderId): boolean {
  if (providerId === "carto-voyager" || providerId === "carto-positron" || providerId === "osm") return true;
  if (providerId.startsWith("google-")) {
    return Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim());
  }
  if (providerId.startsWith("mapbox-")) {
    return Boolean(process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim());
  }
  if (providerId.startsWith("locationiq-")) {
    return Boolean(process.env.NEXT_PUBLIC_LOCATIONIQ_KEY?.trim());
  }
  return false;
}

export function getMapProviderDisplayName(providerId: MapProviderId): string {
  for (const g of MAP_PROVIDER_GROUPS) {
    const found = g.options.find((o) => o.id === providerId);
    if (found) return g.group === "OSM" ? "OSM" : g.group === "CartoDB" ? `Carto ${found.label.split(" ")[0]}` : `${g.group} · ${found.label}`;
  }
  return "Carto Voyager";
}

export function resolveProviderTileConfig(providerId: MapProviderId): {
  tiles: string[];
  attribution: string;
  configured: boolean;
  warning?: string;
} {
  if (providerId === "carto-voyager") {
    return {
      tiles: CARTO_VOYAGER_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      configured: true,
    };
  }
  if (providerId === "carto-positron") {
    return {
      tiles: CARTO_POSITRON_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      configured: true,
    };
  }
  if (providerId === "osm") {
    return {
      tiles: OSM_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors",
      configured: true,
    };
  }

  if (providerId.startsWith("mapbox-")) {
    const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
    if (token) {
      const styleMap: Record<string, string> = {
        "mapbox-street": "streets-v12",
        "mapbox-satellite": "satellite-v9",
        "mapbox-outdoors": "outdoors-v12",
        "mapbox-light": "light-v11",
        "mapbox-dark": "dark-v11",
      };
      const styleId = styleMap[providerId] ?? "streets-v12";
      return {
        tiles: [
          `https://api.mapbox.com/styles/v1/mapbox/${styleId}/tiles/{z}/{x}/{y}?access_token=${encodeURIComponent(token)}`,
        ],
        attribution: "&copy; Mapbox &copy; OpenStreetMap contributors",
        configured: true,
      };
    }
    return {
      tiles: CARTO_VOYAGER_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      configured: false,
      warning: "Configure API key in settings to enable Mapbox tiles. Showing CartoDB Voyager.",
    };
  }

  if (providerId.startsWith("locationiq-")) {
    const key = process.env.NEXT_PUBLIC_LOCATIONIQ_KEY?.trim();
    if (key) {
      const themeMap: Record<string, string> = {
        "locationiq-street": "streets",
        "locationiq-dark": "dark",
        "locationiq-light": "light",
      };
      const theme = themeMap[providerId] ?? "streets";
      return {
        tiles: [
          `https://tiles.locationiq.com/v3/${theme}/r/{z}/{x}/{y}.png?key=${encodeURIComponent(key)}`,
        ],
        attribution: "&copy; LocationIQ &copy; OpenStreetMap contributors",
        configured: true,
      };
    }
    return {
      tiles: CARTO_VOYAGER_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      configured: false,
      warning: "Configure API key in settings to enable LocationIQ tiles. Showing CartoDB Voyager.",
    };
  }

  if (providerId.startsWith("google-")) {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
    return {
      tiles: CARTO_VOYAGER_TILE_URLS,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
      configured: Boolean(key),
      warning: key
        ? "Google Maps JavaScript API layer is optional; showing CartoDB Voyager raster tiles inside MapLibre."
        : "Configure API key in settings to enable Google Maps. Showing CartoDB Voyager.",
    };
  }

  return {
    tiles: CARTO_VOYAGER_TILE_URLS,
    attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    configured: true,
  };
}

export function subscribeMapProvider(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(MAP_PROVIDER_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(MAP_PROVIDER_EVENT, callback);
  };
}

export function getMapProviderSnapshot(): MapProviderId {
  if (typeof window === "undefined") return "carto-voyager";
  try {
    const stored = window.localStorage.getItem(MAP_PROVIDER_STORAGE_KEY);
    if (stored && ALL_MAP_PROVIDER_IDS.has(stored)) {
      return stored as MapProviderId;
    }
  } catch {
    // Ignore storage errors
  }
  return "carto-voyager";
}

export function getMapProviderServerSnapshot(): MapProviderId {
  return "carto-voyager";
}

export function setStoredMapProvider(next: MapProviderId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MAP_PROVIDER_STORAGE_KEY, next);
    window.dispatchEvent(new Event(MAP_PROVIDER_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export interface MapProviderSelectorProps {
  open: boolean;
  selected: MapProviderId;
  containerRef: React.RefObject<HTMLElement | null>;
  onSelect: (providerId: MapProviderId) => void;
  onClose: () => void;
}

export function MapProviderSelector({
  open,
  selected,
  containerRef,
  onSelect,
  onClose,
}: MapProviderSelectorProps) {
  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, containerRef, onClose]);

  if (!open) return null;

  return (
    <div
      role="menu"
      aria-label="Map provider selector"
      data-testid="map-provider-selector"
      className="absolute right-full top-0 z-50 mr-2.5 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-[#1E3354] dark:bg-[#0B182C]"
    >
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2.5 dark:border-[#1E3354] dark:bg-[#10213A]">
        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          Map Provider
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close map provider selector"
          className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800 cursor-pointer dark:hover:bg-[#1E3354]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[380px] divide-y divide-slate-100 overflow-y-auto py-1 dark:divide-[#1E3354]">
        {MAP_PROVIDER_GROUPS.map((group) => {
          const configured = isProviderKeyConfigured(group.options[0].id);
          return (
            <div key={group.group} data-provider-group={group.group} className="px-2 py-2">
              <div className="mb-1 flex items-center justify-between px-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {group.group}
                </span>
                {!group.requiresKey ? (
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Free
                  </span>
                ) : configured ? (
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                    Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                    <KeyRound className="h-2.5 w-2.5" aria-hidden="true" />
                    Key needed
                  </span>
                )}
              </div>

              <div className="space-y-0.5">
                {group.options.map((opt) => {
                  const isActive = selected === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      data-map-provider={opt.id}
                      onClick={() => onSelect(opt.id)}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                        isActive
                          ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-sky-200"
                          : "text-slate-700 hover:bg-gray-50 dark:text-slate-200 dark:hover:bg-[#10213A]"
                      }`}
                    >
                      <span>{opt.label}</span>
                      {isActive && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              {group.requiresKey && !configured && (
                <p className="mt-1 flex items-start gap-1 px-1.5 text-[10px] leading-snug text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>Configure API key in settings.</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
