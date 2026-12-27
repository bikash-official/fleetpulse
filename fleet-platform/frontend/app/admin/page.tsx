"use client";

import Link from "next/link";
import useSWR from "swr";
import { AlertCircle, Building2, Cpu, DollarSign, FileText, LifeBuoy, ShieldAlert, Truck, Users } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface AdminOverview {
  totalTenants: number;
  activeTenants: number;
  totalCustomers: number;
  totalVehicles: number;
  vehiclesByStatus: Record<string, number>;
  totalMrrAud: number;
  outstandingInvoices: { count: number; amountAud: number };
  ticketsByStatus: Record<string, number>;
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

interface SystemHealthPayload {
  overallStatus: string;
  checkedAt: string;
  dependencies: {
    postgresql: { status: string; latencyMs: number | null };
    redis: { status: string; latencyMs: number | null };
    traccar: { status: string; engineState: string; version: string | null; authReady: boolean; detail: string };
    nativeGateway: { status: string; enabled: boolean; listeners: Array<{ protocol: string; port: number; listening: boolean }>; packetsReceived: number };
    websocket: { status: string; activeConnections: number; uniqueTenants: number };
    outbox: { status: string; counts: Record<string, number> };
  };
  externalProviders: Array<{ name: string; status: string; mode: string }>;
}

const fetcher = async (p: string): Promise<AdminOverview> => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`Unable to reach admin API (HTTP ${res.status})`);
  return res.json();
};

const healthFetcher = async (p: string): Promise<SystemHealthPayload> => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

function badgeClass(status: string): string {
  if (status === "HEALTHY" || status === "CONNECTED") return "bg-emerald-100 text-emerald-800";
  if (status === "DOWN" || status === "CONNECTION_FAILED") return "bg-red-100 text-red-800";
  if (status === "DEGRADED" || status === "AUTHENTICATION_REQUIRED") return "bg-amber-100 text-amber-800";
  return "bg-slate-100 text-slate-700";
}

