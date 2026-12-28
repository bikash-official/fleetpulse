"use client";

import { useState } from "react";
import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { adminFetchJson } from "@/lib/admin-api";

const LOG_TYPES = [
  { id: "audit", label: "Audit Logs" },
  { id: "login", label: "Login Logs" },
  { id: "device", label: "Device Logs" },
  { id: "mobilizer", label: "Mobilizer Logs" },
  { id: "otp", label: "OTP / MFA Logs" },
  { id: "system", label: "System Outbox Logs" },
] as const;

export default function AdminLogsPage() {
  const [type, setType] = useState<string>("audit");
  const { data, isLoading, error, mutate } = useSWR<{ type: string; total: number; items: Array<Record<string, unknown>> }>(
    `/api/admin/logs?type=${type}`,
    (p: string) => adminFetchJson<{ type: string; total: number; items: Array<Record<string, unknown>> }>(p),
  );

  return (
    <AppShell title="Back Office · Platform Logs" subtitle="OTP/MFA, mobilizer commands, device errors, logins, audit & outbox telemetry logs">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Logs" }]} title="Platform Logs" />
      <div className="flex flex-wrap gap-2 text-xs">
        {LOG_TYPES.map((t) => (
          <button key={t.id} type="button" onClick={() => setType(t.id)} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${type === t.id ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <ErrorState
          title="Unable to load platform logs"
          message={error instanceof Error ? error.message : "Backend API unreachable."}
          onRetry={() => void mutate()}
          supportHref="/admin/tickets"
          supportLabel="Open Support Queue"
        />
      )}

      <div className="fp-card overflow-hidden">
        <div className="border-b px-4 py-2.5 text-xs font-bold dark:border-[#1E3354]">{type.toUpperCase()} ({data?.total ?? 0})</div>
        {isLoading ? (
          <LoadingSkeleton rows={6} columns={3} />
        ) : (data?.items?.length ?? 0) === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No log entries yet"
              description={`No events have been recorded in the ${type} log stream yet.`}
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100 text-[11px] dark:divide-[#1E3354]">
            {data!.items.map((item, idx) => (
              <div key={String(item.id ?? idx)} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0 flex-1 font-mono text-[10.5px] text-slate-700 dark:text-slate-200 truncate">
                  {String(item.action ?? item.commandType ?? item.errorCode ?? item.eventType ?? item.device ?? "EVENT")} ·{" "}
                  {String(item.entity ?? item.imeiMasked ?? item.status ?? item.userEmail ?? item.ip ?? "")}
                  {item.description ? ` — ${String(item.description)}` : ""}
                </div>
                <span className="shrink-0 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                  {String(item.at ?? item.sentAt ?? item.createdAt ?? "").slice(0, 19).replace("T", " ")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
