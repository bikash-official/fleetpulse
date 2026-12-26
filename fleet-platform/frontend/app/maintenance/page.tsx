"use client";

import useSWR from "swr";
import { CalendarPlus, Cpu, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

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

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.ok ? res.json() : [];
};

export default function MaintenancePage() {
  const { data: preds = [], mutate } = useSWR<PredRow[]>("/api/maintenance/predictions", fetcher);

  const schedule = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/maintenance/predictions/${id}/schedule`, { method: "POST", headers: getAuthHeaders() });
    await mutate();
  };

  return (
    <AppShell title="AI Predictive Maintenance" subtitle="Heuristic-v1 risk scoring from odometer, service intervals, and fault codes (ML v2 requires 12+ mo failure history)">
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
    </AppShell>
  );
}
