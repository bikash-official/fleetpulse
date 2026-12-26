"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Rocket, X } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

const STEPS = [
  "Company Info & ABN (mod-89)",
  "Add First Vehicle",
  "Bind First GPS Device (FMB920 / JM-LL01)",
  "Create First Alert Rule",
  "Invite Dispatch Team",
];

export function OnboardingWizard() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("fleetpulse_onboarding_dismissed") === "1") return;
    } catch { /* ignore */ }
    fetch(`${API_BASE_URL}/api/onboarding/status`, { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && !d.completed && Number(d.step) > 0) {
          setStep(Number(d.step));
          setVisible(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const saveStep = async (next: number, completed = false) => {
    setStep(next);
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/onboarding/progress`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ step: next, completed }),
    }).catch(() => undefined);
    if (completed) {
      setVisible(false);
      try { window.localStorage.setItem("fleetpulse_onboarding_dismissed", "1"); } catch { /* ignore */ }
    }
  };

  if (!visible) return null;

  return (
    <div className="fixed bottom-4 right-4 z-40 w-80 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" role="region" aria-label="Setup Onboarding Wizard">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1E3B] dark:text-white">
          <Rocket className="h-4 w-4 text-[#1D4ED8]" /> Setup Wizard ({step}/5)
        </span>
        <button type="button" aria-label="Dismiss onboarding wizard" onClick={() => void saveStep(step, true)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-2 space-y-1 text-[11px]">
        {STEPS.map((label, i) => (
          <div key={label} className={`flex items-center gap-1.5 ${i < step ? "text-emerald-700 font-semibold" : "text-slate-500"}`}>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {label}
          </div>
        ))}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => void saveStep(step, true)} className="rounded border px-2.5 py-1 text-[11px] cursor-pointer">Skip</button>
        <button type="button" onClick={() => void saveStep(Math.min(5, step + 1), step >= 4)} className="rounded bg-[#0B1E3B] px-3 py-1 text-[11px] font-bold text-white cursor-pointer">
          {step >= 4 ? "Finish" : "Next Step"}
        </button>
      </div>
    </div>
  );
}
