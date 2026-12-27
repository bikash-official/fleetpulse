"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface AdminDeviceRow {
  id: string;
  imeiMasked: string | null;
  model: string;
  protocol: string;
  isOnline: boolean;
  isFaulty: boolean;
  lastCommunicationAt: string | null;
  tenant: { id: string; name: string };
  vehicle: { id: string; registrationNumber: string } | null;
}

export default function AdminDevicesPage() {
  const [search, setSearch] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (search.trim()) qs.set("search", search.trim());
  if (state) qs.set("state", state);

  const { data, isLoading, error, mutate } = useSWR<{ total: number; devices: AdminDeviceRow[] }>(
    `/api/admin/devices?${qs.toString()}`,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  return (
    <AppShell title="Back Office · All Devices" subtitle="Cross-tenant GPS hardware inventory, masked IMEIs & connectivity">
      <PageHeader
        breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Devices" }]}
        title="All Devices (Global)"
        actions={
          <div className="flex gap-2">
            <Link href="/devices/mapping" className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Type Mapping</Link>
            <Link href="/troubleshooting" className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white">Troubleshoot</Link>
          </div>
        }
      />
      <div className="flex flex-wrap gap-2 text-xs">
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search IMEI, model, protocol..." className="w-64 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        {(["", "ONLINE", "OFFLINE", "FAULTY"] as const).map((s) => (
          <button key={s || "ALL"} type="button" onClick={() => { setState(s); setPage(1); }} className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${state === s ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>{s || "All"}</button>
        ))}
      </div>
      <DataTable
        title="Global Device Inventory"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.devices ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          { key: "imei", header: "IMEI (Masked)", render: (d) => <span className="font-mono font-semibold">{d.imeiMasked}</span> },
          { key: "model", header: "Model", render: (d) => d.model },
          { key: "proto", header: "Protocol", render: (d) => <span className="font-mono text-[11px]">{d.protocol}</span> },
          { key: "tenant", header: "Tenant", render: (d) => d.tenant.name },
          { key: "veh", header: "Vehicle", render: (d) => d.vehicle?.registrationNumber ?? "Unassigned" },
          { key: "state", header: "State", render: (d) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${d.isFaulty ? "bg-red-100 text-red-700" : d.isOnline ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{d.isFaulty ? "FAULTY" : d.isOnline ? "ONLINE" : "OFFLINE"}</span> },
        ]}
      />
    </AppShell>
  );
}
