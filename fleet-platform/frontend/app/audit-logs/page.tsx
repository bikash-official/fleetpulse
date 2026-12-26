"use client";

import { useState } from "react";
import useSWR from "swr";
import { Download, Shield } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";

interface AuditRow {
  id: string;
  at: string;
  userEmail: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  ip: string | null;
}

export default function AuditLogsPage() {
  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [user, setUser] = useState("");
  const [retention, setRetention] = useState("");

  const qs = new URLSearchParams();
  if (action) qs.set("action", action);
  if (entity) qs.set("entity", entity);
  if (user) qs.set("user", user);

  const { data, isLoading, error, mutate } = useSWR<{ retentionDays: number; total: number; logs: AuditRow[] }>(
    `/api/security/audit-logs?${qs.toString()}`,
    fuelFetchJson,
  );

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE_URL}/api/security/audit-logs/export`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-audit-logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const saveRetention = async () => {
    if (!retention) return;
    await fuelFetchJson("/api/security/retention", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ retentionDays: Number(retention) }),
    });
    setRetention("");
    await mutate();
  };

  return (
    <AppShell title="Audit Logs" subtitle="Immutable compliance trail — 7-year default Australian retention policy">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Security", href: "/security" }, { label: "Audit Logs" }]}
        title="Security Audit Logs"
        badge="Phase 7"
        description={`Filterable tenant audit log. Current retention policy: ${data?.retentionDays ?? 2555} days (~${Math.round((data?.retentionDays ?? 2555) / 365)} years).`}
        actions={
          <button type="button" onClick={() => void exportCsv()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
        }
      />

      <div className="fp-card flex flex-wrap items-center gap-3 p-4 text-xs">
        <input value={user} onChange={(e) => setUser(e.target.value)} placeholder="Filter by user email..." className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="Action (e.g. DRIVER_CREATED)" className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input value={entity} onChange={(e) => setEntity(e.target.value)} placeholder="Entity (e.g. Vehicle)" className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <div className="ms-auto flex items-center gap-2">
          <Shield className="h-4 w-4 text-[#22c55e]" />
          <input type="number" value={retention} onChange={(e) => setRetention(e.target.value)} placeholder={`Retention (${data?.retentionDays ?? 2555}d)`} className="w-36 rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
          <button type="button" onClick={() => void saveRetention()} className="rounded-lg border px-3 py-1.5 font-semibold cursor-pointer">Save</button>
        </div>
      </div>

      <DataTable
        title="Audit Events"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.logs ?? []}
        columns={[
          { key: "at", header: "Timestamp", render: (r) => <span className="font-mono text-[11px]">{r.at.slice(0, 19).replace("T", " ")}</span> },
          { key: "user", header: "User", render: (r) => r.userEmail ?? "system" },
          { key: "action", header: "Action", render: (r) => <span className="font-mono font-semibold text-[#1D4ED8]">{r.action}</span> },
          { key: "entity", header: "Entity", render: (r) => r.entity },
          { key: "eid", header: "Entity ID", render: (r) => <span className="font-mono text-[11px] text-slate-500">{r.entityId ?? "—"}</span> },
          { key: "ip", header: "IP Address", render: (r) => <span className="font-mono text-[11px]">{r.ip ?? "—"}</span> },
        ]}
      />
    </AppShell>
  );
}
