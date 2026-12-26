"use client";

import { useState } from "react";
import useSWR from "swr";
import { Plus, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface ComplianceRow {
  id: string;
  category: string;
  provider: string | null;
  policyNumber: string | null;
  certificateType: string | null;
  expiryDate: string;
  autoRenew: boolean;
  daysLeft: number;
  alertWindow: string;
  vehicle: { registrationNumber: string; name: string; branchName: string };
}

interface ComplianceRes {
  summary: { total: number; expired: number; due30: number; due60: number; due90: number; valid: number };
  records: ComplianceRow[];
}

export default function CompliancePage() {
  const [cat, setCat] = useState("");
  const { data, isLoading, error, mutate } = useSWR<ComplianceRes>(
    `/api/operations/compliance${cat ? `?category=${cat}` : ""}`,
    fuelFetchJson,
  );
  const { data: vehicles = [] } = useSWR<Array<{ id: string; registrationNumber: string }>>("/api/settings/objects", fuelFetchJson);
  const [vehId, setVehId] = useState("");
  const [newCat, setNewCat] = useState<"REGISTRATION" | "INSURANCE" | "INSPECTION">("REGISTRATION");
  const [provider, setProvider] = useState("");
  const [policy, setPolicy] = useState("");
  const [expiry, setExpiry] = useState("");

  const addRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    await fuelFetchJson("/api/operations/compliance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vehicleId: vehId || vehicles[0]?.id,
        category: newCat,
        provider,
        policyNumber: policy,
        expiryDate: expiry,
      }),
    });
    setProvider(""); setPolicy(""); setExpiry("");
    await mutate();
  };

  const s = data?.summary;

  return (
    <AppShell title="Fleet Compliance & Expiries" subtitle="Registration, insurance & HVNL inspection certificates with 30/60/90-day alerts">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Compliance" }]}
        title="Vehicle Compliance Dashboard"
        badge="Phase 4"
        description="Track Service NSW registrations, fleet insurance policies, and inspection certificates before expiry."
      />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Records", value: s?.total ?? 0, accent: "#0B1E3B", icon: ShieldCheck },
          { label: "Expired", value: s?.expired ?? 0, accent: "#b91c1c" },
          { label: "Due ≤ 30 Days", value: s?.due30 ?? 0, accent: "#f59e0b" },
          { label: "Due 31–90 Days", value: (s?.due60 ?? 0) + (s?.due90 ?? 0), accent: "#1D4ED8" },
        ]}
      />

      <div className="flex flex-wrap gap-2 text-xs">
        {["", "REGISTRATION", "INSURANCE", "INSPECTION"].map((c) => (
          <button key={c || "ALL"} type="button" onClick={() => setCat(c)} className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${cat === c ? "bg-[#0B1E3B] text-white" : "border bg-white text-slate-700 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200"}`}>
            {c || "All Categories"}
          </button>
        ))}
      </div>

      <form onSubmit={(e) => void addRecord(e)} className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <label>Vehicle<select value={vehId} onChange={(e) => setVehId(e.target.value)} className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">{vehicles.slice(0, 60).map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}</select></label>
        <label>Category<select value={newCat} onChange={(e) => setNewCat(e.target.value as typeof newCat)} className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"><option value="REGISTRATION">Registration</option><option value="INSURANCE">Insurance</option><option value="INSPECTION">Inspection</option></select></label>
        <label>Provider<input value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Service NSW / Allianz" className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <label>Policy / Ref<input value={policy} onChange={(e) => setPolicy(e.target.value)} placeholder="POL-2026-01" className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <label>Expiry Date *<input required type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <button type="submit" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add Record</button>
      </form>

      <DataTable
        title="Compliance Certificates"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.records ?? []}
        columns={[
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-mono font-semibold">{r.vehicle.registrationNumber}</span> },
          { key: "cat", header: "Category", render: (r) => r.category },
          { key: "prov", header: "Provider", render: (r) => r.provider ?? "—" },
          { key: "pol", header: "Policy / Cert #", render: (r) => <span className="font-mono text-[11px]">{r.policyNumber ?? r.certificateType ?? "—"}</span> },
          { key: "exp", header: "Expiry Date", render: (r) => <span className="font-mono text-[11px]">{r.expiryDate.slice(0, 10)}</span> },
          { key: "days", header: "Days Left", align: "right", render: (r) => <span className="tabular-nums font-semibold">{r.daysLeft}d</span> },
          {
            key: "win",
            header: "Alert",
            render: (r) => (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                r.alertWindow === "EXPIRED" ? "bg-red-100 text-red-700" : r.alertWindow === "30D" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
              }`}>{r.alertWindow}</span>
            ),
          },
        ]}
      />
    </AppShell>
  );
}
