"use client";

import { useState } from "react";
import useSWR from "swr";
import { AlertTriangle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { fuelFetchJson } from "@/lib/fuel-api";

interface FuelAlertItem {
  id: string;
  category: string;
  severity: "HIGH" | "MEDIUM" | "LOW";
  vehicle: string;
  sensorCode: string;
  message: string;
  disclaimer: string;
  at: string;
}

export default function FuelAlertsPage() {
  const [catFilter, setCatFilter] = useState("");
  const { data, isLoading, error, mutate } = useSWR("/api/fuel/alerts", (p: string) =>
    fuelFetchJson<{
      summary: { total: number; high: number; medium: number; low: number };
      items: FuelAlertItem[];
    }>(p),
  );

  const rows = (data?.items ?? []).filter((i) => !catFilter || i.category === catFilter);

  return (
    <AppShell title="Fuel Alerts" subtitle="Potential fuel drop anomalies, sensor failures & low-fuel advisories">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Alerts" },
        ]}
        title="Fuel Alerts"
        description="Unusual drops and variance spikes are marked strictly as potential anomalies pending manual review — never as confirmed theft."
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          <strong>Governance Notice:</strong> Sudden fuel drops may reflect slope parking, sensor jitter, calibration drift, or unlogged fuel transfers. Verify receipts and sensor history before taking action.
        </span>
      </div>

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Advisories", value: data?.summary.total ?? 0, accent: "#0B1E3B" },
          { label: "High Severity", value: data?.summary.high ?? 0, accent: "#b91c1c" },
          { label: "Medium (Potential Anomaly)", value: data?.summary.medium ?? 0, accent: "#d97706" },
          { label: "Low (Advisory)", value: data?.summary.low ?? 0, accent: "#16a34a" },
        ]}
      />

      <div className="flex flex-wrap gap-2">
        {["", "POTENTIAL_FUEL_DROP_ANOMALY", "SENSOR_FAILURE", "SENSOR_DEGRADED", "LOW_FUEL"].map((cat) => (
          <button
            key={cat || "ALL"}
            type="button"
            onClick={() => setCatFilter(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              catFilter === cat ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            {cat ? cat.replaceAll("_", " ") : "All Categories"}
          </button>
        ))}
      </div>

      <DataTable
        title="Potential Fuel Anomalies & Sensor Notices"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={rows}
        columns={[
          { key: "at", header: "Time", render: (a) => <span className="font-mono text-[11px]">{a.at.slice(0, 16).replace("T", " ")}</span> },
          { key: "veh", header: "Vehicle", render: (a) => <span className="font-semibold">{a.vehicle}</span> },
          { key: "sensor", header: "Sensor", render: (a) => <span className="font-mono">{a.sensorCode}</span> },
          { key: "cat", header: "Category", render: (a) => a.category.replaceAll("_", " ") },
          {
            key: "sev",
            header: "Severity",
            render: (a) => (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${a.severity === "HIGH" ? "bg-red-100 text-red-800" : a.severity === "MEDIUM" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                {a.severity}
              </span>
            ),
          },
          { key: "msg", header: "Details", render: (a) => <div><p>{a.message}</p><p className="text-[10.5px] text-slate-500">{a.disclaimer}</p></div> },
        ]}
      />
    </AppShell>
  );
}
