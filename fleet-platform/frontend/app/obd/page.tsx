"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface ObdRow {
  id: string;
  engineTempC: number;
  rpm: number;
  batteryVoltage: number;
  dtcCodes: string[];
  at: string;
  vehicle: { registrationNumber: string; name: string };
}

export default function ObdPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/obd", (p: string) =>
    fuelFetchJson<ObdRow[] | { readings: ObdRow[] }>(p),
  );
  const rows = Array.isArray(data) ? data : (data?.readings ?? []);
  const dtcCount = rows.filter((r) => (r.dtcCodes?.length ?? 0) > 0).length;

  return (
    <AppShell title="OBD & Engine Diagnostics" subtitle="RPM, engine coolant temperature, battery voltage & DTC fault codes">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "OBD Diagnostics" }]}
        title="OBD & Engine Health"
        description="Inspect engine telemetry and active DTC fault codes reported by compatible OBD-II / CAN devices."
      />
      <SummaryCardGrid
        columns={3}
        items={[
          { label: "Total Readings", value: rows.length, accent: "#0B1E3B" },
          { label: "Readings w/ DTC Faults", value: dtcCount, accent: "#ef4444" },
          { label: "Avg Battery Voltage", value: rows.length ? `${(rows.reduce((s, r) => s + r.batteryVoltage, 0) / rows.length).toFixed(1)} V` : "—", accent: "#10B981" },
        ]}
      />
      <DataTable
        title="Recent OBD Readings"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={rows}
        columns={[
          { key: "at", header: "Time", render: (r) => r.at.slice(0, 16).replace("T", " ") },
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-semibold">{r.vehicle?.registrationNumber ?? "—"}</span> },
          { key: "rpm", header: "RPM", align: "right", render: (r) => r.rpm },
          { key: "temp", header: "Engine °C", align: "right", render: (r) => `${r.engineTempC}°C` },
          { key: "volt", header: "Battery V", align: "right", render: (r) => `${r.batteryVoltage.toFixed(1)}V` },
          { key: "dtc", header: "DTC Codes", render: (r) => (r.dtcCodes?.length ? <span className="font-mono text-red-700 font-semibold">{r.dtcCodes.join(", ")}</span> : "Clean") },
        ]}
      />
    </AppShell>
  );
}
