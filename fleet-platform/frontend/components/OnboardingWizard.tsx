"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, CheckCircle2, MapPin, Radio, Rocket, Upload, X } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";

export const TOUR_STEPS = [
  {
    id: "vehicles",
    title: "Import Your Vehicles",
    description: "Upload a CSV or add your trucks, vans, and assets so they appear inside your fleet workspace.",
    ctaLabel: "Go to Vehicles",
    href: "/vehicles",
    icon: Upload,
  },
  {
    id: "drivers",
    title: "Assign Your Drivers",
    description: "Add licensed drivers and link them to your vehicles while FleetPulse support provisions your tracking hardware.",
    ctaLabel: "Open Drivers",
    href: "/drivers",
    icon: Radio,
  },
  {
    id: "geofence",
    title: "Draw a Geofence",
    description: "Outline your depots, hubs, or customer yards to receive entry and exit notifications.",
    ctaLabel: "Open Geofences",
    href: "/geofences",
    icon: MapPin,
  },
  {
    id: "alert",
    title: "Create an Alert Rule",
    description: "Set up speeding, idling, geofence, or offline alerts delivered straight to your team.",
    ctaLabel: "Configure Alerts",
    href: "/alerts",
    icon: Bell,
  },
] as const;

interface TourState {
  step: number;
  completed: boolean;
  skipped?: boolean;
}

function tourStorageKey(): string {
  if (typeof window === "undefined") return "fleetpulse_tour_completed_default";
  try {
    const raw = window.localStorage.getItem("fleetpulse_user");
    const parsed = raw ? (JSON.parse(raw) as { email?: string }) : null;
    return `fleetpulse_tour_completed_${parsed?.email ?? "default"}`;
  } catch {
    return "fleetpulse_tour_completed_default";
  }
}

export function OnboardingWizard() {
  const rawRole = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );
  const effectiveRole = rawRole ? getEffectiveRole(rawRole, viewAsCustomer) : null;

  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const onRestart = () => {
      try {
        window.localStorage.removeItem(tourStorageKey());
      } catch {
        // ignore
      }
      setStep(0);
      setVisible(true);
    };
    window.addEventListener("fleetpulse:start-tour", onRestart);
    return () => window.removeEventListener("fleetpulse:start-tour", onRestart);
  }, []);

  useEffect(() => {
    // Auto-trigger ONLY on first OWNER login (never interrupts SUPER_ADMIN / RESELLER / DRIVER unless manually triggered).
    if (effectiveRole !== "OWNER" || viewAsCustomer) return;
    try {
      if (window.localStorage.getItem(tourStorageKey()) === "1") return;
    } catch {
      // ignore
    }
    let active = true;
    fetch(`${API_BASE_URL}/api/onboarding/tour`, { headers: getAuthHeaders(), cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: TourState | null) => {
        if (!active || !d) return;
        if (d.completed) {
          try {
            window.localStorage.setItem(tourStorageKey(), "1");
          } catch {
            // ignore
          }
          return;
        }
        setStep(Math.max(0, Math.min(TOUR_STEPS.length - 1, Number(d.step ?? 0))));
        setVisible(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [effectiveRole, viewAsCustomer]);

  const persistTour = async (nextStep: number, completed: boolean, skipped = false) => {
    setStep(nextStep);
    if (completed) {
      setVisible(false);
      try {
        window.localStorage.setItem(tourStorageKey(), "1");
      } catch {
        // ignore
      }
    }
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      await fetch(`${API_BASE_URL}/api/onboarding/tour`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ step: nextStep, completed, skipped }),
      });
    } catch {
      // Keep UI responsive even offline
    }
  };

  if (!visible) return null;

  const current = TOUR_STEPS[Math.min(step, TOUR_STEPS.length - 1)];
  const CurrentIcon = current.icon;
  const isLast = step >= TOUR_STEPS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fp-tour-title"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1E3B] text-sky-300">
              <Rocket className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="fp-tour-title" className="text-base font-bold text-slate-900 dark:text-white">
                Welcome to FleetPulse — Quick Setup
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Step {step + 1} of {TOUR_STEPS.length} · You can skip anytime and replay from Profile
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close setup tour"
            onClick={() => void persistTour(step, true, true)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#162C4D] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* 4-Step Progress Bar */}
        <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Tour progress">
          {TOUR_STEPS.map((s, idx) => (
            <li
              key={s.id}
              className={`h-1.5 rounded-full transition-colors ${
                idx <= step ? "bg-[#1D4ED8]" : "bg-slate-200 dark:bg-[#1E3354]"
              }`}
            />
          ))}
        </ol>

        {/* Active Step Card */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1E3354] dark:bg-[#10213A]">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0B1E3B] dark:text-sky-200">
            <CurrentIcon className="h-4 w-4" aria-hidden="true" />
            <span>
              {step + 1}. {current.title}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
            {current.description}
          </p>
          <div className="mt-3">
            <Link
              href={current.href}
              onClick={() => void persistTour(Math.min(TOUR_STEPS.length - 1, step + 1), isLast, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-white px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-50 dark:bg-[#0B1E3B] dark:text-sky-200"
            >
              {current.ctaLabel} →
            </Link>
          </div>
        </div>

        {/* Compact Step Checklist */}
        <ul className="mt-4 space-y-1.5 text-xs">
          {TOUR_STEPS.map((s, i) => (
            <li
              key={s.id}
              className={`flex items-center gap-2 ${
                i < step
                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                  : i === step
                    ? "font-bold text-slate-900 dark:text-white"
                    : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{s.title}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-[#1E3354]">
          <button
            type="button"
            onClick={() => void persistTour(step, true, true)}
            className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:text-slate-200 dark:hover:bg-[#162C4D] cursor-pointer"
          >
            Skip tour
          </button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => void persistTour(step - 1, false, false)}
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:text-slate-200 cursor-pointer"
              >
                ← Back
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                isLast
                  ? void persistTour(TOUR_STEPS.length - 1, true, false)
                  : void persistTour(step + 1, false, false)
              }
              className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#16335F] cursor-pointer"
            >
              {isLast ? "Finish Tour" : "Next Step →"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
