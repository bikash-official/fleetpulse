"use client";

import { useState } from "react";
import useSWR from "swr";
import { Download } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { downloadFuelExport, fuelFetchJson } from "@/lib/fuel-api";

interface ConsumptionRes {
  summary: { estimatedLiters: number; measuredSensorLiters: number; totalCostAud: number; vehiclesWithSensors: number };
  byVehicle: Array<{
    vehicleId: string;
    registrationNumber: string;
    branchName: string;
    estimatedLiters: number;
    measuredSensorLiters: number;
    costAud: number;
    distanceKm: number;
    costPerKm: number | null;
    dataSource: "MEASURED_SENSOR" | "ESTIMATED_REFILL";
    anomalyFlag: boolean;
  }>;
  byDriver: Array<{ driverId: string; driverName: string; liters: number; costAud: number; records: number }>;
  note: string;
}

export default function FuelConsumptionPage() {
  const [tab, setTab] = useState<"vehicle" | "driver">("vehicle");
  const { data, isLoading, error, mutate } = useSWR<ConsumptionRes>(
    "/api/fuel/consumption",
    (p: string) => fuelFetchJson<ConsumptionRes>(p),
  );

  return (
    <AppShell title="Fuel Consumption" subtitle="Measured hardware sensor consumption vs refill-estimated usage">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Consumption" },
        ]}
        title="Fuel Consumption"
        description={data?.note ?? "Compares measured tank sensor consumption against transaction-estimated volume and flags >35% variances."}
        actions={
          <button type="button" onClick={() => downloadFuelExport("consumption", "csv")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        }
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Measured Sensor Total", value: `${(data?.summary.measuredSensorLiters ?? 0).toLocaleString()} L`, subtext: "Consecutive VALID readings", accent: "#10B981" },
          { label: "Estimated From Refills", value: `${(data?.summary.estimatedLiters ?? 0).toLocaleString()} L`, subtext: "Non-voided FuelRecord ledger", accent: "#1D4ED8" },
          { label: "Total Expenditure", value: `A$${(data?.summary.totalCostAud ?? 0).toLocaleString()}`, accent: "#0B1E3B" },
          { label: "Vehicles w/ Sensors", value: data?.summary.vehiclesWithSensors ?? 0, subtext: "Hardware telemetry active", accent: "#0ea5e9" },
        ]}
      />

      <div className="flex gap-2">
        <button type="button" onClick={() => setTab("vehicle")} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "vehicle" ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
          By Vehicle
        </button>
        <button type="button" onClick={() => setTab("driver")} className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${tab === "driver" ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"}`}>
          By Driver
        </button>
      </div>

      {tab === "vehicle" ? (
        <DataTable
          title="Vehicle Consumption Comparison"
          loading={isLoading}
          error={error?.message ?? null}
          onRetry={() => mutate()}
          rows={(data?.byVehicle ?? []).map((v) => ({ ...v, id: v.vehicleId }))}
          columns={[
            { key: "reg", header: "Vehicle", render: (r) => <span className="font-semibold">{r.registrationNumber}</span> },
            { key: "branch", header: "Branch", render: (r) => r.branchName },
            { key: "est", header: "Est. (L)", align: "right", render: (r) => r.estimatedLiters },
            { key: "meas", header: "Sensor (L)", align: "right", render: (r) => r.measuredSensorLiters },
            { key: "dist", header: "Dist (km)", align: "right", render: (r) => r.distanceKm },
            { key: "cost", header: "Cost (A$)", align: "right", render: (r) => `A$${r.costAud.toFixed(2)}` },
            { key: "cpk", header: "A$/km", align: "right", render: (r) => (r.costPerKm != null ? `A$${r.costPerKm.toFixed(3)}` : "N/A") },
            {
              key: "src",
              header: "Data Source",
              render: (r) => (
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.dataSource === "MEASURED_SENSOR" ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"}`}>
                  {r.dataSource}
                </span>
              ),
            },
            {
              key: "anom",
              header: "Variance",
              render: (r) => (r.anomalyFlag ? <span className="font-semibold text-amber-700">Potential Anomaly</span> : "Normal"),
            },
          ]}
        />
      ) : (
        <DataTable
          title="Driver Consumption Summary"
          loading={isLoading}
          rows={(data?.byDriver ?? []).map((d) => ({ ...d, id: d.driverId }))}
          columns={[
            { key: "name", header: "Driver", render: (r) => <span className="font-semibold">{r.driverName}</span> },
            { key: "recs", header: "Transactions", align: "right", render: (r) => r.records },
            { key: "lit", header: "Est. Litres", align: "right", render: (r) => r.liters },
            { key: "cost", header: "Total Spend (A$)", align: "right", render: (r) => `A$${r.costAud.toFixed(2)}` },
          ]}
        />
      )}
    </AppShell>
  );
}
