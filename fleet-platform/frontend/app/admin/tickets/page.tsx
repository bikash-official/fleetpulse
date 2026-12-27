"use client";

import { useState } from "react";
import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface TicketRow {
  id: string;
  code: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  assignee: string | null;
  createdAt: string;
  tenant: { name: string };
}

export default function AdminTicketsPage() {
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const { data, isLoading, error, mutate } = useSWR<{ total: number; tickets: TicketRow[] }>(
    `/api/admin/tickets?status=${encodeURIComponent(status)}${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ""}`,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  return (
    <AppShell title="Back Office · Support Queue" subtitle="All, open, assigned & resolved customer tickets across tenants">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Support" }]} title="Support Tickets (Global)" />
      <div className="flex flex-wrap gap-2 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code or subject..." className="w-60 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        {["ALL", "OPEN", "ASSIGNED", "RESOLVED", "CLOSED"].map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)} className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${status === s ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>{s}</button>
        ))}
      </div>
      <DataTable
        title={`Tickets (${data?.total ?? 0})`}
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.tickets ?? []}
        columns={[
          { key: "code", header: "Code", render: (t) => <span className="font-mono text-[11px]">{t.code}</span> },
          { key: "subj", header: "Subject", render: (t) => t.subject },
          { key: "tenant", header: "Tenant", render: (t) => t.tenant.name },
          { key: "pri", header: "Priority", render: (t) => t.priority },
          { key: "asg", header: "Assignee", render: (t) => t.assignee ?? "Unassigned" },
          { key: "status", header: "Status", render: (t) => <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{t.status}</span> },
        ]}
      />
    </AppShell>
  );
}
