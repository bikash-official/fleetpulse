"use client";

import useSWR from "swr";
import { useState } from "react";
import { AlertCircle, Cpu, Signal, Wifi, WifiOff, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";

interface DeviceStatusSummary {
  total: number;
  ONLINE: number;
  STALE: number;
  OFFLINE: number;
  NEVER_CONNECTED: number;
}

interface CanonicalDeviceRow {
  deviceId: string;
  imeiMasked: string;
  model: string;
  protocol: string;
  registrationNumber: string;
  branchName: string;
  status: string;
  connectionState: string;
  tcpConnected: boolean;
  dimensions: { communication: string; gps: string; power: string; cellular: string };
  expectedIntervalSec: number;
  reportingIntervalSec: number;
  missedHeartbeats: number;
  lastHeartbeatAt: string | null;
  lastGpsFixAt: string | null;
  gsmSignal: number | null;
  batteryPct: number | null;
  lastError: string | null;
  isFaulty: boolean;
  dataSource: string;
  sim: { iccid: string | null; carrier: string; status: string } | null;
}

interface CanonicalDevicesResponse {
  total: number;
  items: CanonicalDeviceRow[];
}

const fetchJson = async <T,>(path: string): Promise<T> => {
  const res = await fetchWithAuthRetry(path, DEFAULT_TENANT_ID, { cache: "no-store" });
  if (!res.ok) throw new Error(`Unable to reach device status API (HTTP ${res.status})`);
  return (await res.json()) as T;
};

const STATE_BADGE: Record<string, string> = {
  ONLINE: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  GPS_FIX_RECEIVED: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  AUTHENTICATED: "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  REGISTERED: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  CONNECTED: "bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200",
  STALE: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  OFFLINE: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  AWAITING_CONNECTION: "bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200",
  NOT_CONFIGURED: "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300",
  AUTH_FAILED: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
  PROTOCOL_ERROR: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
};

export default function DeviceHealthPage() {
  const { data: summary } = useSWR<DeviceStatusSummary>(
    "/api/device-status/summary",
    fetchJson,
    { refreshInterval: 15_000 },
  );
  const { data, error, isLoading, mutate } = useSWR<CanonicalDevicesResponse>(
    "/api/device-status/devices?pageSize=200",
    fetchJson,
    { refreshInterval: 15_000 },
  );
  const [filter, setFilter] = useState<"ALL" | "ONLINE" | "STALE" | "OFFLINE" | "FAULTY">("ALL");

  const devices = (data?.items ?? []).filter((d) => {
    if (filter === "FAULTY") return d.isFaulty || d.connectionState === "PROTOCOL_ERROR" || d.connectionState === "AUTH_FAILED";
    if (filter === "ONLINE") return d.status === "ONLINE";
    if (filter === "STALE") return d.status === "STALE";
    if (filter === "OFFLINE") return d.status === "OFFLINE" || d.status === "NEVER_CONNECTED";
    return true;
  });

  const faultyCount = (data?.items ?? []).filter((d) => d.isFaulty).length;

  return (
    <AppShell
      title="Tracker Status"
      subtitle="See which trackers are online, offline, or need attention"
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Total Hardware</span><Cpu className="h-4 w-4 text-[#1D4ED8]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{summary?.total ?? data?.total ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#22c55e" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Online</span><Wifi className="h-4 w-4 text-[#22c55e]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{summary?.ONLINE ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#64748b" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Offline / Never</span><WifiOff className="h-4 w-4 text-[#64748b]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{(summary?.OFFLINE ?? 0) + (summary?.NEVER_CONNECTED ?? 0)}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#b91c1c" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Faulty</span><Wrench className="h-4 w-4 text-[#b91c1c]" /></div>
          <div className="mt-2 text-4xl font-bold text-[#b91c1c] tabular-nums">{faultyCount}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {(["ALL", "ONLINE", "STALE", "OFFLINE", "FAULTY"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${filter === f ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
          >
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
            <p className="text-xs font-semibold text-slate-900 dark:text-white">Couldn&apos;t load tracker status</p>
            <p className="max-w-md text-xs text-slate-600 dark:text-slate-300">
              {error instanceof Error ? error.message : "We haven't reached the tracker service yet. Check your connection and try again."}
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
              title="No trackers found"
              description={filter === "ALL" ? "We haven't received any data from a tracker yet. Check the wiring." : `No trackers match the ${filter} filter right now.`}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                <tr>
                  <th className="px-4 py-2.5">IMEI (Masked)</th>
                  <th className="px-4 py-2.5">Vehicle</th>
                  <th className="px-4 py-2.5">Model / Protocol</th>
                  <th className="px-4 py-2.5">Lifecycle State</th>
                  <th className="px-4 py-2.5 text-right">GSM Signal</th>
                  <th className="px-4 py-2.5 text-right">Battery</th>
                  <th className="px-4 py-2.5">SIM</th>
                  <th className="px-4 py-2.5">Heartbeat / Threshold</th>
                  <th className="px-4 py-2.5">Last Error</th>
                  <th className="px-4 py-2.5">Last GPS Fix</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                {devices.slice(0, 120).map((d) => (
                  <tr key={d.deviceId}>
                    <td className="px-4 py-2 font-mono font-semibold whitespace-nowrap">{d.imeiMasked}</td>
                    <td className="px-4 py-2 font-mono whitespace-nowrap">{d.registrationNumber}</td>
                    <td className="px-4 py-2 text-slate-500">{d.model} ({d.protocol})</td>
                    <td className="px-4 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATE_BADGE[d.connectionState] ?? "bg-slate-200 text-slate-700"}`}>
                        {d.connectionState}
                      </span>
                      {d.tcpConnected && <span className="ml-1 rounded bg-emerald-50 px-1 py-0.5 text-[9px] font-semibold text-emerald-700">TCP</span>}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Signal className="h-3 w-3 text-[#1D4ED8]" />
                        {d.gsmSignal !== null ? d.gsmSignal : "—"}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{d.batteryPct !== null ? `${d.batteryPct}%` : "—"}</td>
                    <td className="px-4 py-2 text-[11px]">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${d.sim?.status === "ACTIVE" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
                        {d.sim?.status ?? "UNASSIGNED"}
                      </span>
                      {d.sim?.carrier && <div className="mt-0.5 text-[10px] text-slate-500">{d.sim.carrier}</div>}
                    </td>
                    <td className="px-4 py-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <div>Every {d.expectedIntervalSec}s</div>
                      <div className="text-[10px] text-slate-500">
                        {d.missedHeartbeats ? `Missed: ${d.missedHeartbeats}` : "On schedule"}
                      </div>
                    </td>
                    <td className="px-4 py-2 text-red-700 dark:text-red-300">{d.lastError ?? "—"}</td>
                    <td className="px-4 py-2 font-mono text-slate-500">
                      {d.lastGpsFixAt ? d.lastGpsFixAt.slice(0, 16).replace("T", " ") : "Never"}
                    </td>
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
