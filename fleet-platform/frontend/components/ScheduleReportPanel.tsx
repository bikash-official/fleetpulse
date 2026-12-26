"use client";

import useSWR from "swr";
import { useState } from "react";
import { CalendarClock, Play, Plus, Trash2 } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface ScheduleRow {
  id: string;
  name: string;
  category: string;
  reportType: string;
  cron: string;
  nextRunLabel?: string;
  recipients: string[];
  format: string;
  lastRunAt: string | null;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.ok ? res.json() : [];
};

export function ScheduleReportPanel() {
  const { data: schedules = [], mutate } = useSWR<ScheduleRow[]>("/api/reports/schedules", fetcher);
  const [name, setName] = useState("Daily Executive Fleet Summary");
  const [reportType, setReportType] = useState("total-activity");
  const [frequency, setFrequency] = useState<"daily" | "weekly" | "monthly">("daily");
  const [time, setTime] = useState("07:00");
  const [recipients, setRecipients] = useState("ops@fleetpulse.com.au");
  const [format, setFormat] = useState<"pdf" | "xlsx" | "csv">("pdf");
  const [msg, setMsg] = useState<string | null>(null);

  const buildCron = () => {
    const [hh, mm] = time.split(":");
    if (frequency === "weekly") return `${Number(mm)} ${Number(hh)} * * 1`;
    if (frequency === "monthly") return `${Number(mm)} ${Number(hh)} 1 * *`;
    return `${Number(mm)} ${Number(hh)} * * *`;
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/reports/schedule`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name,
        category: "activity",
        reportType,
        cron: buildCron(),
        recipients: recipients.split(",").map((s) => s.trim()).filter(Boolean),
        format,
      }),
    });
    if (res.ok) {
      setMsg(`Scheduled "${name}" (${buildCron()}).`);
      await mutate();
    }
  };

  const runNow = async (id: string, title: string) => {
    const res = await fetch(`${API_BASE_URL}/api/reports/schedules/${id}/run`, {
      method: "POST",
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const data = await res.json();
      setMsg(`Sent "${title}" (${data.rowCount} rows) — attachment ${data.attachmentName} (${data.attachmentBytes} B)`);
      await mutate();
    }
  };

  const remove = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/reports/schedules/${id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    await mutate();
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <CalendarClock className="h-4 w-4 text-[#1D4ED8]" /> Schedule Report Delivery (BullMQ Cron)
        </div>
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
          Shifts: Morning 06–14 · Evening 14–22 · Night 22–06
        </span>
      </div>
      {msg && <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{msg}</div>}
      <form onSubmit={create} className="grid grid-cols-1 gap-2 sm:grid-cols-6 text-xs">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Schedule name" className="rounded-lg border border-slate-200 px-2.5 py-1.5 sm:col-span-2" />
        <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5">
          <option value="total-activity">Total Activity</option>
          <option value="fuel-shift-economy">Fuel Shift Economy</option>
          <option value="perfection-score">Perfection Score</option>
          <option value="live-metrics">Live Metrics</option>
          <option value="load-weight">Load Status</option>
        </select>
        <select value={frequency} onChange={(e) => setFrequency(e.target.value as "daily" | "weekly" | "monthly")} className="rounded-lg border border-slate-200 px-2.5 py-1.5">
          <option value="daily">Daily</option>
          <option value="weekly">Weekly (Mon)</option>
          <option value="monthly">Monthly (1st)</option>
        </select>
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5" />
        <select value={format} onChange={(e) => setFormat(e.target.value as "pdf" | "xlsx" | "csv")} className="rounded-lg border border-slate-200 px-2.5 py-1.5">
          <option value="pdf">PDF</option>
          <option value="xlsx">XLSX</option>
          <option value="csv">CSV</option>
        </select>
        <input required value={recipients} onChange={(e) => setRecipients(e.target.value)} placeholder="Emails (comma-separated)" className="rounded-lg border border-slate-200 px-2.5 py-1.5 sm:col-span-4" />
        <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white sm:col-span-2 cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Schedule
        </button>
      </form>
      <div className="overflow-x-auto text-xs">
        <table className="w-full text-left">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Report</th>
              <th className="px-3 py-2">Next Run</th>
              <th className="px-3 py-2">Format</th>
              <th className="px-3 py-2">Recipients</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {schedules.length === 0 ? (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">No scheduled reports configured yet.</td></tr>
            ) : schedules.map((s) => (
              <tr key={s.id}>
                <td className="px-3 py-2 font-semibold">{s.name}</td>
                <td className="px-3 py-2 font-mono">{s.reportType}</td>
                <td className="px-3 py-2 text-slate-600">{s.nextRunLabel ?? s.cron}</td>
                <td className="px-3 py-2 uppercase">{s.format}</td>
                <td className="px-3 py-2 text-slate-500">{s.recipients.join(", ")}</td>
                <td className="px-3 py-2 text-right space-x-1 whitespace-nowrap">
                  <button type="button" onClick={() => void runNow(s.id, s.name)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white cursor-pointer">
                    <Play className="h-3 w-3" /> Force Run
                  </button>
                  <button type="button" onClick={() => void remove(s.id)} className="inline-flex items-center rounded border border-rose-200 px-2 py-1 text-[10px] text-rose-600 cursor-pointer">
                    <Trash2 className="h-3 w-3" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
