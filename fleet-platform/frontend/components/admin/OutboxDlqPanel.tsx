"use client";

import { useState } from "react";
import useSWR from "swr";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { adminFetchJson } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { formatAuDateTime } from "@/lib/au-locale";

interface DlqItem {
  id: string;
  tenantId: string;
  eventType: string;
  dedupeKey: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  processedAt: string | null;
}

interface DlqResponse {
  page: number;
  pageSize: number;
  total: number;
  counts: { PENDING: number; PROCESSED: number; FAILED: number };
  maxAttempts: number;
  items: DlqItem[];
}

export function OutboxDlqPanel() {
  const [statusFilter, setStatusFilter] = useState<"FAILED" | "PENDING" | "PROCESSED" | "ALL">("FAILED");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading, error, mutate } = useSWR<DlqResponse>(
    `/api/gateway/outbox/dlq?status=${statusFilter}&page=1&pageSize=30`,
    (p: string) => adminFetchJson<DlqResponse>(p),
  );

  const replayOne = async (id: string) => {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await fetchWithAuthRetry(`/api/gateway/outbox/${encodeURIComponent(id)}/replay`, DEFAULT_TENANT_ID, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`Replay failed (HTTP ${res.status})`);
      setMsg(`Re-queued event ${id.slice(0, 10)}… for processing.`);
      await mutate();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Replay failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-[#1E3354] dark:bg-[#0B1E3B]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-500" aria-hidden="true" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Telemetry Outbox &amp; Dead Letter Queue (DLQ)</h3>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <select
            aria-label="Filter outbox status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="rounded-lg border px-2.5 py-1 dark:border-[#1E3354] dark:bg-[#071222]"
          >
            <option value="FAILED">Failed / DLQ ({data?.counts.FAILED ?? 0})</option>
            <option value="PENDING">Pending ({data?.counts.PENDING ?? 0})</option>
            <option value="PROCESSED">Processed ({data?.counts.PROCESSED ?? 0})</option>
            <option value="ALL">All Events</option>
          </select>
          <button type="button" onClick={() => void mutate()} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-semibold cursor-pointer dark:border-[#1E3354]">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {msg && (
        <div role="status" className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-100">
          {msg}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          Failed to load DLQ: {error.message}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-slate-50 text-[10px] font-bold uppercase text-slate-600 dark:bg-[#071222] dark:text-slate-300">
            <tr>
              <th className="px-2.5 py-2">Status</th>
              <th className="px-2.5 py-2">Event</th>
              <th className="px-2.5 py-2">Attempts</th>
              <th className="px-2.5 py-2">Created (Sydney)</th>
              <th className="px-2.5 py-2">Last Error</th>
              <th className="px-2.5 py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#1E3354]">
            {isLoading ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Loading outbox events...</td></tr>
            ) : (data?.items ?? []).length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">No events in this queue state.</td></tr>
            ) : (
              (data?.items ?? []).map((evt) => (
                <tr key={evt.id}>
                  <td className="px-2.5 py-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      evt.status === "FAILED"
                        ? "bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-200"
                        : evt.status === "PROCESSED"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
                    }`}>
                      {evt.status}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5 font-mono text-[10.5px]">{evt.eventType}</td>
                  <td className="px-2.5 py-1.5">{evt.attempts}/{data?.maxAttempts ?? 5}</td>
                  <td className="px-2.5 py-1.5 whitespace-nowrap">{formatAuDateTime(evt.createdAt)}</td>
                  <td className="max-w-md truncate px-2.5 py-1.5 font-mono text-[10px] text-red-700 dark:text-red-300" title={evt.lastError ?? ""}>
                    {evt.lastError ?? "—"}
                  </td>
                  <td className="px-2.5 py-1.5 text-right">
                    {evt.status === "FAILED" && (
                      <button
                        type="button"
                        disabled={busyId === evt.id}
                        onClick={() => void replayOne(evt.id)}
                        className="inline-flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-900 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-3 w-3" /> Replay
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
