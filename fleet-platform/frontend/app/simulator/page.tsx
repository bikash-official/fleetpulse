"use client";

import { useState } from "react";
import { AlertTriangle, Play, Square, Zap } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface SimSession {
  id: string;
  imei: string;
  protocol: string;
  host: string;
  port: number;
  intervalSec: number;
  waypointCount: number;
  sentCount: number;
  failedCount: number;
  startedAt: string;
  lastSentAt: string | null;
  lastEvent: string | null;
}

export default function SimulatorPage() {
  const [imei, setImei] = useState("864210060000001");
  const [protocol, setProtocol] = useState<"teltonika" | "gt06" | "osmand">("osmand");
  const [host, setHost] = useState("127.0.0.1");
  const [port, setPort] = useState("5055");
  const [intervalSec, setIntervalSec] = useState("10");
  const [gpxXml, setGpxXml] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const simRes = useApiResource<{ devOnly: boolean; simulations: SimSession[] }>(
    "/api/simulator/active",
    { refreshInterval: 3000 },
  );
  const { data, mutate } = simRes;

  const onProtoChange = (p: "teltonika" | "gt06" | "osmand") => {
    setProtocol(p);
    setPort(p === "teltonika" ? "5027" : p === "gt06" ? "5023" : "5055");
  };

  const start = async () => {
    setFeedback(null);
    try {
      const res = await fuelFetchJson<{ warning: string; imei: string }>("/api/simulator/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imei, protocol, host, port: Number(port), intervalSec: Number(intervalSec), gpxXml: gpxXml || undefined }),
      });
      setFeedback(`Started simulator for ${res.imei}. ${res.warning}`);
      await mutate();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Failed to start simulator.");
    }
  };

  const stop = async (targetImei: string) => {
    await fuelFetchJson("/api/simulator/stop", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imei: targetImei }),
    });
    setFeedback(`Stopped simulator for ${targetImei}.`);
    await mutate();
  };

  const triggerScenario = async (scenario: string) => {
    const res = await fuelFetchJson<{ message: string }>("/api/simulator/scenario", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imei, scenario }),
    });
    setFeedback(res.message);
  };

  return (
    <AppShell title="GPS Tracker Simulator" subtitle="Development & QA harness for Teltonika, Concox, OsmAnd, GPX routes & alert scenarios">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Gateway", href: "/gateway" }, { label: "Simulator" }]}
        title="GPS Tracker Simulator"
        badge="DEV ONLY"
        description="Synthetic packet emitter for local testing. Automatically disabled when NODE_ENV=production."
      />

      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            <strong>Simulator ≠ Hardware Verification:</strong> Simulated positions test TCP/HTTP framing, ingestion reliability, and alerts only. Always verify physical trackers over live AU 4G cellular APNs before launch.
          </p>
        </div>
      </div>

      <ResourceStatusBanner resources={[simRes]} title="Simulator unavailable" />
      {feedback && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs text-sky-950">
          {feedback}
        </div>
      )}

      <section className="fp-card grid grid-cols-1 gap-3 p-5 text-xs md:grid-cols-5">
        <label>IMEI (14–16 digits)<input value={imei} onChange={(e) => setImei(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <label>Protocol<select value={protocol} onChange={(e) => onProtoChange(e.target.value as "teltonika" | "gt06" | "osmand")} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"><option value="osmand">OsmAnd HTTP (5055)</option><option value="teltonika">Teltonika Codec 8/8E (5027)</option><option value="gt06">GT06 / Concox JM-LL01 (5023)</option></select></label>
        <label>Host<input value={host} onChange={(e) => setHost(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <label>Port<input type="number" value={port} onChange={(e) => setPort(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <label>Interval (sec)<select value={intervalSec} onChange={(e) => setIntervalSec(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"><option value="10">10s</option><option value="30">30s</option><option value="60">60s</option></select></label>
        <label className="md:col-span-5">Optional GPX Waypoints XML (defaults to Sydney CBD loop)
          <textarea value={gpxXml} onChange={(e) => setGpxXml(e.target.value)} rows={2} placeholder='<trkpt lat="-33.8688" lon="151.2093"></trkpt>' className="mt-1 w-full rounded-lg border p-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <div className="flex flex-wrap gap-2 md:col-span-5">
          <button type="button" onClick={() => void start()} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 text-xs font-semibold text-white cursor-pointer"><Play className="h-3.5 w-3.5" aria-hidden="true" /> Start Simulation</button>
          <button type="button" onClick={() => void triggerScenario("harsh_brake")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer"><Zap className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" /> Harsh Brake</button>
          <button type="button" onClick={() => void triggerScenario("overspeed")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer"><Zap className="h-3.5 w-3.5 text-orange-600" aria-hidden="true" /> Overspeed</button>
          <button type="button" onClick={() => void triggerScenario("sos")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold text-red-700 cursor-pointer"><Zap className="h-3.5 w-3.5 text-red-600" aria-hidden="true" /> SOS Panic</button>
          <button type="button" onClick={() => void triggerScenario("geofence_breach")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer"><Zap className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" /> Geofence Breach</button>
        </div>
      </section>

      <section className="fp-card overflow-hidden">
        <div className="border-b px-5 py-3 text-sm font-bold text-[#0B1E3B] dark:border-[#1E3354] dark:text-white">Active Simulations ({data?.simulations.length ?? 0})</div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-700 dark:bg-[#10213A] dark:text-slate-200">
              <tr><th className="px-4 py-2">IMEI</th><th className="px-4 py-2">Target</th><th className="px-4 py-2">Sent / Failed</th><th className="px-4 py-2">Last Event</th><th className="px-4 py-2">Action</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {(data?.simulations ?? []).length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">No active simulations. Click Start Simulation above.</td></tr>
              ) : (
                (data?.simulations ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{s.imei}</td>
                    <td className="px-4 py-2.5">{s.protocol} → {s.host}:{s.port} ({s.intervalSec}s)</td>
                    <td className="px-4 py-2.5 tabular-nums">{s.sentCount} / <span className={s.failedCount > 0 ? "text-red-700 font-bold" : ""}>{s.failedCount}</span></td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{s.lastEvent ?? "—"}</td>
                    <td className="px-4 py-2.5"><button type="button" onClick={() => void stop(s.imei)} className="inline-flex items-center gap-1 rounded border border-red-300 px-2.5 py-1 text-[11px] font-semibold text-red-700 cursor-pointer"><Square className="h-3 w-3" aria-hidden="true" /> Stop</button></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
