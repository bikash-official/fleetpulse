"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Play, Route, X } from "lucide-react";
import type { TrackingVehicle } from "@/lib/api";
import type { PlaybackRangeSelection } from "@/components/PlaybackDropdown";
import { formatTripDuration } from "@/lib/trip-replay";
import { useApiResource } from "@/lib/use-api-resource";
import { getVehicleEmoji } from "@/lib/vehicle-type-registry";

interface TripSummaryDateItem {
  date: string;
  totalDistance: number;
  tripCount: number;
  duration: number;
  pointCount: number;
}

interface TripsSummaryResponse {
  vehicleId: string;
  vehicleName: string;
  plate: string;
  vehicleType: string;
  dates: TripSummaryDateItem[];
}

export interface PlaybackModalProps {
  open: boolean;
  vehicles: TrackingVehicle[];
  initialVehicleId?: string | null;
  initialRange?: PlaybackRangeSelection | null;
  onClose: () => void;
  onStart: (vehicleId: string, date: string) => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function PlaybackModal({
  open,
  vehicles,
  initialVehicleId,
  initialRange,
  onClose,
  onStart,
}: PlaybackModalProps) {
  const defaultVehicleId = useMemo(() => {
    if (initialVehicleId && vehicles.some((v) => v.id === initialVehicleId)) {
      return initialVehicleId;
    }
    return vehicles[0]?.id ?? "";
  }, [initialVehicleId, vehicles]);

  const [vehicleIdOverride, setVehicleIdOverride] = useState<string>("");
  const [dateOverride, setDateOverride] = useState<string>(initialRange?.date ?? "");
  const [customFrom, setCustomFrom] = useState<string>(initialRange?.fromDate ?? getTodayIso());
  const [customTo, setCustomTo] = useState<string>(initialRange?.toDate ?? getTodayIso());

  const effectiveVehicleId =
    vehicleIdOverride && vehicles.some((v) => v.id === vehicleIdOverride)
      ? vehicleIdOverride
      : defaultVehicleId;

  const isFallback = effectiveVehicleId.startsWith("fallback-");
  const isCustomMode = Boolean(initialRange?.isCustom);

  const summaryRes = useApiResource<TripsSummaryResponse>(
    open && effectiveVehicleId && !isFallback
      ? `/api/tracking/trips/summary?vehicleId=${encodeURIComponent(effectiveVehicleId)}`
      : null,
    { revalidateOnFocus: false },
  );

  const availableDates = summaryRes.data?.dates ?? [];
  const effectiveDate = isCustomMode
    ? dateOverride || customTo || customFrom || getTodayIso()
    : dateOverride || availableDates[0]?.date || getTodayIso();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const canStart = Boolean(effectiveVehicleId && /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fp-playback-modal-title"
      data-testid="playback-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-[#1E3354] dark:bg-[#0B182C]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between bg-blue-600 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2">
            <Route className="h-4 w-4" aria-hidden="true" />
            <h2 id="fp-playback-modal-title" className="text-sm font-semibold">
              Trip Playback
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close playback modal"
            className="flex h-7 w-7 items-center justify-center rounded text-white/90 hover:bg-blue-700 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-5">
          {initialRange && (
            <div
              data-testid="playback-range-pill"
              className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-sky-100"
            >
              <span className="font-semibold">{initialRange.label}</span>
              <span className="font-mono text-[11px] tabular-nums">
                {initialRange.isCustom
                  ? `${customFrom} → ${customTo}`
                  : initialRange.fromDate === initialRange.toDate
                    ? initialRange.date
                    : `${initialRange.fromDate} → ${initialRange.toDate}`}
              </span>
            </div>
          )}

          {/* Step 1: Vehicle selector */}
          <div className="space-y-1.5">
            <label
              htmlFor="fp-playback-vehicle"
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                1
              </span>
              Select Vehicle
            </label>
            <select
              id="fp-playback-vehicle"
              data-testid="playback-vehicle-select"
              value={effectiveVehicleId}
              onChange={(e) => {
                setVehicleIdOverride(e.target.value);
                setDateOverride("");
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {getVehicleEmoji(v.vehicleType)} {v.registrationNumber} — {v.name}
                </option>
              ))}
            </select>
          </div>

          {/* Step 2: Date picker powered by /trips/summary */}
          <div className="space-y-2">
            <label
              htmlFor="fp-playback-date"
              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300"
            >
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-700">
                2
              </span>
              Select Date
            </label>

            {summaryRes.isInitialLoad ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-xs text-slate-500 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-400">
                Loading available trip dates...
              </div>
            ) : availableDates.length > 0 ? (
              <div
                className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2"
                data-testid="playback-date-list"
              >
                {availableDates.map((item) => {
                  const selected = effectiveDate === item.date;
                  return (
                    <button
                      key={item.date}
                      type="button"
                      data-trip-date={item.date}
                      onClick={() => setDateOverride(item.date)}
                      className={`flex flex-col items-start rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? "border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950/50 dark:text-sky-100"
                          : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                        {item.date}
                      </span>
                      <span className="mt-0.5 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                        {item.totalDistance.toFixed(1)} km · {item.tripCount} trip{item.tripCount === 1 ? "" : "s"} · {formatTripDuration(item.duration)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-500 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-400">
                No recorded trip dates found for this vehicle yet. Pick any date below.
              </div>
            )}

            {isCustomMode ? (
              <div
                data-testid="playback-custom-range"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                <label className="space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span>From Date</span>
                  <input
                    type="date"
                    data-testid="playback-custom-from"
                    value={customFrom}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomFrom(val);
                      if (val) setDateOverride(val);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span>To Date</span>
                  <input
                    type="date"
                    data-testid="playback-custom-to"
                    value={customTo}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomTo(val);
                      if (val) setDateOverride(val);
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
                  />
                </label>
              </div>
            ) : (
              <input
                id="fp-playback-date"
                type="date"
                data-testid="playback-date-input"
                value={effectiveDate}
                onChange={(e) => setDateOverride(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
              />
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-[#1E3354] dark:bg-[#0F1E35]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="playback-start-button"
            disabled={!canStart}
            onClick={() => {
              if (!canStart) return;
              onStart(effectiveVehicleId, effectiveDate);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
            Start Playback
          </button>
        </div>
      </div>
    </div>
  );
}
