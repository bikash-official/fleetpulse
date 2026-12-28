"use client";

import { useState } from "react";
import useSWR from "swr";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { adminFetchJson } from "@/lib/admin-api";

interface ResellerRow { id: string; code: string; name: string; contactEmail: string; region: string; commissionPct: number; isActive: boolean; _count: { tenants: number }; }

export default function ResellersPage() {
  const { data, isLoading, error, mutate } = useSWR<ResellerRow[]>("/api/admin/partners", (p: string) => adminFetchJson<ResellerRow[]>(p));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [comm, setComm] = useState("15");

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    await adminFetchJson("/api/admin/resellers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, contactEmail: email, commissionPct: Number(comm) }),
    });
    setName(""); setEmail("");
    await mutate();
  };

  return (
    <AppShell title="Reseller Management" subtitle="Partner hierarchy & strict customer-tenant isolation">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Super Admin", href: "/admin" }, { label: "Resellers" }]} title="Resellers & White-Label Partners" description="Onboard reseller partners and isolate reseller customer tenants." />
      <form onSubmit={create} className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <label className="flex-1 min-w-[180px]">Partner Name *<input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
        <label className="flex-1 min-w-[200px]">Contact Email *<input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
        <label className="w-28">Commission %<input type="number" step="0.5" min="0" max="50" value={comm} onChange={(e) => setComm(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
        <button type="submit" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add Reseller</button>
      </form>
      <DataTable title="Reseller Partners" loading={isLoading} error={error?.message ?? null} onRetry={() => mutate()} rows={data ?? []} columns={[
        { key: "code", header: "Code", render: (r) => <span className="font-mono text-[11px]">{r.code}</span> },
        { key: "name", header: "Partner", render: (r) => <span className="font-semibold">{r.name}</span> },
        { key: "email", header: "Contact", render: (r) => r.contactEmail },
        { key: "region", header: "Region", render: (r) => r.region },
        { key: "comm", header: "Commission", align: "right", render: (r) => `${r.commissionPct}%` },
        { key: "tenants", header: "Tenants", align: "right", render: (r) => r._count.tenants },
        { key: "st", header: "Status", render: (r) => (r.isActive ? "ACTIVE" : "PAUSED") },
      ]} />
    </AppShell>
  );
}
