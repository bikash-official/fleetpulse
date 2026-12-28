"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, DollarSign, Radar, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface FleetHealthRes {
  overall: number;
  industryBenchmark: number;
  breakdown: {
    vehicleHealth: { score: number; weight: number };
    driverBehavior: { score: number; weight: number };
    maintenance: { score: number; weight: number };
    compliance: { score: number; weight: number };
  };
  weeklyTrend: Array<{ week: string; score: number; benchmark: number }>;
}

interface TheftRow {
  id: string;
  detectedAt: string;
  dropPercent: number;
  litersDropped: number;
  status: string;
  vehicle: { registrationNumber: string; branchName: string };
}

interface CostPerKmRes {
  totalCostAud: number;
  totalKm: number;
  costPerKmAud: number;
  industryBenchmarkAud: number;
  components: Array<{ label: string; amountAud: number; color: string }>;
  byBranch: Array<{ branch: string; vehicles: number; estKm: number; estCostAud: number }>;
}

export default function AnalyticsPlusPage() {
  const fhRes = useApiResource<FleetHealthRes>("/api/analytics/fleet-health");
  const theftRes = useApiResource<TheftRow[]>("/api/analytics/fuel-theft");
  const cpkRes = useApiResource<CostPerKmRes>("/api/analytics/cost-per-km");
  const fh = fhRes.data;
  const theft = theftRes.data ?? [];
  const cpk = cpkRes.data;
  const mutateTheft = theftRes.mutate;
  const [scanMsg, setScanMsg] = useState<string | null>(null);

  const scan = async () => {
    const res = await fuelFetchJson<{ scannedSensors: number; newEventsFlagged: number }>("/api/analytics/fuel-theft/scan", { method: "POST" });
    setScanMsg(`Scanned ${res.scannedSensors} capacitive/ultrasonic fuel sensors — ${res.newEventsFlagged} new >15% drop events flagged.`);
    await mutateTheft();
  };

  return (
    <AppShell title="Executive Analytics & AI Insights" subtitle="40/30/20/10 Fleet Health Score, Fuel Theft Detection & Cost-per-Km benchmarking">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Analytics Plus" }]}
        title="Fleet Intelligence & Cost-per-Km"
        badge="Phase 8"
        description="Weighted fleet health score vs industry benchmarks, sudden fuel-drop anomaly scans, and total operating cost per kilometre."
        actions={
          <button type="button" onClick={() => void scan()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
            <Radar className="h-3.5 w-3.5" /> Scan Fuel Drops
          </button>
        }
      />

      <ResourceStatusBanner resources={[fhRes, theftRes, cpkRes]} />
      {scanMsg && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-900">{scanMsg}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Fleet Health Score", value: fh ? `${fh.overall}/100` : "…", subtext: `Industry avg ${fh?.industryBenchmark ?? 78}/100`, accent: "#22c55e", icon: ShieldCheck },
          { label: "Cost Per Km", value: cpk ? `A$${cpk.costPerKmAud.toFixed(2)}` : "…", subtext: `Benchmark A$${cpk?.industryBenchmarkAud ?? 1.42}/km`, accent: "#1D4ED8", icon: DollarSign },
          { label: "Total Operating Cost", value: cpk ? `A$${Math.round(cpk.totalCostAud).toLocaleString()}` : "…", subtext: `${cpk?.totalKm.toLocaleString() ?? 0} km tracked`, accent: "#0B1E3B" },
          { label: "Fuel Theft Events", value: theft.filter((t) => t.status === "OPEN").length, subtext: "Unverified >15% drops", accent: "#ef4444", icon: AlertTriangle },
        ]}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Health Score Trend vs Benchmark</h2>
          <p className="text-[11px] text-slate-500">Vehicle 40% · Driver 30% · Maintenance 20% · Compliance 10%</p>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={fh?.weeklyTrend ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="week" tick={{ fontSize: 10 }} />
                <YAxis domain={[40, 100]} tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip />} />
                <Line type="monotone" dataKey="score" name="FleetPulse Score" stroke="#22c55e" strokeWidth={2.5} />
                <Line type="monotone" dataKey="benchmark" name="Industry Avg" stroke="#64748b" strokeDasharray="4 4" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Cost Components (AUD)</h2>
          <p className="text-[11px] text-slate-500">Fuel + Maintenance + Insurance/Tolls + Depreciation proxy</p>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cpk?.components ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Bar dataKey="amountAud" name="AUD" radius={[6, 6, 0, 0]}>
                  {(cpk?.components ?? []).map((c) => <Cell key={c.label} fill={c.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <DataTable
        title="Potential Fuel Theft Events (>15% sudden drop)"
        loading={theftRes.isLoading}
        error={theftRes.errorMessage}
        onRetry={() => void theftRes.retry()}
        rows={theft}
        columns={[
          { key: "at", header: "Detected", render: (r) => <span className="font-mono text-[11px]">{r.detectedAt.slice(0, 16).replace("T", " ")}</span> },
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-mono font-semibold">{r.vehicle.registrationNumber}</span> },
          { key: "drop", header: "Drop %", align: "right", render: (r) => <span className="font-bold text-red-600 tabular-nums">-{r.dropPercent}%</span> },
          { key: "l", header: "Litres", align: "right", render: (r) => `${r.litersDropped} L` },
          { key: "st", header: "Status", render: (r) => r.status },
          {
            key: "act",
            header: "Review",
            align: "right",
            render: (r) => r.status === "OPEN" ? (
              <button type="button" onClick={() => void fuelFetchJson(`/api/analytics/fuel-theft/${r.id}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "REVIEWED" }) }).then(() => mutateTheft())} className="rounded bg-[#0B1E3B] px-2 py-1 text-[10px] font-bold text-white cursor-pointer">Mark Reviewed</button>
            ) : "—",
          },
        ]}
      />
    </AppShell>
  );
}
