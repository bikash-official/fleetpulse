"use client";

import { useMemo, useState } from "react";
import { LifeBuoy, Plus, Search, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface TicketRow {
  id: string;
  code: string;
  subject: string;
  description: string | null;
  source: string;
  priority: string;
  status: string;
  assignee: string | null;
}

export default function CrmPage() {
  const statsRes = useApiResource<{ open: number; closed: number; total: number; bySource?: { WEB?: number; EMAIL?: number; MOBILE?: number } }>("/api/crm/stats");
  const ticketsRes = useApiResource<TicketRow[]>("/api/crm/tickets");
  const stats = statsRes.data;
  const tickets = useMemo(() => (Array.isArray(ticketsRes.data) ? ticketsRes.data : []), [ticketsRes.data]);
  const mutateStats = statsRes.mutate;
  const mutateTickets = ticketsRes.mutate;
  const [statusTab, setStatusTab] = useState<"OPEN" | "CLOSED" | "TOTAL">("CLOSED");
  const [search, setSearch] = useState("");
  const [myOnly, setMyOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ subject: "", description: "", source: "WEB", priority: "MEDIUM", assignee: "Marcus Reid" });
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusTab !== "TOTAL" && t.status !== statusTab) return false;
      if (myOnly && t.assignee !== "Marcus Reid") return false;
      if (!q) return true;
      return t.subject.toLowerCase().includes(q) || t.code.toLowerCase().includes(q) || (t.assignee ?? "").toLowerCase().includes(q);
    });
  }, [tickets, statusTab, search, myOnly]);

  const createTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const res = await fetchWithAuthRetry("/api/crm/tickets", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      setActionError(`Failed to create ticket (HTTP ${res.status}).`);
      return;
    }
    setForm({ subject: "", description: "", source: "WEB", priority: "MEDIUM", assignee: "Marcus Reid" });
    setModalOpen(false);
    await Promise.all([mutateStats(), mutateTickets()]);
  };

  const toggleStatus = async (id: string, current: string) => {
    setActionError(null);
    const res = await fetchWithAuthRetry(`/api/crm/tickets/${id}`, DEFAULT_TENANT_ID, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: current === "CLOSED" ? "OPEN" : "CLOSED" }),
    });
    if (!res.ok) {
      setActionError(`Failed to update ticket status (HTTP ${res.status}).`);
      return;
    }
    await Promise.all([mutateStats(), mutateTickets()]);
  };

  return (
    <AppShell
      title="CRM Support Tickets"
      subtitle="Executive service desk (WEB / EMAIL / MOBILE intake)"
      actions={
        <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Ticket
        </button>
      }
    >
      <ResourceStatusBanner resources={[statsRes, ticketsRes]} title="CRM support queue unavailable" />
      {actionError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">{actionError}</div>}
      {/* Tabs Open / Close / Total (0 / 94 / 94) + Search + My Tickets */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {[
            { id: "OPEN", label: "Open", count: stats?.open ?? 0, color: "#ef4444" },
            { id: "CLOSED", label: "Close", count: stats?.closed ?? 0, color: "#22c55e" },
            { id: "TOTAL", label: "Total", count: stats?.total ?? 0, color: "#0B1E3B" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setStatusTab(t.id as typeof statusTab)}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold cursor-pointer ${
                statusTab === t.id ? "border-[#0B1E3B] bg-[#0B1E3B] text-white" : "border-slate-200 bg-white text-slate-700 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200"
              }`}
            >
              <span>{t.label}</span>
              <span className="rounded-full px-2 py-0.5 text-[11px] tabular-nums" style={{ backgroundColor: statusTab === t.id ? "rgba(255,255,255,0.2)" : t.color, color: "#FFFFFF" }}>
                {t.count}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tickets..." className="rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 dark:border-[#1E3354] dark:bg-[#10213A]" />
          </div>
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium dark:border-[#1E3354] dark:bg-[#10213A]">
            <input type="checkbox" checked={myOnly} onChange={(e) => setMyOnly(e.target.checked)} className="accent-[#1D4ED8]" />
            My Tickets
          </label>
        </div>
      </div>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
          <span className="inline-flex items-center gap-2"><LifeBuoy className="h-4 w-4 text-[#1D4ED8]" /> Support Queue ({filtered.length})</span>
          <span className="text-[11px] font-normal text-slate-500">WEB: {stats?.bySource?.WEB ?? 0} · EMAIL: {stats?.bySource?.EMAIL ?? 0} · MOBILE: {stats?.bySource?.MOBILE ?? 0}</span>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
            <tr>
              <th className="px-4 py-2.5">Code</th>
              <th className="px-4 py-2.5">Subject</th>
              <th className="px-4 py-2.5">Source</th>
              <th className="px-4 py-2.5">Priority</th>
              <th className="px-4 py-2.5">Assignee</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
            {filtered.length === 0 ? (
              <tr><td colSpan={7} className="p-4"><EmptyState title="No tickets in this queue" description="Adjust filters or create a support ticket above." actionLabel="Add Ticket" onAction={() => setModalOpen(true)} /></td></tr>
            ) : filtered.slice(0, 60).map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2 font-mono font-semibold">{t.code}</td>
                <td className="px-4 py-2">{t.subject}</td>
                <td className="px-4 py-2">{t.source}</td>
                <td className="px-4 py-2">{t.priority}</td>
                <td className="px-4 py-2 text-slate-500">{t.assignee ?? "—"}</td>
                <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${t.status === "CLOSED" ? "bg-emerald-50 text-emerald-700" : "bg-red-100 text-red-700"}`}>{t.status}</span></td>
                <td className="px-4 py-2 text-right">
                  <button type="button" onClick={() => void toggleStatus(t.id, t.status)} className="text-[#1D4ED8] hover:underline cursor-pointer">
                    {t.status === "CLOSED" ? "Reopen" : "Close"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form onSubmit={createTicket} className="w-full max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Add Support Ticket</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input required placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
            <textarea rows={3} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="WEB">WEB</option><option value="EMAIL">EMAIL</option><option value="MOBILE">MOBILE</option>
              </select>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="HIGH">HIGH</option><option value="MEDIUM">MEDIUM</option><option value="LOW">LOW</option>
              </select>
              <input placeholder="Assignee" value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })} className="rounded-lg border border-slate-200 px-2 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer">Create Ticket</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
