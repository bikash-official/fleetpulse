"use client";

import { useState } from "react";
import { Route, Send, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface RouteRow {
  id: string;
  name: string;
  corridor: string;
  originalDistanceKm: number;
  optimizedDistanceKm: number;
  fuelSavedPct: number;
  status: string;
  vehicle: { registrationNumber: string } | null;
  driver: { name: string } | null;
}

export default function RoutesPage() {
  const routesRes = useApiResource<RouteRow[]>("/api/routes");
  const routes = routesRes.data ?? [];
  const { mutate } = routesRes;
  const [name, setName] = useState("Sydney Metro Express");
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  const runOptimize = async () => {
    const res = await fetchWithAuthRetry("/api/routes/optimize", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        stops: [
          { name: "Port Botany Hub", lat: -33.9722, lon: 151.2248 },
          { name: "Penrith Yard", lat: -33.7511, lon: 150.6942 },
          { name: "Mascot Freight", lat: -33.9269, lon: 151.1879 },
          { name: "Parramatta Depot", lat: -33.8151, lon: 151.0011 },
          { name: "Blacktown Hub", lat: -33.7668, lon: 150.9051 },
        ],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setResultMsg(`Optimized "${name}": ${data.originalDistanceKm} km → ${data.optimizedDistanceKm} km (saved ${data.fuelSavedPct}% distance/fuel).`);
      await mutate();
    }
  };

  const dispatch = async (id: string) => {
    await fetchWithAuthRetry(`/api/routes/${id}/dispatch`, DEFAULT_TENANT_ID, { method: "POST" });
    await mutate();
  };

  return (
    <AppShell title="Route Optimization" subtitle="Nearest-neighbor haversine stop sequencing (road-factor 1.28×) with before/after fuel savings comparison">
      <ResourceStatusBanner resources={[routesRes]} />
      {resultMsg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-900">{resultMsg}</div>}

      <section className="fp-card flex flex-wrap items-center gap-3 p-5 text-xs">
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Route name" className="flex-1 min-w-56 rounded-lg border border-slate-200 px-3 py-2" />
        <button type="button" onClick={() => void runOptimize()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 font-bold text-white cursor-pointer">
          <Sparkles className="h-4 w-4 text-sky-400" /> Optimize 5 Sydney Stops
        </button>
      </section>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold">
          <Route className="h-4 w-4 text-[#1D4ED8]" /> Planned &amp; Dispatched Routes ({routes.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Route Name</th>
                <th className="px-4 py-2.5">Corridor</th>
                <th className="px-4 py-2.5">Before (km)</th>
                <th className="px-4 py-2.5">After (km)</th>
                <th className="px-4 py-2.5">Saved %</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {routes.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 font-semibold">{r.name}</td>
                  <td className="px-4 py-2 text-slate-500">{r.corridor}</td>
                  <td className="px-4 py-2 tabular-nums">{r.originalDistanceKm.toFixed(1)}</td>
                  <td className="px-4 py-2 font-semibold text-[#15803d] tabular-nums">{r.optimizedDistanceKm.toFixed(1)}</td>
                  <td className="px-4 py-2 font-bold text-[#1D4ED8] tabular-nums">{r.fuelSavedPct.toFixed(1)}%</td>
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.status === "DISPATCHED" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{r.status}</span></td>
                  <td className="px-4 py-2 text-right">
                    {r.status !== "DISPATCHED" && (
                      <button type="button" onClick={() => void dispatch(r.id)} className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer">
                        <Send className="h-3 w-3" /> Send to Driver
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
