"use client";

import useSWR from "swr";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BatteryCharging,
  BookmarkPlus,
  Cpu,
  Thermometer,
  Trash2,
  Zap,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface BmsReading {
  id: string;
  voltage: number;
  currentA: number;
  socPct: number;
  sohPct: number;
  capacityAh: number;
  cellVoltDiffMv: number;
  maxTempC: number;
  minTempC: number;
  cellCount: number;
  tempSensorCount: number;
  cellTempsJson: number[] | null;
  chargerStatus: string;
  at: string;
}

interface EvVehicle {
  id: string;
  registrationNumber: string;
  name: string;
  companyName: string;
  branchName: string;
  vehicleGroup: string;
  make: string | null;
  model: string | null;
  status: string;
  latestBms: BmsReading | null;
}

const fetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function SemiGauge({ value, max, label, unit, color }: { value: number; max: number; label: string; unit: string; color: string }) {
  const pct = Math.min(1, Math.max(0, value / max));
  const r = 46;
  const halfCirc = Math.PI * r;
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 120 72" className="w-36">
        <path d="M 14 60 A 46 46 0 0 1 106 60" fill="none" stroke="#E2E8F0" strokeWidth="10" strokeLinecap="round" />
        <path
          d="M 14 60 A 46 46 0 0 1 106 60"
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={halfCirc}
          strokeDashoffset={halfCirc * (1 - pct)}
        />
      </svg>
      <div className="-mt-6 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
        {value}{unit}
      </div>
      <div className="mt-1 text-xs font-medium text-slate-500">{label}</div>
    </div>
  );
}

