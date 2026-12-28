"use client";

import { useState } from "react";
import { AlertTriangle, Check, ClipboardCheck, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

export default function ELogPage() {
  const cyclesRes = useApiResource<{ cycles?: Array<{ window: string; driveHours: number; workHours: number; restHours: number; violations: number; maxDriveLimit: number }> }>("/api/elog/cycles");
  const entriesRes = useApiResource<Array<{ id: string; date: string; driveHours: number; workHours: number; restHours: number; status: string; driver: { name: string }; geofence?: { name: string } | null }>>("/api/elog/entries");
  const vioRes = useApiResource<Array<{ id: string; type: string; severity: string; description: string; at: string; driver: { name: string } }>>("/api/elog/violations");
  const unlocksRes = useApiResource<Array<{ id: string; code: string; reason: string; status: string; approvedBy: string | null; driver: { name: string } }>>("/api/elog/unlock-requests");
  const driversRes = useApiResource<Array<{ id: string; name: string }>>("/api/settings/drivers");
  const cycles = cyclesRes.data;
  const entries = Array.isArray(entriesRes.data) ? entriesRes.data : [];
  const violations = Array.isArray(vioRes.data) ? vioRes.data : [];
  const unlocks = Array.isArray(unlocksRes.data) ? unlocksRes.data : [];
  const drivers = Array.isArray(driversRes.data) ? driversRes.data : [];
  const mutateEntries = entriesRes.mutate;
  const mutateVio = vioRes.mutate;
  const mutateUnlocks = unlocksRes.mutate;
  const [form, setForm] = useState({ driverId: "", date: "2026-12-20", driveHours: "10.5", workHours: "12.0", restHours: "10.0" });
  const [msg, setMsg] = useState<string | null>(null);

  const submitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetchWithAuthRetry("/api/elog/entries", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        driverId: form.driverId || drivers[0]?.id,
        date: form.date,
        driveHours: Number(form.driveHours),
        workHours: Number(form.workHours),
        restHours: Number(form.restHours),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setMsg(data.violationsCreated > 0 ? `Entry logged — ${data.violationsCreated} NHVR fatigue violation(s) auto-created!` : "Compliant NHVR shift logged.");
      await Promise.all([mutateEntries(), mutateVio()]);
    }
  };

  const reviewUnlock = async (id: string, status: "APPROVED" | "REJECTED") => {
    await fetchWithAuthRetry(`/api/elog/unlock-requests/${id}`, DEFAULT_TENANT_ID, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await mutateUnlocks();
  };

  return (
    <AppShell title="NHVR E-Log & Fatigue Compliance" subtitle="Australian standard hours: max 12h drive / 14h work / min 8h continuous rest">
      <ResourceStatusBanner resources={[cyclesRes, entriesRes, vioRes, unlocksRes, driversRes]} />
      {/* 24h / 7d / 28d Cycles */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {(cycles?.cycles ?? []).map((c: { window: string; driveHours: number; workHours: number; restHours: number; violations: number; maxDriveLimit: number }) => (
          <div key={c.window} className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: c.violations > 0 ? "#ef4444" : "#22c55e" }}>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{c.window} Fatigue Cycle</span>
              <span className={c.violations > 0 ? "text-[#ef4444]" : "text-[#22c55e]"}>{c.violations} violations</span>
            </div>
            <div className="mt-2 text-3xl font-bold tabular-nums">{c.driveHours}h <span className="text-sm font-normal text-slate-400">drive</span></div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">Work: {c.workHours}h · Rest: {c.restHours}h · Cap {c.maxDriveLimit}h</div>
          </div>
        ))}
      </div>

      {/* Add Entry Form */}
      <form onSubmit={submitEntry} className="fp-card grid grid-cols-1 gap-2.5 p-4 text-xs sm:grid-cols-6">
        <select value={form.driverId || drivers[0]?.id || ""} onChange={(e) => setForm({ ...form, driverId: e.target.value })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input type="number" step="0.1" placeholder="Drive hrs" value={form.driveHours} onChange={(e) => setForm({ ...form, driveHours: e.target.value })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input type="number" step="0.1" placeholder="Work hrs" value={form.workHours} onChange={(e) => setForm({ ...form, workHours: e.target.value })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input type="number" step="0.1" placeholder="Rest hrs" value={form.restHours} onChange={(e) => setForm({ ...form, restHours: e.target.value })} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <button type="submit" className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer">Log NHVR Shift</button>
      </form>
      {msg && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900">{msg}</div>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="fp-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-[#ef4444]">
            <AlertTriangle className="h-4 w-4" /> NHVR Violations ({violations.length})
          </h2>
          <div className="space-y-2 text-xs">
            {violations.map((v) => (
              <div key={v.id} className="rounded-lg border border-red-200 bg-red-50/70 p-3 dark:border-red-900/50 dark:bg-red-950/30">
                <div className="flex justify-between font-semibold text-red-900 dark:text-red-200">
                  <span>{v.driver.name} — {v.type}</span>
                  <span>{v.at.slice(0, 10)}</span>
                </div>
                <p className="mt-0.5 text-red-700 dark:text-red-300">{v.description}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="fp-card p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ClipboardCheck className="h-4 w-4 text-[#1D4ED8]" /> Log Unlock Requests ({unlocks.length})
          </h2>
          <div className="space-y-2 text-xs">
            {unlocks.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 dark:border-[#1E3354]">
                <div>
                  <div className="font-semibold">{u.driver.name} <span className="font-mono text-[10px] text-slate-400">({u.code})</span></div>
                  <div className="text-slate-500">{u.reason}</div>
                </div>
                {u.status === "PENDING" ? (
                  <div className="flex gap-1">
                    <button type="button" onClick={() => void reviewUnlock(u.id, "APPROVED")} className="rounded bg-[#22c55e] p-1.5 text-white cursor-pointer" title="Approve"><Check className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => void reviewUnlock(u.id, "REJECTED")} className="rounded bg-[#ef4444] p-1.5 text-white cursor-pointer" title="Reject"><X className="h-3.5 w-3.5" /></button>
                  </div>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold dark:bg-[#10213A]">{u.status}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="fp-card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">Work Diary Entries ({entries.length})</div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
            <tr>
              <th className="px-4 py-2">Date</th>
              <th className="px-4 py-2">Driver</th>
              <th className="px-4 py-2">Hub Geofence</th>
              <th className="px-4 py-2 text-right">Drive</th>
              <th className="px-4 py-2 text-right">Work</th>
              <th className="px-4 py-2 text-right">Rest</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2 font-mono">{e.date.slice(0, 10)}</td>
                <td className="px-4 py-2 font-semibold">{e.driver.name}</td>
                <td className="px-4 py-2 text-slate-500">{e.geofence?.name ?? "—"}</td>
                <td className="px-4 py-2 text-right tabular-nums">{e.driveHours}h</td>
                <td className="px-4 py-2 text-right tabular-nums">{e.workHours}h</td>
                <td className="px-4 py-2 text-right tabular-nums">{e.restHours}h</td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${e.status === "VIOLATION" ? "bg-red-100 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{e.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}
