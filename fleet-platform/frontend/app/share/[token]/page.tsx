"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import {
  Clock,
  ExternalLink,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Route,
  ShieldCheck,
  UserCheck,
  AlertCircle,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

interface SharedVehiclePayload {
  plate: string;
  name: string;
  status: string;
  expiresAt: string;
  location?: {
    latitude: number | null;
    longitude: number | null;
    speedKmh: number;
    heading: number;
    lastPositionAt: string | null;
  };
  driver?: {
    name: string;
    phone?: string;
  };
  eta?: string | null;
  region?: {
    company: string;
    branch: string;
  };
  trips?: Array<{
    code: string;
    startAt: string;
    endAt: string | null;
    distanceKm: number;
  }>;
}

const STATUS_STYLE: Record<string, { bg: string; dot: string; label: string }> = {
  RUNNING: { bg: "bg-emerald-100 text-emerald-900", dot: "bg-emerald-600", label: "Running" },
  IDLE: { bg: "bg-amber-100 text-amber-900", dot: "bg-amber-600", label: "Idle" },
  STOPPED: { bg: "bg-red-100 text-red-900", dot: "bg-red-600", label: "Stopped" },
  INACTIVE: { bg: "bg-slate-200 text-slate-800", dot: "bg-slate-600", label: "Inactive" },
  NO_DATA: { bg: "bg-slate-200 text-slate-800", dot: "bg-slate-500", label: "No Data" },
};

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return "Expired";
  const totalSec = Math.floor(msRemaining / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function PublicShareMap({
  latitude,
  longitude,
  plate,
  speedKmh,
  heading,
}: {
  latitude: number;
  longitude: number;
  plate: string;
  speedKmh: number;
  heading: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);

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
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            attribution: "&copy; Esri &copy; OpenStreetMap contributors",
          },
        },
        layers: [{ id: "basemap-layer", type: "raster", source: "basemap", minzoom: 0, maxzoom: 19 }],
      },
      center: [longitude, latitude],
      zoom: 13.5,
      attributionControl: false,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    mapRef.current = map;

    const resizeObs =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => map.resize()) : null;
    resizeObs?.observe(hostRef.current);

    return () => {
      resizeObs?.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [latitude, longitude]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const el = document.createElement("div");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `Shared vehicle ${plate} at ${speedKmh.toFixed(0)} km/h`);
    el.style.position = "relative";
    el.style.width = "30px";
    el.style.height = "30px";
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.justifyContent = "center";
    el.style.borderRadius = "9999px";
    el.style.backgroundColor = "#FFFFFF";
    el.style.border = "3px solid #0B1E3B";
    el.style.boxShadow = "0 0 0 6px rgba(29, 78, 216, 0.25), 0 4px 12px rgba(11,30,59,0.28)";

    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    if (Number.isFinite(heading) && speedKmh > 0) {
      svg.style.transform = `rotate(${heading}deg)`;
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("d", "M12 2L20 20L12 16L4 20Z");
      path.setAttribute("fill", "#1D4ED8");
      path.setAttribute("stroke", "#0B1E3B");
      path.setAttribute("stroke-width", "1.2");
      path.setAttribute("stroke-linejoin", "round");
      svg.appendChild(path);
    } else {
      const circle = document.createElementNS(svgNS, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "6");
      circle.setAttribute("fill", "#1D4ED8");
      circle.setAttribute("stroke", "#0B1E3B");
      circle.setAttribute("stroke-width", "1.2");
      svg.appendChild(circle);
    }
    el.appendChild(svg);

    const badge = document.createElement("span");
    badge.textContent = `${plate} · ${speedKmh.toFixed(0)} km/h`;
    badge.style.position = "absolute";
    badge.style.bottom = "36px";
    badge.style.left = "50%";
    badge.style.transform = "translateX(-50%)";
    badge.style.whiteSpace = "nowrap";
    badge.style.padding = "2px 8px";
    badge.style.borderRadius = "6px";
    badge.style.fontSize = "11px";
    badge.style.fontWeight = "700";
    badge.style.color = "#FFFFFF";
    badge.style.backgroundColor = "#0B1E3B";
    badge.style.boxShadow = "0 2px 6px rgba(0,0,0,0.28)";
    el.appendChild(badge);

    markerRef.current?.remove();
    markerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat([longitude, latitude])
      .addTo(map);
    map.easeTo({ center: [longitude, latitude], duration: 500 });
  }, [latitude, longitude, plate, speedKmh, heading]);

  return (
    <div
      ref={hostRef}
      aria-label="Read-only live vehicle location map"
      className="h-[340px] w-full sm:h-[420px]"
    />
  );
}

