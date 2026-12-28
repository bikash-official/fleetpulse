"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, ClipboardCheck, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface DvirRow {
  id: string;
  type: string;
  status: string;
  odometerKm: number;
  defects: Array<{ component: string; severity: string; note?: string }> | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  vehicle: { registrationNumber: string; name: string; isImmobilized: boolean };
  driver: { name: string } | null;
}

export default function DvirPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const listRes = useApiResource<DvirRow[]>(`/api/dvir${statusFilter ? `?status=${statusFilter}` : ""}`);
  const summaryRes = useApiResource<{ total: number; pass: number; conditional: number; fail: number; byComponent: Record<string, number> }>("/api/dvir/defects/summary");
  const list = listRes.data ?? [];
  const summary = summaryRes.data;
  const { mutate } = listRes;

  const heatmap = Object.entries(summary?.byComponent ?? {}).map(([component, count]) => ({ component, count }));

  const review = async (id: string, clearImmobilize: boolean) => {
    await fetchWithAuthRetry(`/api/dvir/${id}/review`, DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearImmobilize }),
    });
    await mutate();
  };

  return (
    <AppShell title="DVIR Inspections (AU HVNL Schedule 4)" subtitle="Pre-trip, post-trip, and roadside compliance reports — CRITICAL defects auto-immobilize until reviewed">
      <ResourceStatusBanner resources={[listRes, summaryRes]} />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="fp-card p-5"><div className="text-xs text-slate-500">Total Reports</div><div className="mt-1 text-3xl font-bold tabular-nums">{summary?.total ?? 0}</div></div>
        <div className="fp-card p-5" style={{ borderTop: "3px solid #22c55e" }}><div className="text-xs text-slate-500">Pass</div><div className="mt-1 text-3xl font-bold text-[#15803d] tabular-nums">{summary?.pass ?? 0}</div></div>
        <div className="fp-card p-5" style={{ borderTop: "3px solid #f59e0b" }}><div className="text-xs text-slate-500">Conditional</div><div className="mt-1 text-3xl font-bold text-[#b45309] tabular-nums">{summary?.conditional ?? 0}</div></div>
        <div className="fp-card p-5" style={{ borderTop: "3px solid #ef4444" }}><div className="text-xs text-slate-500">Fail / Locked</div><div className="mt-1 text-3xl font-bold text-[#dc2626] tabular-nums">{summary?.fail ?? 0}</div></div>
      </div>

      {heatmap.length > 0 && (
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Defect Component Heatmap</h2>
          <div className="mt-3 h-44" role="img" aria-label="DVIR defects by component chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={heatmap}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="component" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip content={<GlassChartTooltip unit=" defects" />} />
                <Bar dataKey="count" name="Defects" fill="#dc2626" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      <section className="fp-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold"><ClipboardCheck className="h-4 w-4 text-[#1D4ED8]" /> Inspection Log ({(list ?? []).length})</span>
          <select aria-label="Filter DVIR status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1">
            <option value="">All Statuses</option>
            <option value="PASS">PASS</option>
            <option value="CONDITIONAL">CONDITIONAL</option>
            <option value="FAIL">FAIL</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-700">
              <tr>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">Driver</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Odometer</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Defects</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(list ?? []).slice(0, 40).map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-4 py-2 font-mono font-semibold">{r.vehicle.registrationNumber}</td>
                  <td className="px-4 py-2">{r.driver?.name ?? "Unassigned"}</td>
                  <td className="px-4 py-2">{r.type}</td>
                  <td className="px-4 py-2 tabular-nums">{Math.round(r.odometerKm).toLocaleString()} km</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      r.status === "PASS" ? "bg-emerald-50 text-emerald-800"
                      : r.status === "FAIL" ? "bg-red-100 text-red-800"
                      : "bg-amber-100 text-amber-800"
                    }`}>{r.status}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-600">{(r.defects ?? []).map((d) => `${d.component} (${d.severity})`).join(", ") || "None"}</td>
                  <td className="px-4 py-2 text-right">
                    {r.reviewedAt ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="h-3.5 w-3.5" /> Reviewed</span>
                    ) : (
                      <button type="button" onClick={() => void review(r.id, r.status === "FAIL")} className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer">
                        {r.status === "FAIL" && <ShieldAlert className="h-3 w-3" />}
                        {r.status === "FAIL" ? "Clear & Unlock" : "Mark Reviewed"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
