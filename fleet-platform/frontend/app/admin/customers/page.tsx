"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface CustomersResponse {
  tenants: Array<{ id: string; name: string; region: string; planCode: string; billingStatus: string; _count: { vehicles: number; users: number; customers: number } }>;
  customers: Array<{ id: string; name: string; email: string; tenant: { name: string }; _count: { shipments: number } }>;
  unlockers: Array<{ id: string; status: string; reason?: string; tenant: { name: string }; createdAt: string }>;
}

export default function AdminCustomersPage() {
  const { data, isLoading, error, mutate } = useSWR<CustomersResponse>(
    "/api/admin/customers",
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  return (
    <AppShell title="Back Office · Manage Customers" subtitle="Companies, transport accounts, customers & E-Log unlockers">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Manage Customers" }]} title="Customers & Companies" />
      <DataTable
        title="Companies / Transport Accounts"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.tenants ?? []}
        columns={[
          { key: "name", header: "Company", render: (t) => <span className="font-semibold">{t.name}</span> },
          { key: "region", header: "Region", render: (t) => t.region },
          { key: "plan", header: "Plan", render: (t) => t.planCode },
          { key: "veh", header: "Vehicles", align: "right", render: (t) => t._count.vehicles },
          { key: "usr", header: "Users", align: "right", render: (t) => t._count.users },
          { key: "st", header: "Status", render: (t) => t.billingStatus },
        ]}
      />
      <DataTable
        title="Portal Customers"
        loading={isLoading}
        rows={data?.customers ?? []}
        columns={[
          { key: "name", header: "Name", render: (c) => c.name },
          { key: "email", header: "Email", render: (c) => c.email },
          { key: "tenant", header: "Company", render: (c) => c.tenant.name },
          { key: "ship", header: "Shipments", align: "right", render: (c) => c._count.shipments },
        ]}
      />
      <DataTable
        title="Unlockers (E-Log Unlock Requests)"
        loading={isLoading}
        rows={data?.unlockers ?? []}
        columns={[
          { key: "id", header: "Request", render: (u) => <span className="font-mono text-[10.5px]">{u.id}</span> },
          { key: "tenant", header: "Company", render: (u) => u.tenant.name },
          { key: "status", header: "Status", render: (u) => u.status },
          { key: "at", header: "Requested", render: (u) => u.createdAt.slice(0, 16).replace("T", " ") },
        ]}
      />
    </AppShell>
  );
}