function PublicShareViewerInner() {
  const params = useParams<{ token: string }>();
  const rawToken = params?.token ?? "";
  const token = typeof rawToken === "string" ? decodeURIComponent(rawToken) : "";

  const [data, setData] = useState<SharedVehiclePayload | null>(null);
  const [errorState, setErrorState] = useState<"expired" | "network" | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");
  const [nowMs, setNowMs] = useState(0);

  const loadShare = useCallback(async (): Promise<boolean> => {
    if (!token) {
      setErrorState("expired");
      setLoading(false);
      return false;
    }
    try {
      // Strictly public request: NO Authorization header, NO x-tenant-id header
      const res = await fetch(`${API_BASE_URL}/api/tracking/share/${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (res.status === 401 || res.status === 404) {
        setData(null);
        setErrorState("expired");
        setLoading(false);
        return false;
      }
      if (!res.ok) {
        setErrorState("network");
        setLoading(false);
        return true;
      }
      const json = (await res.json()) as SharedVehiclePayload;
      setData(json);
      setErrorState(null);
      setLastRefreshed(new Date().toISOString().slice(11, 19));
      setLoading(false);
      return true;
    } catch {
      setErrorState("network");
      setLoading(false);
      return true;
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    let pollId: number | null = null;
    void Promise.resolve().then(async () => {
      if (!active) return;
      setNowMs(Date.now());
      const keepPolling = await loadShare();
      if (active && keepPolling) {
        pollId = window.setInterval(() => {
          void loadShare().then((ok) => {
            if (!ok && pollId !== null) {
              window.clearInterval(pollId);
              pollId = null;
            }
          });
        }, 30_000);
      }
    });
    const tickId = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      active = false;
      if (pollId !== null) window.clearInterval(pollId);
      window.clearInterval(tickId);
    };
  }, [loadShare]);

  const expiresMs = data?.expiresAt ? new Date(data.expiresAt).getTime() : 0;
  const msLeft = expiresMs > 0 && nowMs > 0 ? expiresMs - nowMs : 0;
  const isExpired = errorState === "expired" || (Boolean(data) && nowMs > 0 && expiresMs > 0 && msLeft <= 0);
  const statusMeta = STATUS_STYLE[data?.status ?? "NO_DATA"] ?? STATUS_STYLE.NO_DATA;

  const hasCoords =
    data?.location &&
    typeof data.location.latitude === "number" &&
    typeof data.location.longitude === "number" &&
    Number.isFinite(data.location.latitude) &&
    Number.isFinite(data.location.longitude);

  const mapsUrl = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${data!.location!.latitude},${data!.location!.longitude}`
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900">
      <header className="bg-[#0B1E3B] px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D4ED8] text-xs font-extrabold tracking-tight text-white">
              FP
            </div>
            <div>
              <div className="text-sm font-bold leading-tight">FleetPulse</div>
              <div className="text-[11px] text-sky-200">Live Tracking Share View</div>
            </div>
          </div>
          {data && !isExpired && (
            <div className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold tabular-nums text-white">
              <Clock className="h-3.5 w-3.5 text-sky-200" />
              <span>{nowMs > 0 ? formatCountdown(msLeft) : "Active"}</span>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 p-4">
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-700 shadow-xs">
            Loading shared vehicle telemetry...
          </div>
        ) : isExpired ? (
          <section
            aria-label="Invalid or expired share link"
            className="mx-auto max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm"
          >
            <AlertCircle className="mx-auto h-10 w-10 text-red-700" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">Link expired or invalid</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              This FleetPulse live tracking link is no longer active or its signature could not be verified. Request a new link from the fleet operator.
            </p>
          </section>
        ) : errorState === "network" && !data ? (
          <section className="mx-auto max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto h-10 w-10 text-amber-700" />
            <h1 className="mt-3 text-lg font-bold text-slate-900">Unable to reach tracking feed</h1>
            <p className="mt-1.5 text-sm text-slate-600">
              Please check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void loadShare();
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </section>
        ) : data ? (
          <>
            {/* Vehicle Summary Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h1 className="font-mono text-xl font-bold text-[#0B1E3B]">{data.plate}</h1>
                  <p className="text-sm font-medium text-slate-700">{data.name}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${statusMeta.bg}`}>
                  <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
                  {statusMeta.label}
                </span>
              </div>
              {data.region && (
                <p className="mt-2 text-xs text-slate-600">
                  {data.region.company} · {data.region.branch}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  Read-only link · auto-refreshes every 30s
                </span>
                {lastRefreshed && <span className="font-mono">Updated {lastRefreshed} UTC</span>}
              </div>
            </section>

            {/* Opted-in Location Map */}
            {data.location && (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                {hasCoords ? (
                  <PublicShareMap
                    latitude={data.location.latitude!}
                    longitude={data.location.longitude!}
                    plate={data.plate}
                    speedKmh={data.location.speedKmh}
                    heading={data.location.heading}
                  />
                ) : (
                  <div className="flex h-48 items-center justify-center bg-slate-50 text-sm text-slate-600">
                    No GPS coordinates reported yet.
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-3.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <MapPin className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      {hasCoords
                        ? `${data.location.latitude!.toFixed(5)}, ${data.location.longitude!.toFixed(5)}`
                        : "Coordinates unavailable"}
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Navigation className="h-3 w-3" /> {data.location.speedKmh.toFixed(0)} km/h
                      </span>
                      <span>
                        {data.location.lastPositionAt
                          ? `Fix ${data.location.lastPositionAt.slice(0, 19).replace("T", " ")} UTC`
                          : "No recent fix"}
                      </span>
                    </div>
                  </div>
                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 font-semibold text-white hover:bg-[#16335F]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open Maps
                    </a>
                  )}
                </div>
              </section>
            )}

            {/* Opted-in ETA */}
            {"eta" in data && (
              <section className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                  <Clock className="h-4 w-4 text-[#1D4ED8]" /> Estimated Arrival (ETA)
                </span>
                <span className="font-semibold text-slate-900">{data.eta ?? "Not available"}</span>
              </section>
            )}

            {/* Opted-in Driver Info */}
            {data.driver && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
                <h2 className="flex items-center gap-1.5 font-bold text-slate-900">
                  <UserCheck className="h-4 w-4 text-[#1D4ED8]" /> Driver
                </h2>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-800">{data.driver.name}</span>
                  {data.driver.phone && (
                    <a
                      href={`tel:${data.driver.phone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono font-semibold text-[#0B1E3B]"
                    >
                      <Phone className="h-3.5 w-3.5" /> {data.driver.phone}
                    </a>
                  )}
                </div>
              </section>
            )}

            {/* Opted-in Trip History */}
            {data.trips && (
              <section className="rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-xs">
                <h2 className="flex items-center gap-1.5 font-bold text-slate-900">
                  <Route className="h-4 w-4 text-[#1D4ED8]" /> Recent Trips ({data.trips.length})
                </h2>
                {data.trips.length === 0 ? (
                  <p className="mt-2 text-slate-600">No trips recorded yet.</p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100">
                    {data.trips.map((t) => (
                      <div key={t.code} className="flex items-center justify-between gap-2 py-2">
                        <div>
                          <div className="font-mono font-semibold text-slate-900">{t.code}</div>
                          <div className="text-[11px] text-slate-600">
                            {t.startAt.slice(0, 16).replace("T", " ")} UTC
                          </div>
                        </div>
                        <span className="font-mono font-bold text-[#0B1E3B] tabular-nums">
                          {t.distanceKm.toFixed(1)} km
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-3 text-center text-[11px] text-slate-600">
        Powered by FleetPulse · Limited-time read-only tracking share
      </footer>
    </div>
  );
}

export default function PublicSharePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6 text-sm text-slate-700">
          Loading FleetPulse shared tracking view...
        </div>
      }
    >
      <PublicShareViewerInner />
    </Suspense>
  );
}
