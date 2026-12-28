"use client";

import useSWR from "swr";
import { useState } from "react";
import { AlertTriangle, Sparkles, Trophy, Volume2, VolumeX } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { isSoundMuted, playSuccessChime, setSoundMuted } from "@/lib/sound-fx";
import { CountUpNumber } from "./CountUpNumber";

interface HealthScoreResponse {
  score: number;
  band: "EXCELLENT" | "GOOD" | "ATTENTION";
  breakdown: {
    availabilityContribution: number;
    alertHealth: number;
    maintenanceHealth: number;
    dvirCompliance: number;
  };
  predictiveAlerts: Array<{ vehicle: string; component: string; message: string; confidence: string }>;
  coachingTips: Array<{ driver: string; tip: string }>;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  return res.ok ? res.json() : null;
};

export function FleetHealthCard() {
  const { data } = useSWR<HealthScoreResponse>("/api/insights/health-score", fetcher, {
    refreshInterval: 60000,
    revalidateOnFocus: false,
  });
  const [muted, setMuted] = useState(() => isSoundMuted());

  if (!data) return null;

  const accent =
    data.band === "EXCELLENT" ? "#047857" : data.band === "GOOD" ? "#1D4ED8" : "#B45309";

  return (
    <section
      aria-label="Fleet Health Score and AI insights"
      className="fp-card grid grid-cols-1 gap-4 p-5 lg:grid-cols-3"
      style={{ borderTopWidth: "3px", borderTopColor: accent }}
    >
      <div className="flex items-center gap-4">
        <div
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-2xl font-extrabold text-white shadow-sm"
          style={{ backgroundColor: accent }}
        >
          <CountUpNumber value={data.score} />
        </div>
        <div>
          <div className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            <Sparkles className="h-3.5 w-3.5 text-[#3B82F6]" /> Fleet Health Score
          </div>
          <div className="text-base font-bold text-slate-900 dark:text-white">{data.band}</div>
          <div className="text-[11px] text-slate-600 dark:text-slate-400">
            Avail {data.breakdown.availabilityContribution}/40 · Alerts {data.breakdown.alertHealth}/25 · DVIR {data.breakdown.dvirCompliance}/15
          </div>
        </div>
      </div>

      <div className="space-y-1 text-xs">
        <div className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" /> Predictive Alert
        </div>
        <p className="text-slate-700 dark:text-slate-300">
          {data.predictiveAlerts[0]?.message ?? "No urgent component wear predicted across the active fleet."}
        </p>
      </div>

      <div className="flex items-start justify-between gap-2 text-xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1 font-bold text-emerald-800 dark:text-emerald-300">
            <Trophy className="h-3.5 w-3.5" /> Driver Coaching Tip
          </div>
          <p className="text-slate-700 dark:text-slate-300">
            {data.coachingTips[0]?.tip ?? "Keep coaching drivers on smooth braking and idle reduction."}
          </p>
        </div>
        <button
          type="button"
          aria-label={muted ? "Unmute FleetPulse sounds" : "Mute FleetPulse sounds"}
          onClick={() => {
            const next = !muted;
            setMuted(next);
            setSoundMuted(next);
            if (!next) playSuccessChime();
          }}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer dark:border-[#1E3354] dark:text-slate-300"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
      </div>
    </section>
  );
}