export default function AdminPage() {
  const { data, error, isLoading, mutate } = useSWR<AdminOverview>("/api/admin/overview", fetcher, { refreshInterval: 20000 });
  const { data: sysHealth } = useSWR<SystemHealthPayload>("/api/admin/system-health", healthFetcher, { refreshInterval: 15000 });
  const tenants = Array.isArray(data?.tenants) ? data.tenants : [];
  const auditLogs = Array.isArray(data?.auditLogs) ? data.auditLogs : [];

  const toggleTenant = async (id: string, isActive: boolean) => {
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/admin/tenants/${id}/status`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ isActive }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await mutate();
    } catch {
      // Keep UI safe
    }
  };

  const openTickets = (data?.ticketsByStatus?.OPEN ?? 0) + (data?.ticketsByStatus?.ASSIGNED ?? 0);

  return (
    <AppShell title="Global SaaS Back Office" subtitle="Cross-tenant KPIs, MRR, device connectivity, tickets, invoices & administrative audit trail">
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" />
            Unable to load platform admin data: {error instanceof Error ? error.message : "Backend unreachable."}
          </span>
          <button type="button" onClick={() => void mutate()} className="rounded-lg bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link href="/admin/customers" className="fp-card block p-5 hover:border-[#1D4ED8] transition-colors" style={{ borderTopWidth: "3px", borderTopColor: "#0B1E3B" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Companies / Customers</span><Building2 className="h-4 w-4 text-[#0B1E3B]" /></div>
          <div className="mt-2 text-3xl font-bold tabular-nums">{data?.totalTenants ?? 0}</div>
          <div className="text-[11px] text-emerald-600">{data?.activeTenants ?? 0} active · {data?.totalCustomers ?? 0} portal customers</div>
        </Link>
        <Link href="/admin/vehicles" className="fp-card block p-5 hover:border-[#1D4ED8] transition-colors" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Total Vehicles</span><Truck className="h-4 w-4 text-[#1D4ED8]" /></div>
          <div className="mt-2 text-3xl font-bold tabular-nums">{data?.totalVehicles ?? 0}</div>
          <div className="text-[11px] text-slate-500 tabular-nums">{data?.vehiclesByStatus?.RUNNING ?? 0} run · {data?.vehiclesByStatus?.IDLE ?? 0} idle · {data?.vehiclesByStatus?.STOPPED ?? 0} stop</div>
        </Link>
        <Link href="/admin/devices" className="fp-card block p-5 hover:border-[#1D4ED8] transition-colors" style={{ borderTopWidth: "3px", borderTopColor: "#22c55e" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Global Devices</span><Cpu className="h-4 w-4 text-[#22c55e]" /></div>
          <div className="mt-2 text-3xl font-bold tabular-nums">{data?.deviceHealth?.total ?? 0}</div>
          <div className="text-[11px] text-slate-500 tabular-nums">{data?.deviceHealth?.online ?? 0} connected · {data?.deviceHealth?.offline ?? 0} offline · {data?.deviceHealth?.faulty ?? 0} faulty</div>
        </Link>
        <Link href="/admin/subscriptions" className="fp-card block p-5 hover:border-[#1D4ED8] transition-colors" style={{ borderTopWidth: "3px", borderTopColor: "#0EA5E9" }}>
          <div className="flex items-center justify-between text-xs text-slate-500"><span>Platform MRR</span><DollarSign className="h-4 w-4 text-[#0EA5E9]" /></div>
          <div className="mt-2 text-3xl font-bold tabular-nums">A${(data?.totalMrrAud ?? 0).toLocaleString()}</div>
          <div className="text-[11px] text-amber-700 tabular-nums">{data?.outstandingInvoices?.count ?? 0} unpaid (A${(data?.outstandingInvoices?.amountAud ?? 0).toLocaleString()})</div>
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Link href="/admin/tickets" className="fp-card flex items-center justify-between p-4 hover:border-[#1D4ED8] text-xs">
          <div><div className="text-slate-500">Open Support Tickets</div><div className="mt-1 text-2xl font-bold tabular-nums">{openTickets}</div></div>
          <LifeBuoy className="h-6 w-6 text-[#1D4ED8]" />
        </Link>
        <Link href="/admin/users" className="fp-card flex items-center justify-between p-4 hover:border-[#1D4ED8] text-xs">
          <div><div className="text-slate-500">Manage Users & Installers</div><div className="mt-1 text-sm font-bold text-[#1D4ED8]">Open Directory →</div></div>
          <Users className="h-6 w-6 text-[#0B1E3B]" />
        </Link>
        <Link href="/admin/devices" className="fp-card flex items-center justify-between p-4 hover:border-[#1D4ED8] text-xs">
          <div><div className="text-slate-500">Faulty Devices</div><div className="mt-1 text-2xl font-bold text-[#b91c1c] tabular-nums">{data?.deviceHealth?.faulty ?? 0}</div></div>
          <ShieldAlert className="h-6 w-6 text-[#b91c1c]" />
        </Link>
        <Link href="/admin/logs" className="fp-card flex items-center justify-between p-4 hover:border-[#1D4ED8] text-xs">
          <div><div className="text-slate-500">System / Audit / OTP Logs</div><div className="mt-1 text-sm font-bold text-[#1D4ED8]">Inspect Logs →</div></div>
          <FileText className="h-6 w-6 text-slate-600" />
        </Link>
      </div>

      <section className="fp-card space-y-3 p-5" aria-label="Operational System Health">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Operational System Health & Integration Status</h2>
            <p className="text-[11px] text-slate-500">Live dependency probes — never reports HEALTHY merely because the process is running.</p>
          </div>
          {sysHealth && (
            <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${badgeClass(sysHealth.overallStatus)}`}>
              OVERALL: {sysHealth.overallStatus}
            </span>
          )}
        </div>
        {!sysHealth ? (
          <div className="text-xs text-slate-500">Running live dependency probes...</div>
        ) : (
          <div className="grid grid-cols-2 gap-3 text-xs lg:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">PostgreSQL</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.postgresql.status)}`}>{sysHealth.dependencies.postgresql.status}</span></div>
              <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">SELECT 1 · {sysHealth.dependencies.postgresql.latencyMs ?? "—"} ms</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">Redis</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.redis.status)}`}>{sysHealth.dependencies.redis.status}</span></div>
              <div className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">PING · {sysHealth.dependencies.redis.latencyMs ?? "—"} ms</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">Traccar Bridge</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.traccar.engineState)}`}>{sysHealth.dependencies.traccar.engineState}</span></div>
              <div className="mt-1 truncate text-[10.5px] text-slate-500" title={sysHealth.dependencies.traccar.detail}>v{sysHealth.dependencies.traccar.version ?? "—"} · {sysHealth.dependencies.traccar.authReady ? "auth ready" : "auth pending"}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">Native TCP Gateway</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.nativeGateway.status)}`}>{sysHealth.dependencies.nativeGateway.status}</span></div>
              <div className="mt-1 font-mono text-[10.5px] text-slate-500">{sysHealth.dependencies.nativeGateway.listeners.map((l) => `${l.protocol}:${l.port}${l.listening ? "✓" : "✗"}`).join(" · ") || "standby"}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">WebSocket /ws/positions</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.websocket.status)}`}>{sysHealth.dependencies.websocket.status}</span></div>
              <div className="mt-1 font-mono text-[10.5px] text-slate-500 tabular-nums">{sysHealth.dependencies.websocket.activeConnections} active · {sysHealth.dependencies.websocket.uniqueTenants} tenant(s)</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
              <div className="flex items-center justify-between"><span className="font-semibold">Telemetry Outbox</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeClass(sysHealth.dependencies.outbox.status)}`}>{sysHealth.dependencies.outbox.status}</span></div>
              <div className="mt-1 font-mono text-[10.5px] text-slate-500 tabular-nums">pend {sysHealth.dependencies.outbox.counts.PENDING ?? 0} · fail {sysHealth.dependencies.outbox.counts.FAILED ?? 0}</div>
            </div>
          </div>
        )}
        {sysHealth && (
          <div className="flex flex-wrap gap-1.5 pt-1 text-[10.5px]">
            {sysHealth.externalProviders.map((p) => (
              <span key={p.name} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-300">
                {p.name}: <strong>{p.mode}</strong>
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="fp-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">Tenant Workspaces</div>
        {isLoading ? (
          <SkeletonTableRows rows={4} />
        ) : tenants.length === 0 ? (
          <div className="p-4"><EmptyState title="No tenant workspaces loaded" description={error ? "Connect the backend API and click Retry." : "No tenant workspaces exist yet."} /></div>
        ) : (
          <div className="overflow-x-auto">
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
                {tenants.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-2.5"><div className="font-semibold">{t.name}</div><div className="font-mono text-[10px] text-slate-400">{t.id} · ABN {t.abn ?? "—"}</div></td>
                    <td className="px-4 py-2.5">{t.region} ({t.currency})</td>
                    <td className="px-4 py-2.5">{t.planCode.replace("PLAN-", "")}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{t.vehicles}</td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">A${t.mrrAud}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${t.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-100 text-red-700"}`}>{t.isActive ? t.billingStatus : "SUSPENDED"}</span></td>
                    <td className="px-4 py-2.5 text-right"><button type="button" onClick={() => void toggleTenant(t.id, !t.isActive)} className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer">{t.isActive ? "Suspend" : "Reactivate"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="fp-card space-y-2 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold">Recent Administrative Activity</h2>
          <Link href="/admin/logs" className="text-xs font-semibold text-[#1D4ED8] hover:underline">View all logs →</Link>
        </div>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-slate-500">No audit entries available yet.</p>
        ) : (
          <div className="max-h-64 space-y-1 overflow-y-auto text-[11px]">
            {auditLogs.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-1.5 dark:bg-[#10213A]">
                <span><strong>{a.action}</strong> · {a.entity} · {a.userEmail ?? "system"} ({a.tenantId})</span>
                <span className="font-mono text-slate-400">{a.at.slice(0, 16).replace("T", " ")}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
