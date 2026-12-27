"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface UsersResponse {
  backOffice: Array<{ id: string; name: string; email: string; role: string; isActive: boolean; tenant: { name: string } }>;
  customerUsers: Array<{ id: string; name: string; email: string; role: string; isActive: boolean; tenant: { name: string } }>;
  installers: Array<{ id: string; name: string; phone?: string | null; specialty: string; tenant: { name: string } }>;
  roleCatalog: string[];
}

export default function AdminUsersPage() {
  const { data, isLoading, error, mutate } = useSWR<UsersResponse>(
    "/api/admin/users",
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  return (
    <AppShell title="Back Office · Manage Users" subtitle="Back-office admins, customer users, installers & role matrix">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Manage Users" }]} title="Users, Installers & Roles" />
      <div className="fp-card flex flex-wrap gap-1.5 p-4 text-xs">
        <span className="mr-2 font-bold text-slate-600">Role Catalog:</span>
        {(data?.roleCatalog ?? []).map((r) => (
          <span key={r} className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold dark:bg-[#10213A]">{r}</span>
        ))}
      </div>
      <DataTable
        title="Back-Office Users"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.backOffice ?? []}
        columns={[
          { key: "name", header: "Name", render: (u) => <span className="font-semibold">{u.name}</span> },
          { key: "email", header: "Email", render: (u) => u.email },
          { key: "role", header: "Role", render: (u) => <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">{u.role}</span> },
          { key: "tenant", header: "Workspace", render: (u) => u.tenant.name },
          { key: "active", header: "Status", render: (u) => u.isActive ? "Active" : "Disabled" },
        ]}
      />
      <DataTable
        title="Customer Users"
        loading={isLoading}
        rows={data?.customerUsers ?? []}
        columns={[
          { key: "name", header: "Name", render: (u) => u.name },
          { key: "email", header: "Email", render: (u) => u.email },
          { key: "role", header: "Role", render: (u) => u.role },
          { key: "tenant", header: "Workspace", render: (u) => u.tenant.name },
        ]}
      />
      <DataTable
        title="Field Installers / Technicians"
        loading={isLoading}
        rows={data?.installers ?? []}
        columns={[
          { key: "name", header: "Name", render: (i) => i.name },
          { key: "spec", header: "Specialty", render: (i) => i.specialty },
          { key: "phone", header: "Phone", render: (i) => i.phone ?? "—" },
          { key: "tenant", header: "Workspace", render: (i) => i.tenant.name },
        ]}
      />
    </AppShell>
  );
}
