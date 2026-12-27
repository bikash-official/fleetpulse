"use client";

import { useState } from "react";
import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface AdminVehicleRow {
  id: string;
  registrationNumber: string;
  name: string;
  companyName: string;
  branchName: string;
  vehicleGroup: string | null;
  status: string;
  lastSpeedKmh: number;
  lastPositionAt: string | null;
  tenant: { id: string; name: string };
  device: { imeiMasked: string | null; protocol: string; isOnline: boolean; isFaulty: boolean } | null;
}

export default function AdminVehiclesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (search.trim()) qs.set("search", search.trim());
  if (status) qs.set("status", status);

  const { data, isLoading, error, mutate } = useSWR<{ total: number; vehicles: AdminVehicleRow[] }>(
    `/api/admin/vehicles?${qs.toString()}`,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  return (
    <AppShell title="Back Office · All Vehicles" subtitle="Cross-tenant vehicle registry, groups & live operational status">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Vehicles" }]} title="All Vehicles (Global)" />
      <div className="flex flex-wrap gap-2 text-xs">
        <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Search plate, name, company..." className="w-64 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Status</option>
          <option value="RUNNING">Running</option>
          <option value="IDLE">Idle</option>
          <option value="STOPPED">Stopped</option>
          <option value="INACTIVE">Inactive</option>
          <option value="NO_DATA">No Data</option>
        </select>
      </div>
      <DataTable
        title="Cross-Tenant Vehicle Registry"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.vehicles ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          { key: "reg", header: "Registration", render: (v) => <span className="font-mono font-bold">{v.registrationNumber}</span> },
          { key: "tenant", header: "Tenant", render: (v) => v.tenant.name },
          { key: "grp", header: "Branch / Group", render: (v) => `${v.branchName} · ${v.vehicleGroup ?? "General"}` },
          { key: "status", header: "Status", render: (v) => <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{v.status}</span> },
          { key: "spd", header: "Speed", align: "right", render: (v) => `${v.lastSpeedKmh.toFixed(0)} km/h` },
          { key: "dev", header: "Device", render: (v) => v.device ? <span className="font-mono text-[10.5px]">{v.device.protocol} · {v.device.imeiMasked}</span> : "Unassigned" },
        ]}
      />
    </AppShell>
  );
}
