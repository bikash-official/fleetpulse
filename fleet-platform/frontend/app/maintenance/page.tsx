"use client";

import { CalendarPlus, Cpu, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface ScheduleRow {
  id: string;
  serviceType: string;
  intervalKm: number | null;
  nextServiceAt: string | null;
  nextServiceKm: number | null;
  status: string;
  vehicle: { registrationNumber: string; odometerKm: number };
}

interface RecordRow {
  id: string;
  serviceType: string;
  costAud: number;
  odometerKm: number | null;
  servicedAt: string;
  notes: string | null;
  vehicle: { registrationNumber: string };
  technician: { name: string } | null;
}

interface PredRow {
  id: string;
  component: string;
  predictedFailureDate: string;
  confidence: string;
  score: number;
  modelVersion: string;
  status: string;
  vehicle: { registrationNumber: string; odometerKm: number };
}

export default function MaintenancePage() {
  const predsRes = useApiResource<PredRow[]>("/api/maintenance/predictions");
  const schedulesRes = useApiResource<ScheduleRow[]>("/api/operations/maintenance/schedules");
  const recordsRes = useApiResource<RecordRow[]>("/api/operations/maintenance/records");
  const preds = predsRes.data ?? [];
  const schedules = schedulesRes.data ?? [];
  const records = recordsRes.data ?? [];
  const { mutate } = predsRes;

  const schedule = async (id: string) => {
    await fetchWithAuthRetry(`/api/maintenance/predictions/${id}/schedule`, DEFAULT_TENANT_ID, { method: "POST" });
    await mutate();
  };

  return (
    <AppShell title="AI Predictive Maintenance" subtitle="Heuristic-v1 risk scoring from odometer, service intervals, and fault codes (ML v2 requires 12+ mo failure history)">
      <ResourceStatusBanner resources={[predsRes, schedulesRes, recordsRes]} />
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
        <strong>Model Transparency:</strong> Predictions below use <code>heuristic-v1</code> rules. Real ML survival modeling activates after 12+ months of historical repair telemetry.
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {preds.map((p) => (
          <div key={p.id} className="fp-card p-5 space-y-2 text-xs" style={{ borderTop: `3px solid ${p.confidence === "HIGH" ? "#dc2626" : "#f59e0b"}` }}>
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-[#0B1E3B]">{p.vehicle.registrationNumber}</span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.confidence === "HIGH" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{p.confidence}</span>
            </div>
            <div className="text-sm font-bold flex items-center gap-1.5"><Wrench className="h-4 w-4 text-[#1D4ED8]" /> {p.component}</div>
            <div className="text-slate-600">Predicted failure: <strong>{p.predictedFailureDate.slice(0, 10)}</strong></div>
            <div className="text-slate-500 flex items-center gap-1"><Cpu className="h-3 w-3" /> Score: {Math.round(p.score * 100)}% · {p.modelVersion}</div>
            {p.status === "SCHEDULED" ? (
              <div className="pt-1 font-bold text-emerald-700">Service Scheduled</div>
            ) : (
              <button type="button" onClick={() => void schedule(p.id)} className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] py-1.5 font-bold text-white cursor-pointer">
                <CalendarPlus className="h-3.5 w-3.5" /> Schedule Service
              </button>
            )}
          </div>
        ))}
      </div>

      <DataTable
        title="Upcoming Service Schedules (Phase 4)"
        loading={schedulesRes.isLoading}
        error={schedulesRes.errorMessage}
        onRetry={() => void schedulesRes.retry()}
        rows={schedules}
        columns={[
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-mono font-semibold">{r.vehicle.registrationNumber}</span> },
          { key: "type", header: "Service Type", render: (r) => r.serviceType },
          { key: "next", header: "Next Due Date", render: (r) => r.nextServiceAt ? r.nextServiceAt.slice(0, 10) : "—" },
          { key: "km", header: "Next Due Km", align: "right", render: (r) => r.nextServiceKm ? `${Math.round(r.nextServiceKm).toLocaleString()} km` : "—" },
          { key: "st", header: "Status", render: (r) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.status === "OVERDUE" ? "bg-red-100 text-red-700" : r.status === "DUE_SOON" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{r.status}</span> },
        ]}
      />

      <DataTable
        title="Service Record History & Cost Tracking"
        loading={recordsRes.isLoading}
        error={recordsRes.errorMessage}
        onRetry={() => void recordsRes.retry()}
        rows={records}
        columns={[
          { key: "d", header: "Date", render: (r) => <span className="font-mono text-[11px]">{r.servicedAt.slice(0, 10)}</span> },
          { key: "veh", header: "Vehicle", render: (r) => <span className="font-mono font-semibold">{r.vehicle.registrationNumber}</span> },
          { key: "type", header: "Service", render: (r) => r.serviceType },
          { key: "tech", header: "Technician", render: (r) => r.technician?.name ?? "—" },
          { key: "cost", header: "Cost (A$)", align: "right", render: (r) => <span className="font-bold tabular-nums">A${r.costAud.toFixed(2)}</span> },
          { key: "notes", header: "Notes", render: (r) => r.notes ?? "—" },
        ]}
      />
    </AppShell>
  );
}
