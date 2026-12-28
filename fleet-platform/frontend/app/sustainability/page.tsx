"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Leaf } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface EsgRes {
  totalCo2Tonnes: number;
  scope1Kg: number;
  scope2Kg: number;
  industryBenchmarkKgPerVehicleMonth: number;
  factorsNote: string;
  monthlyTrend: Array<{ month: string; co2Kg: number }>;
  reports: Array<{ id: string; periodStart: string; periodEnd: string; totalCo2Kg: number; co2PerKm: number; reductionTarget: number; actualReduction: number; status: string }>;
}

export default function SustainabilityPage() {
  const esgRes = useApiResource<EsgRes>("/api/esg/overview");
  const data = esgRes.data;

  const exportCsv = async () => {
    const res = await fetchWithAuthRetry("/api/esg/export", DEFAULT_TENANT_ID);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-esg-emissions.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="Carbon & ESG Sustainability" subtitle="Scope 1 & 2 CO₂ emissions using AU NGA factors, targets & quarterly reporting">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Sustainability" }]}
        title="Carbon & ESG Reporting"
        badge="Phase 7"
        description={data?.factorsNote ?? "Tracks diesel, petrol, and NSW electricity grid emissions across your fleet."}
        actions={<button type="button" onClick={() => void exportCsv()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"><Download className="h-3.5 w-3.5" /> Export CSV</button>}
      />
      <ResourceStatusBanner resources={[esgRes]} />

      <SummaryCardGrid columns={4} items={[
        { label: "Total CO₂ Emitted", value: `${data?.totalCo2Tonnes ?? 0} t`, accent: "#22c55e", icon: Leaf },
        { label: "Scope 1 (Fuel)", value: `${Math.round(data?.scope1Kg ?? 0).toLocaleString()} kg`, accent: "#0B1E3B" },
        { label: "Scope 2 (EV Grid)", value: `${Math.round(data?.scope2Kg ?? 0).toLocaleString()} kg`, accent: "#1D4ED8" },
        { label: "Industry Benchmark", value: `${data?.industryBenchmarkKgPerVehicleMonth ?? 620} kg/mo`, accent: "#64748b" },
      ]} />

      <section className="fp-card p-5">
        <h2 className="text-sm font-semibold">Monthly CO₂ Emissions Trend (kg)</h2>
        <div className="mt-3 h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data?.monthlyTrend ?? []}>
              <defs>
                <linearGradient id="esgGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22c55e" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
              <XAxis dataKey="month" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip unit=" kg" />} />
              <Area type="monotone" dataKey="co2Kg" name="CO₂" stroke="#22c55e" fill="url(#esgGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <DataTable title="Quarterly Sustainability Reports" loading={esgRes.isLoading} error={esgRes.errorMessage} onRetry={() => void esgRes.retry()} rows={data?.reports ?? []} columns={[
        { key: "p", header: "Period", render: (r) => `${r.periodStart.slice(0, 10)} → ${r.periodEnd.slice(0, 10)}` },
        { key: "c", header: "Total CO₂", align: "right", render: (r) => `${r.totalCo2Kg.toLocaleString()} kg` },
        { key: "k", header: "kg/km", align: "right", render: (r) => r.co2PerKm },
        { key: "t", header: "Target vs Actual", align: "right", render: (r) => `-${r.actualReduction}% / -${r.reductionTarget}%` },
        { key: "st", header: "Status", render: (r) => r.status },
      ]} />
    </AppShell>
  );
}
