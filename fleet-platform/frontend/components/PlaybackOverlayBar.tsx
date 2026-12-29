"use client";

import { Calendar, Pause, Play, RotateCcw, X } from "lucide-react";
import type { TrackingVehicle } from "@/lib/api";
import {
  TRIP_REPLAY_SPEEDS,
  formatTripDuration,
  interpolateTripPoint,
  type TripReplayPoint,
  type TripReplaySpeed,
} from "@/lib/trip-replay";
import { getVehicleEmoji } from "@/lib/vehicle-type-registry";

export interface PlaybackOverlayBarProps {
  loading: boolean;
  errorText: string | null;
  vehicles: TrackingVehicle[];
  vehicleId: string;
  plate: string;
  vehicleName: string;
  vehicleType?: string | null;
  date: string;
  points: TripReplayPoint[];
  totalDistance: number;
  duration: number;
  avgSpeed: number;
  playing: boolean;
  speed: TripReplaySpeed;
  progress: number;
  completed: boolean;
  livePausedNotice: boolean;
  rightPanelOpen: boolean;
  onTogglePlay: () => void;
  onReplay: () => void;
  onSeek: (nextProgress: number) => void;
  onSpeedChange: (speed: TripReplaySpeed) => void;
  onSwitchVehicle: (vehicleId: string) => void;
  onChangeDate: () => void;
  onResumeLivePause: () => void;
  onClose: () => void;
}

function formatUtcTime(iso?: string): string {
  if (!iso) return "--:--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC";
}

export function PlaybackOverlayBar({
  loading,
  errorText,
  vehicles,
  vehicleId,
  plate,
  vehicleName,
  vehicleType,
  date,
  points,
  totalDistance,
  duration,
  avgSpeed,
  playing,
  speed,
  progress,
  completed,
  livePausedNotice,
  rightPanelOpen,
  onTogglePlay,
  onReplay,
  onSeek,
  onSpeedChange,
  onSwitchVehicle,
  onChangeDate,
  onResumeLivePause,
  onClose,
}: PlaybackOverlayBarProps) {
  const current = interpolateTripPoint(points, progress);
  const elapsedSec = Math.round(duration * Math.max(0, Math.min(1, progress)));
  const hasTrip = points.length >= 2;
  const emoji = getVehicleEmoji(vehicleType);

  return (
    <section
      aria-label="Trip playback controls"
      data-testid="playback-overlay-bar"
      style={{
        right: rightPanelOpen ? "336px" : "16px",
        transition: "right 300ms ease-in-out",
      }}
      className="absolute bottom-3 left-3 z-20 mx-auto max-w-[760px] overflow-hidden rounded-xl border border-slate-200 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0B182C]/95 dark:text-slate-100"
    >
      {/* Top strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B1E3B] px-3.5 py-2 text-xs text-white">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-semibold" data-testid="playback-vehicle-label">
            {emoji} {plate || vehicleName}
          </span>
          <select
            aria-label="Switch playback vehicle"
            data-testid="playback-switch-vehicle"
            value={vehicleId}
            onChange={(e) => onSwitchVehicle(e.target.value)}
            className="max-w-[175px] rounded bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white outline-none [&>option]:text-slate-900"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.registrationNumber} — {v.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onChangeDate}
            className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-[11px] font-medium text-sky-100 hover:bg-white/25 cursor-pointer tabular-nums"
          >
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {date}
          </button>
        </div>

        <button
          type="button"
          data-testid="playback-close-button"
          onClick={onClose}
          aria-label="Close playback mode"
          className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/25 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Close
        </button>
      </div>

      <div className="space-y-2.5 px-3.5 py-3">
        {/* Live update paused notice */}
        {livePausedNotice && (
          <div
            role="status"
            data-testid="playback-live-notice"
            className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
          >
            <span>Live data received. Resume playback?</span>
            <button
              type="button"
              onClick={onResumeLivePause}
              className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 cursor-pointer"
            >
              Resume
            </button>
          </div>
        )}

        {/* Completion summary */}
        {completed && hasTrip && (
          <div
            role="status"
            data-testid="playback-summary"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-900"
          >
            <span>
              Trip complete: {totalDistance.toFixed(1)} km in {formatTripDuration(duration)}, avg speed {Math.round(avgSpeed)} km/h.
            </span>
            <button
              type="button"
              onClick={onReplay}
              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Replay
            </button>
          </div>
        )}

        {/* Error / Loading / Empty state */}
        {errorText ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            Unable to load trip data: {errorText}
          </div>
        ) : loading ? (
          <div className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
            Loading GPS trip history for {date}...
          </div>
        ) : !hasTrip ? (
          <div
            data-testid="playback-empty-state"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-300"
          >
            <span>No trip data for this date.</span>
            <button
              type="button"
              onClick={onChangeDate}
              className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              Choose Date
            </button>
          </div>
        ) : (
          <>
            {/* Scrubber */}
            <div className="flex items-center gap-2.5">
              <span className="w-12 text-[11px] font-mono text-slate-500 tabular-nums">
                {formatTripDuration(elapsedSec)}
              </span>
              <input
                type="range"
                min={0}
                max={1000}
                value={Math.round(progress * 1000)}
                onChange={(e) => onSeek(Number(e.target.value) / 1000)}
                aria-label="Trip playback timeline scrubber"
                data-testid="playback-scrubber"
                className="h-2 flex-1 cursor-pointer accent-blue-600"
              />
              <span className="w-12 text-right text-[11px] font-mono text-slate-500 tabular-nums">
                {formatTripDuration(duration)}
              </span>
            </div>

            {/* Controls + Info panel */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="playback-toggle-play"
                  onClick={onTogglePlay}
                  aria-label={playing ? "Pause playback" : "Play playback"}
                  className="inline-flex min-w-[78px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  {playing ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-white" aria-hidden="true" />
                      Play
                    </>
                  )}
                </button>

                <div
                  className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-[#10213A]"
                  role="group"
                  aria-label="Playback speed"
                >
                  {TRIP_REPLAY_SPEEDS.map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      data-playback-speed={mult}
                      aria-pressed={speed === mult}
                      onClick={() => onSpeedChange(mult)}
                      className={`rounded px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        speed === mult
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                      }`}
                    >
                      {mult}x
                    </button>
                  ))}
                </div>

                <div className="hidden items-center gap-2.5 pl-1 text-[10.5px] text-slate-500 sm:flex">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                    Moving
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true" />
                    Stopped
                  </span>
                </div>
              </div>

              {/* Current telemetry readout */}
              {current && (
                <div
                  data-testid="playback-telemetry"
                  className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-300"
                >
                  <span>{formatUtcTime(current.timestamp)}</span>
                  <span className="font-semibold text-blue-700 dark:text-sky-300">
                    {current.speed.toFixed(1)} km/h
                  </span>
                  <span>{Math.round(current.heading)}°</span>
                  <span className="text-slate-500">
                    {current.lat.toFixed(4)}, {current.lng.toFixed(4)}
                  </span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
