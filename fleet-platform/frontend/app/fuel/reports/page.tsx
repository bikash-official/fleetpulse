"use client";

import { useState } from "react";
import useSWR from "swr";
import { Download, FileText } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { downloadFuelExport, fuelFetchJson } from "@/lib/fuel-api";

const REPORTS = [
  { id: "transactions", label: "Transaction Report" },
  { id: "refuelling", label: "Refuelling Report" },
  { id: "consumption", label: "Consumption Report" },
  { id: "economy", label: "Economy Report" },
  { id: "adjustments", label: "Adjustment Report" },
  { id: "cost", label: "Fuel Cost Report" },
] as const;

interface FuelReportRes {
  reportType: string;
  title: string;
  formula: string;
  unit: string;
  dataSource: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null>>;
}

export default function FuelReportsPage() {
  const [reportType, setReportType] = useState<string>("transactions");
  const { data, isLoading, error, mutate } = useSWR<FuelReportRes>(
    `/api/fuel/reports/${reportType}`,
    (p: string) => fuelFetchJson<FuelReportRes>(p),
  );

  const tableRows = (data?.rows ?? []).map((r, i) => ({ ...r, id: `${reportType}-${i}` }));

  return (
    <AppShell title="Fuel Reports" subtitle="6 dedicated reports with documented formulas, units & CSV/XLSX/PDF export">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Reports" },
        ]}
        title="Fuel Reports"
        description="Preview and export auditable fuel reports across transactions, refuelling, sensor vs estimated consumption, economy, adjustments, and total cost."
        actions={
          <>
            <button type="button" onClick={() => downloadFuelExport(reportType, "csv")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button type="button" onClick={() => downloadFuelExport(reportType, "xlsx")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer">
              XLSX
            </button>
            <button type="button" onClick={() => downloadFuelExport(reportType, "pdf")} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
          </>
        }
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      <div className="flex flex-wrap gap-2">
        {REPORTS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setReportType(r.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              reportType === r.id ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {data && (
        <div className="fp-card flex flex-wrap items-center justify-between gap-2 p-3.5 text-[11px] text-slate-600 dark:text-slate-300">
          <span><strong>Source:</strong> {data.dataSource}</span>
          <span><strong>Units:</strong> {data.unit}</span>
          <span><strong>Formula:</strong> {data.formula}</span>
        </div>
      )}

      <DataTable
        title={data?.title ?? "Fuel Report"}
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={tableRows}
        columns={(data?.columns ?? []).map((c) => ({
          key: c.key,
          header: c.label,
          render: (row: Record<string, string | number | null>) => String(row[c.key] ?? "—"),
        }))}
      />
    </AppShell>
  );
}
