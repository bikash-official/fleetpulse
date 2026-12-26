"use client";

import useSWR from "swr";
import { useState } from "react";
import { Cpu, Signal, Wifi, WifiOff, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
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
    firmware: string;
    signalStrength: string;
    batteryPct: number;
    isOnline: boolean;
    isFaulty: boolean;
    lastSeen: string | null;
    lastErrorCode: number | null;
    lastErrorDesc: string | null;
  }>;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.json();
};

export default function DeviceHealthPage() {
  const { data } = useSWR<DeviceHealthResponse>("/api/telemetry/device-health", fetcher, { refreshInterval: 15000 });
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
                <th className="px-4 py-2.5">Last Error</th>
                <th className="px-4 py-2.5">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {devices.slice(0, 120).map((d) => (
                <tr key={d.id}>
                  <td className="px-4 py-2 font-mono font-semibold">{d.imei}</td>
                  <td className="px-4 py-2 font-mono">{d.registrationNumber}</td>
                  <td className="px-4 py-2 text-slate-500">{d.model} ({d.protocol})</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{d.firmware}</td>
                  <td className="px-4 py-2 text-right tabular-nums"><span className="inline-flex items-center gap-1"><Signal className="h-3 w-3 text-[#1D4ED8]" />{d.signalStrength}</span></td>
                  <td className="px-4 py-2 text-right tabular-nums">{d.batteryPct}%</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      d.isFaulty ? "bg-red-100 text-[#b91c1c]" : d.isOnline ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                    }`}>{d.isFaulty ? "FAULTY" : d.isOnline ? "ONLINE" : "OFFLINE"}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-500">{d.lastErrorCode ? `Code ${d.lastErrorCode}: ${d.lastErrorDesc}` : "—"}</td>
                  <td className="px-4 py-2 font-mono text-slate-400">{d.lastSeen ? d.lastSeen.slice(0, 16).replace("T", " ") : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
