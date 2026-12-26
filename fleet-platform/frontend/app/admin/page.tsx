"use client";

import useSWR from "swr";
import { Building2, Cpu, DollarSign, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface AdminOverview {
  totalTenants: number;
  activeTenants: number;
  totalMrrAud: number;
  deviceHealth: { total: number; online: number; offline: number; faulty: number };
  tenants: Array<{
    id: string;
    name: string;
    abn: string | null;
    region: string;
    currency: string;
    planCode: string;
    billingStatus: string;
    isActive: boolean;
    mrrAud: number;
    vehicles: number;
    devices: number;
    users: number;
  }>;
  auditLogs: Array<{ id: string; action: string; entity: string; userEmail: string | null; at: string; tenantId: string }>;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.json();
};

export default function AdminPage() {
  const { data, mutate } = useSWR<AdminOverview>("/api/admin/overview", fetcher, { refreshInterval: 20000 });

  const toggleTenant = async (id: string, isActive: boolean) => {
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/admin/tenants/${id}/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive }),
    });
    await mutate();
  };

  return (
    <AppShell title="Platform Super-Admin Console" subtitle="Cross-tenant MRR, active workspaces, global hardware health, and security audit trail">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#0B1E3B" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Tenants</span><Building2 className="h-4 w-4 text-[#0B1E3B]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.totalTenants ?? 0}</div>
          <div className="text-[11px] text-emerald-600">{data?.activeTenants ?? 0} active</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#22c55e" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Platform MRR</span><DollarSign className="h-4 w-4 text-[#22c55e]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">A${(data?.totalMrrAud ?? 0).toLocaleString()}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Global Devices</span><Cpu className="h-4 w-4 text-[#1D4ED8]" /></div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.deviceHealth.total ?? 0}</div>
          <div className="text-[11px] text-slate-500 tabular-nums">{data?.deviceHealth.online ?? 0} online · {data?.deviceHealth.offline ?? 0} offline</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#b91c1c" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Faulty Hardware</span><ShieldAlert className="h-4 w-4 text-[#b91c1c]" /></div>
          <div className="mt-2 text-4xl font-bold text-[#b91c1c] tabular-nums">{data?.deviceHealth.faulty ?? 0}</div>
        </div>
      </div>

      <section className="fp-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">Tenant Workspaces</div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
            <tr>
              <th className="px-4 py-2.5">Workspace</th>
              <th className="px-4 py-2.5">Region / Currency</th>
              <th className="px-4 py-2.5">Plan</th>
              <th className="px-4 py-2.5 text-right">Vehicles</th>
              <th className="px-4 py-2.5 text-right">MRR</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
            {(data?.tenants ?? []).map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5"><div className="font-semibold">{t.name}</div><div className="font-mono text-[10px] text-slate-400">{t.id} · ABN {t.abn ?? "—"}</div></td>
                <td className="px-4 py-2.5">{t.region} ({t.currency})</td>
                <td className="px-4 py-2.5">{t.planCode.replace("PLAN-", "")}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{t.vehicles}</td>
                <td className="px-4 py-2.5 text-right font-bold tabular-nums">A${t.mrrAud}</td>
                <td className="px-4 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${t.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-100 text-red-700"}`}>
                    {t.isActive ? t.billingStatus : "SUSPENDED"}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => void toggleTenant(t.id, !t.isActive)}
                    className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    {t.isActive ? "Suspend" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="fp-card p-5 space-y-2">
        <h2 className="text-sm font-bold">Platform Audit Log (Latest 40)</h2>
        <div className="max-h-64 space-y-1 overflow-y-auto text-[11px]">
          {(data?.auditLogs ?? []).map((a) => (
            <div key={a.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5 dark:bg-[#10213A]">
              <span><strong>{a.action}</strong> · {a.entity} · {a.userEmail ?? "system"} ({a.tenantId})</span>
              <span className="font-mono text-slate-400">{a.at.slice(0, 16).replace("T", " ")}</span>
            </div>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