export default function BmsPage() {
  const { data: evRes } = useSWR<{ vehicles: EvVehicle[] }>("/api/bms/vehicles", fetcher, { refreshInterval: 15000 });
  const evVehicles = useMemo(() => evRes?.vehicles ?? [], [evRes]);

  const [companyFilter, setCompanyFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");

  const filteredEvs = useMemo(
    () =>
      evVehicles.filter(
        (v) =>
          (!companyFilter || v.companyName === companyFilter) &&
          (!branchFilter || v.branchName === branchFilter) &&
          (!groupFilter || v.vehicleGroup === groupFilter),
      ),
    [evVehicles, companyFilter, branchFilter, groupFilter],
  );

  const activeVehicle = filteredEvs.find((v) => v.id === selectedId) ?? filteredEvs[0] ?? null;
  const { data: history = [] } = useSWR<BmsReading[]>(
    activeVehicle ? `/api/bms/history/${activeVehicle.id}` : null,
    fetcher,
  );

  const latest = history.at(-1) ?? activeVehicle?.latestBms ?? null;
  const cellTempsData = (latest?.cellTempsJson ?? []).map((temp, idx) => ({
    sensor: `S${idx + 1}`,
    tempC: temp,
  }));
  const socTrendData = history.map((h) => ({
    time: h.at.slice(11, 16),
    socPct: h.socPct,
    voltage: h.voltage,
  }));

  const companies = Array.from(new Set(evVehicles.map((v) => v.companyName)));
  const branches = Array.from(new Set(evVehicles.map((v) => v.branchName)));
  const groups = Array.from(new Set(evVehicles.map((v) => v.vehicleGroup)));

  return (
    <AppShell
      title="EV Battery Management System (BMS)"
      subtitle="Cell-level voltage balance, thermal distribution, State of Charge & Health across electric fleet vehicles"
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Main Telemetry Panel */}
        <div className="space-y-5 lg:col-span-9">
          {!activeVehicle || !latest ? (
            <div className="fp-card p-12 text-center text-sm text-slate-500">
              No EV BMS telemetry matched the filter. Seed the fleet or clear filters.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-[#1D4ED8]">{activeVehicle.registrationNumber}</span>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    {activeVehicle.make} {activeVehicle.model} — {activeVehicle.name}
                  </h2>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                  latest.chargerStatus === "CHARGING"
                    ? "bg-emerald-50 text-[#22c55e] ring-1 ring-emerald-200"
                    : "bg-blue-50 text-[#1D4ED8] ring-1 ring-blue-200"
                }`}>
                  <Zap className="h-3.5 w-3.5" />
                  Charger: {latest.chargerStatus}
                </span>
              </div>

              {/* 5 Header KPI Cards */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                {[
                  { label: "Voltage", val: `${latest.voltage.toFixed(1)} V`, color: "#1D4ED8" },
                  { label: "Current", val: `${latest.currentA.toFixed(1)} A`, color: latest.currentA >= 0 ? "#22c55e" : "#f59e0b" },
                  { label: "SOC", val: `${latest.socPct.toFixed(1)}%`, color: "#22c55e" },
                  { label: "SOH", val: `${latest.sohPct.toFixed(1)}%`, color: "#0EA5E9" },
                  { label: "Remaining Cap.", val: `${latest.capacityAh.toFixed(1)} Ah`, color: "#0B1E3B" },
                ].map((kpi) => (
                  <div key={kpi.label} className="fp-card p-4" style={{ borderTopWidth: "3px", borderTopColor: kpi.color }}>
                    <div className="text-[11px] font-semibold text-slate-500">{kpi.label}</div>
                    <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">{kpi.val}</div>
                  </div>
                ))}
              </div>

              {/* Gauges & Cell Info */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="fp-card flex flex-col items-center justify-center p-5">
                  <SemiGauge value={latest.cellVoltDiffMv} max={100} label="Cell Voltage Diff" unit=" mV" color={latest.cellVoltDiffMv > 40 ? "#f59e0b" : "#22c55e"} />
                </div>
                <div className="fp-card flex flex-col items-center justify-center p-5">
                  <SemiGauge value={latest.maxTempC} max={60} label={`Pack Temp (Min ${latest.minTempC}°C)`} unit="°C" color={latest.maxTempC > 36 ? "#ef4444" : "#0EA5E9"} />
                </div>
                <div className="fp-card flex flex-col justify-between p-5 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium text-slate-500"><Cpu className="h-4 w-4 text-[#1D4ED8]" /> No. of Cells</span>
                    <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{latest.cellCount}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#1E3354]">
                    <span className="flex items-center gap-1.5 font-medium text-slate-500"><Thermometer className="h-4 w-4 text-[#f59e0b]" /> Temp Sensors</span>
                    <span className="text-xl font-bold tabular-nums text-slate-900 dark:text-white">{latest.tempSensorCount}</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#1E3354]">
                    <span className="flex items-center gap-1.5 font-medium text-slate-500"><BatteryCharging className="h-4 w-4 text-[#22c55e]" /> Charger Status</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-bold dark:bg-[#10213A]">{latest.chargerStatus}</span>
                  </div>
                </div>
              </div>

              {/* Cell Temperature Distribution (16 probes) */}
              <div className="fp-card p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Cell Temperature Distribution (°C)</h3>
                <p className="text-[11px] text-slate-500">16 thermal sensor probes across battery modules</p>
                <div className="mt-3 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={cellTempsData}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
                      <XAxis dataKey="sensor" tick={{ fontSize: 10 }} />
                      <YAxis domain={[15, 45]} tick={{ fontSize: 10 }} unit="°C" />
                      <Tooltip content={<GlassChartTooltip unit="°C" />} />
                      <Bar dataKey="tempC" name="Probe Temp" radius={[5, 5, 0, 0]}>
                        {cellTempsData.map((d) => (
                          <Cell key={d.sensor} fill={d.tempC > 34 ? "#ef4444" : d.tempC > 30 ? "#f59e0b" : "#0EA5E9"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* SOC & Voltage History */}
              <div className="fp-card p-5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">SOC % History (30 Samples)</h3>
                <div className="mt-3 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={socTrendData}>
                      <defs>
                        <linearGradient id="fpSocGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
                      <XAxis dataKey="time" tick={{ fontSize: 10 }} />
                      <YAxis domain={[50, 100]} unit="%" tick={{ fontSize: 10 }} />
                      <Tooltip content={<GlassChartTooltip unit="%" />} />
                      <Area type="monotone" dataKey="socPct" name="SOC" stroke="#22c55e" strokeWidth={2.3} fill="url(#fpSocGrad)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Right Object Selection Tree & Filters */}
        <aside className="fp-card h-fit space-y-4 p-5 lg:col-span-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Object Selection</h3>

          <div className="space-y-2.5 text-xs">
            <select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All Companies</option>
              {companies.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All Branches</option>
              {branches.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">All Vehicle Groups</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setSavedLabel(`Saved: ${groupFilter || "Electric Fleet"}`)}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 font-medium cursor-pointer"
              >
                <BookmarkPlus className="h-3.5 w-3.5" /> Save Filter
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompanyFilter("");
                  setBranchFilter("");
                  setGroupFilter("");
                  setSavedLabel(null);
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-rose-600 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            {savedLabel && <div className="text-[11px] font-medium text-emerald-700">{savedLabel}</div>}
          </div>

          <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-[#1E3354]">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              EV Fleet Radio List ({filteredEvs.length})
            </div>
            {filteredEvs.map((v) => {
              const checked = activeVehicle?.id === v.id;
              return (
                <label
                  key={v.id}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                    checked
                      ? "border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/40"
                      : "border-slate-200 hover:bg-slate-50 dark:border-[#1E3354]"
                  }`}
                >
                  <input
                    type="radio"
                    name="ev-vehicle"
                    checked={checked}
                    onChange={() => setSelectedId(v.id)}
                    className="mt-0.5 accent-[#1D4ED8]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {v.make} {v.model}
                    </div>
                    <div className="font-mono text-[10.5px] text-slate-500">{v.registrationNumber} · {v.branchName}</div>
                    {v.latestBms && (
                      <div className="mt-1 text-[11px] font-bold text-[#22c55e] tabular-nums">
                        SOC {v.latestBms.socPct}% · {v.latestBms.voltage}V
                      </div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
