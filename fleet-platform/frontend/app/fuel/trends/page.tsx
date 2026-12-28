"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { downloadFuelExport, type FuelOptionsRes } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

export default function FuelTrendsPage() {
  const [granularity, setGranularity] = useState("daily");
  const [vehicleId, setVehicleId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const optionsRes = useApiResource<FuelOptionsRes>("/api/fuel/options");
  const options = optionsRes.data;
  const qs = new URLSearchParams({ granularity });
  if (vehicleId) qs.set("vehicleId", vehicleId);
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);

  const trendsRes = useApiResource<{ series: Array<{ period: string; liters: number; costAud: number; refills: number }> }>(`/api/fuel/trends?${qs.toString()}`);
  const data = trendsRes.data;

  return (
    <AppShell title="Fuel Trend" subtitle="Daily, weekly & monthly expenditure and consumption trends">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Trend" },
        ]}
        title="Fuel Trend"
        description="Analyze spend and fuel volume movements over daily, weekly, or monthly intervals with vehicle-level filtering."
        actions={
          <button type="button" onClick={() => downloadFuelExport("cost", "csv", { from, to, vehicleId })} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        }
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />
      <ResourceStatusBanner resources={[optionsRes, trendsRes]} />

      <FilterToolbar
        fromDate={from}
        toDate={to}
        onFromDateChange={setFrom}
        onToDateChange={setTo}
        selects={[
          {
            id: "granularity",
            label: "Granularity",
            value: granularity,
            onChange: setGranularity,
            options: [
              { value: "daily", label: "Daily" },
              { value: "weekly", label: "Weekly" },
              { value: "monthly", label: "Monthly" },
            ],
          },
          {
            id: "vehicle",
            label: "Vehicle",
            value: vehicleId,
            onChange: setVehicleId,
            options: [{ value: "", label: "All vehicles" }, ...(options?.nonEvVehicles.slice(0, 60).map((v) => ({ value: v.id, label: v.registrationNumber })) ?? [])],
          },
        ]}
        onReset={() => { setGranularity("daily"); setVehicleId(""); setFrom(""); setTo(""); }}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Cost Trend (AUD)</h2>
          <div className="mt-3 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.series ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Area type="monotone" dataKey="costAud" name="Spend" stroke="#1D4ED8" fill="#1D4ED8" fillOpacity={0.18} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Volume Trend (Litres)</h2>
          <div className="mt-3 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.series ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" L" />} />
                <Bar dataKey="liters" name="Litres" fill="#10B981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
