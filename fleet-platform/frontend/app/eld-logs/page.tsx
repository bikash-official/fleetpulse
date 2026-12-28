"use client";

import { Download, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface EldRes {
  rules: { drivingLimitHours: number; onDutyWindowHours: number; cycleLimit7DayHours: number; mandatoryBreakAfterHours: number };
  summary: { recordsCount: number; openViolations: number; iftaQuarters: number };
  records: Array<{ id: string; date: string; dutyStatus: string; locationStart: string | null; driver: { name: string; licenseNumber: string }; vehicle: { registrationNumber: string } | null }>;
  violations: Array<{ id: string; type: string; occurredAt: string; resolvedAt: string | null; driver: { name: string } }>;
  ifta: Array<{ id: string; quarter: string; jurisdiction: string; distanceKm: number; fuelLiters: number; taxRate: number; taxAmount: number }>;
}

export default function EldLogsPage() {
  const eldRes = useApiResource<EldRes>("/api/eld/logs");
  const { data, mutate } = eldRes;

  const exportFmcsa = async () => {
    const res = await fetchWithAuthRetry("/api/eld/export/fmcsa", DEFAULT_TENANT_ID);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-fmcsa-eld.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="US FMCSA ELD & IFTA Compliance" subtitle="11h/14h/60h/8h Hours-of-Service logs, violations & quarterly IFTA fuel tax">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "ELD & IFTA" }]}
        title="ELD Logs & IFTA Tax"
        badge="Global US"
        description="North American FMCSA Hours-of-Service records complementing Australian NHVR E-Log."
        actions={<button type="button" onClick={() => void exportFmcsa()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"><Download className="h-3.5 w-3.5" /> Export FMCSA CSV</button>}
      />
      <ResourceStatusBanner resources={[eldRes]} />

      <SummaryCardGrid columns={4} items={[
        { label: "ELD Entries", value: data?.summary.recordsCount ?? 0, accent: "#0B1E3B", icon: ShieldCheck },
        { label: "Open HOS Violations", value: data?.summary.openViolations ?? 0, accent: "#ef4444" },
        { label: "IFTA Quarters", value: data?.summary.iftaQuarters ?? 0, accent: "#1D4ED8" },
        { label: "Daily Drive Cap", value: `${data?.rules.drivingLimitHours ?? 11}h / ${data?.rules.onDutyWindowHours ?? 14}h`, accent: "#22c55e" },
      ]} />

      <DataTable title="HOS Violations" loading={eldRes.isLoading} error={eldRes.errorMessage} onRetry={() => void eldRes.retry()} rows={data?.violations ?? []} columns={[
        { key: "d", header: "Driver", render: (r) => r.driver.name },
        { key: "t", header: "Rule Violated", render: (r) => r.type },
        { key: "o", header: "Occurred", render: (r) => r.occurredAt.slice(0, 10) },
        { key: "s", header: "Status", render: (r) => r.resolvedAt ? "RESOLVED" : "OPEN" },
        { key: "act", header: "Action", align: "right", render: (r) => !r.resolvedAt ? <button type="button" onClick={() => void fuelFetchJson(`/api/eld/violations/${r.id}/resolve`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resolution: "Verified rest period" }) }).then(() => mutate())} className="rounded bg-[#0B1E3B] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Resolve</button> : "—" },
      ]} />

      <DataTable title="IFTA Quarterly Fuel Tax" loading={eldRes.isLoading} error={eldRes.errorMessage} onRetry={() => void eldRes.retry()} rows={data?.ifta ?? []} columns={[
        { key: "q", header: "Quarter", render: (r) => r.quarter },
        { key: "j", header: "Jurisdiction", render: (r) => r.jurisdiction },
        { key: "km", header: "Distance (km)", align: "right", render: (r) => r.distanceKm.toLocaleString() },
        { key: "l", header: "Fuel (L)", align: "right", render: (r) => r.fuelLiters.toLocaleString() },
        { key: "tax", header: "Tax Amount", align: "right", render: (r) => `$${r.taxAmount.toFixed(2)}` },
      ]} />
    </AppShell>
  );
}
