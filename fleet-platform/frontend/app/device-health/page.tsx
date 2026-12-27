"use client";

import useSWR from "swr";
import { useState } from "react";
import { AlertCircle, Cpu, Signal, Wifi, WifiOff, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface DeviceHealthResponse {
  summary: { total: number; online: number; offline: number; faulty: number };
  devices: Array<{
    id: string;
    imei: string;
    registrationNumber: string;
    vehicleName: string;
    branchName: string;
    model: string;
    protocol: string;
    firmware: string | null;
    signalStrength: string | null;
    batteryPct: number | null;
    isOnline: boolean;
    isFaulty: boolean;
    heartbeatStatus?: string;
    expectedIntervalSec?: number;
    missedHeartbeats?: number;
    simStatus?: string;
    simCarrier?: string | null;
    simIccid?: string | null;
    lastSeen: string | null;
    lastErrorCode: number | null;
    lastErrorDesc: string | null;
  }>;
}

const fetcher = async (p: string): Promise<DeviceHealthResponse> => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Unable to reach device health API (HTTP ${res.status})`);
  }
  const body = (await res.json()) as DeviceHealthResponse;
  if (!body || !Array.isArray(body.devices)) {
    throw new Error("Unexpected response format from device health API.");
  }
  return body;
};

export default function DeviceHealthPage() {
  const { data, error, isLoading, mutate } = useSWR<DeviceHealthResponse>(
    "/api/telemetry/device-health",
    fetcher,
    { refreshInterval: 15000 },
  );
  const [filter, setFilter] = useState<"ALL" | "ONLINE" | "OFFLINE" | "FAULTY">("ALL");

  const devices = (data?.devices ?? []).filter((d) => {
    if (filter === "FAULTY") return d.isFaulty;
    if (filter === "ONLINE") return d.isOnline && !d.isFaulty;
    if (filter === "OFFLINE") return !d.isOnline && !d.isFaulty;
    return true;
  });

  return (
    <AppShell title="Hardware Device Health" subtitle="Firmware, LTE signal strength, backup battery, and diagnostic error codes across GPS trackers">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Total Hardware</span><Cpu className="h-4 w-4 text-[#1D4ED8]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.summary.total ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#22c55e" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Online</span><Wifi className="h-4 w-4 text-[#22c55e]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.summary.online ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#64748b" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Offline</span><WifiOff className="h-4 w-4 text-[#64748b]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.summary.offline ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#b91c1c" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Faulty</span><Wrench className="h-4 w-4 text-[#b91c1c]" /></div>
          <div className="mt-2 text-4xl font-bold text-[#b91c1c] tabular-nums">{data?.summary.faulty ?? 0}</div>
        </div>
      </div>

      <div className="flex gap-2 text-xs">
        {(["ALL", "ONLINE", "OFFLINE", "FAULTY"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${filter === f ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            {f}
          </button>
        ))}
      </div>

      <section className="fp-card overflow-hidden">
        {isLoading ? (
          <SkeletonTableRows rows={6} />
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
            <AlertCircle className="h-7 w-7 text-red-600" aria-hidden="true" />
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Unable to load device health
            </p>
            <p className="max-w-md text-xs text-slate-600 dark:text-slate-300">
              {error instanceof Error ? error.message : "Backend telemetry service is unreachable."}
            </p>
            <button
              type="button"
              onClick={() => void mutate()}
              className="mt-2 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : devices.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No matching hardware devices"
              description={filter === "ALL" ? "No GPS trackers have been registered for this tenant yet." : `No trackers match the ${filter} filter right now.`}
            />
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]">
              <tr>
                <th className="px-4 py-2.5">IMEI</th>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Model / Protocol</th>
                <th className="px-4 py-2.5">Firmware</th>
                <th className="px-4 py-2.5 text-right">Signal</th>
                <th className="px-4 py-2.5 text-right">Battery</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">SIM Status</th>
                <th className="px-4 py-2.5">Heartbeat</th>
                <th className="px-4 py-2.5">Last Error</th>
                <th className="px-4 py-2.5">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {devices.slice(0, 120).map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2 font-mono font-semibold whitespace-nowrap">{d.imei}</td>
                  <td className="px-4 py-2 font-mono whitespace-nowrap">{d.registrationNumber}</td>
                  <td className="px-4 py-2 text-slate-500">{d.model} ({d.protocol})</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{d.firmware ?? "N/A"}</td>
                  <td className="px-4 py-2 text-right tabular-nums"><span className="inline-flex items-center gap-1"><Signal className="h-3 w-3 text-[#1D4ED8]" />{d.signalStrength ?? "N/A"}</span></td>
                  <td className="px-4 py-2 text-right tabular-nums">{d.batteryPct !== null ? `${d.batteryPct}%` : "N/A"}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      d.isFaulty ? "bg-red-100 text-[#b91c1c]" : d.heartbeatStatus === "ONLINE" ? "bg-emerald-100 text-emerald-800" : d.heartbeatStatus === "STALE" ? "bg-amber-100 text-amber-800" : "bg-slate-200 text-slate-700"
                    }`}>{d.isFaulty ? "FAULTY" : d.heartbeatStatus ?? (d.isOnline ? "ONLINE" : "OFFLINE")}</span>
                  </td>
                  <td className="px-4 py-2 text-[11px]">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${d.simStatus === "ACTIVE" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                      {d.simStatus ?? "UNASSIGNED"}
                    </span>
                    {d.simCarrier && <div className="mt-0.5 text-[10px] text-slate-500">{d.simCarrier}</div>}
                  </td>
                  <td className="px-4 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <div>Expected: every {d.expectedIntervalSec ?? 180}s</div>
                    <div className="text-[10px] text-slate-500">
                      {d.missedHeartbeats ? `Missed: ${d.missedHeartbeats}` : "On schedule"}
                    </div>
                  </td>
                  <td className="px-4 py-2 text-slate-500">{d.lastErrorCode ? `Code ${d.lastErrorCode}: ${d.lastErrorDesc}` : "—"}</td>
                  <td className="px-4 py-2 font-mono text-slate-500">{d.lastSeen ? d.lastSeen.slice(0, 16).replace("T", " ") : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </section>
    </AppShell>
  );
}
