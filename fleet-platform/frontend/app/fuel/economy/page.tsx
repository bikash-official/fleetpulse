"use client";

import { useState } from "react";
import useSWR from "swr";
import { Download, Info } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { downloadFuelExport, fuelFetchJson } from "@/lib/fuel-api";

interface EconomyRes {
  summary: {
    vehiclesEvaluated: number;
    vehiclesWithDistance: number;
    missingDistanceCount: number;
    avgKmPerLiter: number | null;
    avgLitersPer100Km: number | null;
    avgCostPerKm: number | null;
  };
  vehicles: Array<{
    vehicleId: string;
    registrationNumber: string;
    branchName: string;
    totalLiters: number;
    totalCostAud: number;
    distanceKm: number;
    distanceSource: string;
    kmPerLiter: number | null;
    litersPer100Km: number | null;
    costPerKm: number | null;
  }>;
  drivers: Array<{
    driverId: string;
    driverName: string;
    totalLiters: number;
    totalCostAud: number;
    distanceKm: number;
    kmPerLiter: number | null;
    litersPer100Km: number | null;
    costPerKm: number | null;
  }>;
  formulas: Record<string, string>;
}

export default function FuelEconomyPage() {
  const [tab, setTab] = useState<"vehicles" | "drivers">("vehicles");
  const { data, isLoading, error, mutate } = useSWR("/api/fuel/economy", (p: string) =>
    fuelFetchJson<EconomyRes>(p),
  );

  return (
    <AppShell title="Fuel Economy" subtitle="km/L, L/100km & A$/km efficiency rankings with missing-odometer transparency">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Economy" },
        ]}
        title="Fuel Economy"
        description="Efficiency metrics derived strictly from odometer deltas or trip telemetry. Vehicles missing distance show N/A rather than fabricated numbers."
        actions={
          <button type="button" onClick={() => downloadFuelExport("economy", "csv")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        }
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Avg km / Litre", value: data?.summary.avgKmPerLiter != null ? `${data.summary.avgKmPerLiter} km/L` : "N/A", accent: "#10B981" },
          { label: "Avg L / 100 km", value: data?.summary.avgLitersPer100Km != null ? `${data.summary.avgLitersPer100Km} L/100km` : "N/A", accent: "#1D4ED8" },
          { label: "Avg Cost / km", value: data?.summary.avgCostPerKm != null ? `A$${data.summary.avgCostPerKm.toFixed(3)}` : "N/A", accent: "#0B1E3B" },
          { label: "Missing Distance", value: data?.summary.missingDistanceCount ?? 0, subtext: `Of ${data?.summary.vehiclesEvaluated ?? 0} evaluated`, accent: "#f59e0b" },
        ]}
      />

      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-[11px] text-slate-700 dark:border-sky-900/40 dark:bg-sky-950/20 dark:text-slate-300">
        <div className="flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-300">
          <Info className="h-3.5 w-3.5" /> Documented Formulas
        </div>
        <ul className="mt-1 list-disc space-y-0.5 ps-5">
          <li><strong>km/L:</strong> {data?.formulas.kmPerLiter ?? "deltaDistanceKm / totalLiters"}</li>
          <li><strong>L/100km:</strong> {data?.formulas.litersPer100Km ?? "(totalLiters / distanceKm) × 100"}</li>
          <li><strong>Cost/km:</strong> {data?.formulas.costPerKm ?? "totalCostAud / distanceKm"}</li>
        </ul>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={() => setTab("vehicles")} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "vehicles" ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>Vehicle Ranking</button>
        <button type="button" onClick={() => setTab("drivers")} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "drivers" ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>Driver Ranking</button>
      </div>

      {tab === "vehicles" ? (
        <DataTable
          title="Vehicle Efficiency Ranking"
          loading={isLoading}
          error={error?.message ?? null}
          onRetry={() => mutate()}
          rows={(data?.vehicles ?? []).map((v) => ({ ...v, id: v.vehicleId }))}
          columns={[
            { key: "reg", header: "Vehicle", render: (v) => <span className="font-semibold">{v.registrationNumber}</span> },
            { key: "branch", header: "Branch", render: (v) => v.branchName },
            { key: "lit", header: "Litres", align: "right", render: (v) => v.totalLiters },
            { key: "dist", header: "Distance (km)", align: "right", render: (v) => v.distanceKm },
            { key: "src", header: "Dist Source", render: (v) => v.distanceSource },
            { key: "kpl", header: "km/L", align: "right", render: (v) => (v.kmPerLiter != null ? v.kmPerLiter : "N/A") },
            { key: "l100", header: "L/100km", align: "right", render: (v) => (v.litersPer100Km != null ? v.litersPer100Km : "N/A") },
            { key: "cpk", header: "A$/km", align: "right", render: (v) => (v.costPerKm != null ? `A$${v.costPerKm.toFixed(3)}` : "N/A") },
          ]}
        />
      ) : (
        <DataTable
          title="Driver Efficiency Ranking"
          loading={isLoading}
          rows={(data?.drivers ?? []).map((d) => ({ ...d, id: d.driverId }))}
          columns={[
            { key: "name", header: "Driver", render: (d) => <span className="font-semibold">{d.driverName}</span> },
            { key: "lit", header: "Litres", align: "right", render: (d) => d.totalLiters },
            { key: "dist", header: "Trip Dist (km)", align: "right", render: (d) => d.distanceKm },
            { key: "kpl", header: "km/L", align: "right", render: (d) => (d.kmPerLiter != null ? d.kmPerLiter : "N/A") },
            { key: "l100", header: "L/100km", align: "right", render: (d) => (d.litersPer100Km != null ? d.litersPer100Km : "N/A") },
            { key: "cpk", header: "A$/km", align: "right", render: (d) => (d.costPerKm != null ? `A$${d.costPerKm.toFixed(3)}` : "N/A") },
          ]}
        />
      )}
    </AppShell>
  );
}
