"use client";

import { useState } from "react";
import useSWR from "swr";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CheckCircle2, Film, ShieldAlert, Video } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface VideoEventRow {
  id: string;
  type: string;
  startAt: string;
  aiConfidence: number;
  reviewedAt: string | null;
  coachingAssigned: boolean;
  videoUrl: string | null;
  dashcam: { serial: string; type: string; vehicle: { registrationNumber: string } };
}

interface AnalyticsRes {
  dashcams: number;
  totalEvents: number;
  reviewedCount: number;
  avgConfidencePct: number;
  coachingPending: number;
  coachingAcknowledged: number;
  coachingDisputed: number;
  byType: Array<{ type: string; count: number }>;
  topDrivers: Array<{ driver: string; count: number }>;
  engineNote: string;
}

export default function VideoTelematicsPage() {
  const [typeFilter, setTypeFilter] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const { data: analytics, mutate: mutateA } = useSWR<AnalyticsRes>("/api/video/analytics", fuelFetchJson);
  const { data: eventsRes, isLoading, error, mutate } = useSWR<{ events: VideoEventRow[] }>(
    `/api/video/events?pageSize=30${typeFilter ? `&type=${typeFilter}` : ""}`,
    fuelFetchJson,
  );
  const { data: coaching = [], mutate: mutateC } = useSWR<Array<{ id: string; status: string; managerNotes: string; driver: { name: string }; videoEvent: { type: string } | null }>>(
    "/api/video/coaching",
    fuelFetchJson,
  );

  const review = async (id: string, assignCoaching: boolean) => {
    await fuelFetchJson(`/api/video/events/${id}/review`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignCoaching }),
    });
    setMsg(assignCoaching ? "Event reviewed & coaching session assigned." : "Event marked reviewed.");
    await Promise.all([mutate(), mutateA(), mutateC()]);
  };

  return (
    <AppShell title="AI Video Telematics" subtitle="Dashcam events, AI safety detection, manager review & driver coaching queue">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "AI Video Telematics" }]}
        title="AI Video Telematics"
        badge="High Impact"
        description="Review harsh brake, collision, drowsiness, phone use, seatbelt & smoking clips with signed streaming URLs and coaching workflow."
      />

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
        <strong>Inference Transparency:</strong> {analytics?.engineNote ?? "v1 uses local heuristic / vendor webhook ingestion; NVIDIA Jetson edge AI or paid vendor APIs recommended in production."}
      </div>

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">{msg}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Active Dashcams", value: analytics?.dashcams ?? 0, accent: "#0B1E3B", icon: Video },
          { label: "Video Events", value: analytics?.totalEvents ?? 0, subtext: `${analytics?.reviewedCount ?? 0} reviewed`, accent: "#1D4ED8", icon: Film },
          { label: "Avg AI Confidence", value: `${analytics?.avgConfidencePct ?? 0}%`, accent: "#22c55e" },
          { label: "Coaching Pending", value: analytics?.coachingPending ?? 0, subtext: `${analytics?.coachingAcknowledged ?? 0} ack · ${analytics?.coachingDisputed ?? 0} disputed`, accent: "#f59e0b", icon: ShieldAlert },
        ]}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Events by Safety Type</h2>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.byType ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="type" tick={{ fontSize: 9 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip />} />
                <Bar dataKey="count" name="Events" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="fp-card p-5 space-y-2">
          <h2 className="text-sm font-semibold">Coaching Queue ({coaching.length})</h2>
          <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {coaching.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-[#10213A]">
                <div><strong>{c.driver.name}</strong> · {c.videoEvent?.type ?? "SAFETY"}<div className="text-[10px] text-slate-500">{c.managerNotes}</div></div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${c.status === "ACKNOWLEDGED" ? "bg-emerald-100 text-emerald-800" : c.status === "DISPUTED" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{c.status}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap gap-1.5 text-xs">
        {["", "HARSH_BRAKE", "COLLISION", "DROWSINESS", "PHONE_USE", "SEATBELT", "SMOKING"].map((t) => (
          <button key={t || "ALL"} type="button" onClick={() => setTypeFilter(t)} className={`rounded-lg px-3 py-1 font-semibold cursor-pointer ${typeFilter === t ? "bg-[#0B1E3B] text-white" : "border bg-white dark:bg-[#0F1E35]"}`}>{t || "All"}</button>
        ))}
      </div>

      <DataTable
        title="AI Video Events"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={eventsRes?.events ?? []}
        columns={[
          { key: "at", header: "Timestamp", render: (r) => <span className="font-mono text-[11px]">{r.startAt.slice(0, 16).replace("T", " ")}</span> },
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-mono font-semibold">{r.dashcam.vehicle.registrationNumber}</span> },
          { key: "type", header: "Event Type", render: (r) => <span className="font-semibold text-[#1D4ED8]">{r.type}</span> },
          { key: "conf", header: "AI Conf.", align: "right", render: (r) => `${Math.round(r.aiConfidence * 100)}%` },
          { key: "rev", header: "Status", render: (r) => r.reviewedAt ? <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="h-3 w-3" /> Reviewed</span> : "Pending" },
          {
            key: "act",
            header: "Actions",
            align: "right",
            render: (r) => (
              <div className="inline-flex gap-1">
                <button type="button" onClick={() => void review(r.id, false)} className="rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer">Mark OK</button>
                <button type="button" onClick={() => void review(r.id, true)} className="rounded bg-[#0B1E3B] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Coach</button>
              </div>
            ),
          },
        ]}
      />
    </AppShell>
  );
}
