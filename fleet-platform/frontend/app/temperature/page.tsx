"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface TempRow {
  id: string;
  probeId: string;
  tempC: number;
  thresholdMinC: number | null;
  thresholdMaxC: number | null;
  isExcursion: boolean;
  at: string;
  vehicle: { registrationNumber: string };
}

export default function TemperaturePage() {
  const { data, isLoading, error, mutate } = useSWR("/api/temperature", (p: string) =>
    fuelFetchJson<TempRow[] | { readings: TempRow[] }>(p),
  );
  const rows = Array.isArray(data) ? data : (data?.readings ?? []);
  const excursions = rows.filter((r) => r.isExcursion).length;

  return (
    <AppShell title="Temperature Management" subtitle="Multi-probe cold-chain monitoring & threshold excursions">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Temperature" }]}
        title="Cold-Chain Temperature"
        description="Monitor live temperature probes, configured thresholds, and excursion alerts."
      />
      <SummaryCardGrid
        columns={3}
        items={[
          { label: "Total Probe Readings", value: rows.length, accent: "#0B1E3B" },
          { label: "Excursions Flagged", value: excursions, accent: "#ef4444" },
          { label: "Avg Probe Temp", value: rows.length ? `${(rows.reduce((s, r) => s + r.tempC, 0) / rows.length).toFixed(1)}°C` : "—", accent: "#0ea5e9" },
        ]}
      />
      <DataTable
        title="Probe Readings"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={rows}
        columns={[
          { key: "at", header: "Time", render: (r) => r.at.slice(0, 16).replace("T", " ") },
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-semibold">{r.vehicle?.registrationNumber ?? "—"}</span> },
          { key: "probe", header: "Probe", render: (r) => <span className="font-mono">{r.probeId}</span> },
          { key: "temp", header: "Temp °C", align: "right", render: (r) => `${r.tempC.toFixed(1)}°C` },
          { key: "thr", header: "Range", render: (r) => `${r.thresholdMinC ?? "—"}°C to ${r.thresholdMaxC ?? "—"}°C` },
          { key: "exc", header: "Status", render: (r) => (r.isExcursion ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">EXCURSION</span> : <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">NORMAL</span>) },
        ]}
      />
    </AppShell>
  );
}
