"use client";

import Link from "next/link";
import useSWR from "swr";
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
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  DollarSign,
  Droplets,
  Gauge,
  Receipt,
  SlidersHorizontal,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { fuelFetchJson, type FuelRecordItem } from "@/lib/fuel-api";

interface FuelDashboardRes {
  kpis: {
    totalSpendAud: number;
    totalPurchasedL: number;
    estimatedConsumptionL: number;
    measuredSensorConsumptionL: number;
    avgUnitPrice: number | null;
    avgEconomyKmPerL: number | null;
    avgLitersPer100Km: number | null;
    anomalyCount: number;
    pendingAdjustments: number;
    recordCount: number;
  };
  recentRefills: FuelRecordItem[];
  trendSeries: Array<{ period: string; liters: number; costAud: number; refills: number }>;
  vehicleCostCompare: Array<{ vehicle: string; costAud: number; liters: number }>;
}

export default function FuelDashboardPage() {
  const { data, isLoading, error, mutate } = useSWR<FuelDashboardRes>(
    "/api/fuel/dashboard",
    (p: string) => fuelFetchJson<FuelDashboardRes>(p),
  );
  const kpis = data?.kpis;

  return (
    <AppShell
      title="Fuel Management"
      subtitle="Reference module — executive fuel KPIs, telemetry vs estimated consumption & submodule hub"
    >
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Fuel Management" }]}
        title="Fuel Dashboard"
        badge="Reference Module"
        description="Unified fuel spend, purchased volume, sensor-measured vs estimated consumption, economy benchmarks, and potential anomaly monitoring."
        actions={
          <Link
            href="/fuel/refuelling"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F]"
          >
            <Droplets className="h-3.5 w-3.5" aria-hidden="true" />
            Record Refuelling
          </Link>
        }
      />

      <SubmoduleTabs items={FUEL_SUBMODULES} label="Fuel Management submodules" />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          Failed to load Fuel Dashboard: {error.message}{" "}
          <button type="button" onClick={() => mutate()} className="ml-2 underline cursor-pointer">
            Retry
          </button>
        </div>
      )}

      <SummaryCardGrid
        columns={4}
        items={[
          {
            label: "Total Fuel Spend",
            value: isLoading ? "…" : `A$${(kpis?.totalSpendAud ?? 0).toLocaleString()}`,
            subtext: `${kpis?.recordCount ?? 0} active non-voided records`,
            accent: "#0B1E3B",
            icon: DollarSign,
          },
          {
            label: "Total Fuel Purchased",
            value: isLoading ? "…" : `${(kpis?.totalPurchasedL ?? 0).toLocaleString()} L`,
            subtext: kpis?.avgUnitPrice ? `Avg A$${kpis.avgUnitPrice.toFixed(3)}/L` : "Unit price pending",
            accent: "#1D4ED8",
            icon: Droplets,
          },
          {
            label: "Sensor Measured vs Est.",
            value: isLoading ? "…" : `${(kpis?.measuredSensorConsumptionL ?? 0).toLocaleString()} L`,
            subtext: `Est. from refills: ${(kpis?.estimatedConsumptionL ?? 0).toLocaleString()} L`,
            accent: "#10B981",
            icon: Gauge,
          },
          {
            label: "Avg Fuel Economy",
            value: isLoading
              ? "…"
              : kpis?.avgEconomyKmPerL != null
                ? `${kpis.avgEconomyKmPerL} km/L`
                : "N/A",
            subtext:
              kpis?.avgLitersPer100Km != null
                ? `${kpis.avgLitersPer100Km} L/100km`
                : "Requires odometer or trip distance",
            accent: "#2563EB",
            icon: Activity,
          },
        ]}
      />

      <SummaryCardGrid
        columns={3}
        items={[
          {
            label: "Potential Fuel Anomalies",
            value: isLoading ? "…" : (kpis?.anomalyCount ?? 0),
            subtext: "Unverified alerts — never labeled proven theft",
            accent: "#f59e0b",
            icon: AlertTriangle,
          },
          {
            label: "Pending Adjustments",
            value: isLoading ? "…" : (kpis?.pendingAdjustments ?? 0),
            subtext: "Awaiting supervisor review (raw data preserved)",
            accent: "#6366f1",
            icon: SlidersHorizontal,
          },
          {
            label: "Recent Refill Logs",
            value: isLoading ? "…" : (data?.recentRefills.length ?? 0),
            subtext: "Latest tank fill entries across non-EV fleet",
            accent: "#0ea5e9",
            icon: Receipt,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="fp-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Fuel Cost Trend (14 Periods)
            </h2>
            <Link href="/fuel/trends" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline">
              Open Trends <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.trendSeries ?? []}>
                <defs>
                  <linearGradient id="fuelCostGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Area type="monotone" dataKey="costAud" name="Spend" stroke="#1D4ED8" fill="url(#fuelCostGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="fp-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top Vehicles by Fuel Spend (AUD)
            </h2>
            <Link href="/fuel/economy" className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline">
              Compare Economy <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.vehicleCostCompare ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="vehicle" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Bar dataKey="costAud" name="Spend" fill="#0B1E3B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-[#1E3354]">
          <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
            Recent Refuelling Entries
          </h2>
          <Link href="/fuel/records" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">
            View Full Ledger
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-600 dark:bg-[#10213A] dark:text-slate-300">
              <tr>
                <th className="px-4 py-2.5">Code</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Fuel Type</th>
                <th className="px-4 py-2.5 text-right">Litres</th>
                <th className="px-4 py-2.5 text-right">Total (A$)</th>
                <th className="px-4 py-2.5">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {(data?.recentRefills ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2 font-mono text-[11px]">{r.code}</td>
                  <td className="px-4 py-2 font-mono text-slate-500">{r.at.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-4 py-2 font-semibold">{r.vehicle.registrationNumber}</td>
                  <td className="px-4 py-2">{r.driver?.name ?? "—"}</td>
                  <td className="px-4 py-2">{r.fuelType}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{r.liters}</td>
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">A${r.costAud.toFixed(2)}</td>
                  <td className="px-4 py-2">{r.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
