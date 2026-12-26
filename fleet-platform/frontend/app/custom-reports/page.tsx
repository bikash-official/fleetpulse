"use client";

import useSWR from "swr";
import { useState } from "react";
import { LayoutTemplate, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface TemplateRow {
  id: string;
  name: string;
  type: string;
  widgetsJson: Array<{ id: string; type: string; source: string; title: string }>;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.ok ? res.json() : [];
};

export default function CustomReportsPage() {
  const { data: templates = [], mutate } = useSWR<TemplateRow[]>("/api/custom-reports", fetcher);
  const [name, setName] = useState("");
  const [widgets, setWidgets] = useState<Array<{ id: string; type: string; source: string; title: string }>>([
    { id: "w1", type: "KPI", source: "availability", title: "Fleet Availability %" },
  ]);

  const addWidget = (type: string, source: string, title: string) => {
    setWidgets((prev) => [...prev, { id: `w${Date.now()}`, type, source, title }]);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/custom-reports`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name, widgetsJson: widgets }),
    });
    setName("");
    await mutate();
  };

  const remove = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/custom-reports/${id}`, { method: "DELETE", headers: getAuthHeaders() });
    await mutate();
  };

  return (
    <AppShell title="Custom Report Builder (No-Code)" subtitle="Compose reusable KPI, table, and chart templates rendered from live FleetPulse datasets">
      <form onSubmit={save} className="fp-card space-y-3 p-5 text-xs">
        <div className="flex flex-wrap gap-2">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="New template name..." className="flex-1 min-w-56 rounded-lg border border-slate-200 px-3 py-1.5" />
          <button type="button" onClick={() => addWidget("TABLE", "total-activity", "Activity Table")} className="rounded-lg border px-2.5 py-1.5 font-semibold cursor-pointer">+ Table</button>
          <button type="button" onClick={() => addWidget("CHART", "fuel-shift-economy", "Fuel Shift Chart")} className="rounded-lg border px-2.5 py-1.5 font-semibold cursor-pointer">+ Chart</button>
          <button type="button" onClick={() => addWidget("KPI", "alerts", "Alerts Counter")} className="rounded-lg border px-2.5 py-1.5 font-semibold cursor-pointer">+ KPI</button>
          <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-bold text-white cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Save Template
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {widgets.map((w) => (
            <span key={w.id} className="rounded bg-blue-50 px-2 py-1 font-mono text-[11px] text-blue-900">[{w.type}] {w.title}</span>
          ))}
        </div>
      </form>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {templates.map((t) => (
          <div key={t.id} className="fp-card p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm flex items-center gap-1.5"><LayoutTemplate className="h-4 w-4 text-[#1D4ED8]" /> {t.name}</span>
              <button type="button" aria-label={`Delete ${t.name}`} onClick={() => void remove(t.id)} className="text-rose-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            <div className="space-y-1.5">
              {(t.widgetsJson ?? []).map((w) => (
                <div key={w.id} className="rounded-lg bg-slate-50 px-3 py-2 flex justify-between">
                  <span className="font-semibold">{w.title}</span>
                  <span className="font-mono text-[10px] text-slate-500">{w.type} · {w.source}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
