"use client";

import { useEffect } from "react";

export type PlaybackRangeKey =
  | "today"
  | "last24h"
  | "yesterday"
  | "thisWeek"
  | "lastWeek"
  | "thisMonth"
  | "lastMonth"
  | "custom";

export interface PlaybackRangeSelection {
  key: PlaybackRangeKey;
  label: string;
  date: string;
  fromDate: string;
  toDate: string;
  fromIso?: string;
  toIso?: string;
  isCustom?: boolean;
}

export const PLAYBACK_RANGE_OPTIONS: ReadonlyArray<{
  key: PlaybackRangeKey;
  label: string;
}> = [
  { key: "today", label: "Today" },
  { key: "last24h", label: "Last 24 Hour" },
  { key: "yesterday", label: "Yesterday" },
  { key: "thisWeek", label: "This Week" },
  { key: "lastWeek", label: "Last Week" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "custom", label: "Custom" },
];

function toYmd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getMondayOfWeek(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay(); // 0=Sun .. 6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

export function resolvePlaybackRange(
  key: PlaybackRangeKey,
  now: Date = new Date(),
): PlaybackRangeSelection {
  const todayStr = toYmd(now);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayStr = toYmd(yesterday);

  if (key === "today") {
    return { key, label: "Today", date: todayStr, fromDate: todayStr, toDate: todayStr };
  }
  if (key === "last24h") {
    const fromDt = new Date(now.getTime() - 24 * 3_600_000);
    return {
      key,
      label: "Last 24 Hour",
      date: todayStr,
      fromDate: toYmd(fromDt),
      toDate: todayStr,
      fromIso: fromDt.toISOString(),
      toIso: now.toISOString(),
    };
  }
  if (key === "yesterday") {
    return {
      key,
      label: "Yesterday",
      date: yesterdayStr,
      fromDate: yesterdayStr,
      toDate: yesterdayStr,
    };
  }
  if (key === "thisWeek") {
    const mon = getMondayOfWeek(now);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return {
      key,
      label: "This Week",
      date: todayStr,
      fromDate: toYmd(mon),
      toDate: toYmd(sun),
    };
  }
  if (key === "lastWeek") {
    const thisMon = getMondayOfWeek(now);
    const lastMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7);
    const lastSun = new Date(lastMon.getFullYear(), lastMon.getMonth(), lastMon.getDate() + 6);
    return {
      key,
      label: "Last Week",
      date: toYmd(lastSun),
      fromDate: toYmd(lastMon),
      toDate: toYmd(lastSun),
    };
  }
  if (key === "thisMonth") {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      key,
      label: "This Month",
      date: todayStr,
      fromDate: toYmd(first),
      toDate: todayStr,
    };
  }
  if (key === "lastMonth") {
    const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      key,
      label: "Last Month",
      date: toYmd(lastPrev),
      fromDate: toYmd(firstPrev),
      toDate: toYmd(lastPrev),
    };
  }
  return {
    key: "custom",
    label: "Custom",
    date: todayStr,
    fromDate: yesterdayStr,
    toDate: todayStr,
    isCustom: true,
  };
}

export interface PlaybackDropdownProps {
  open: boolean;
  containerRef: React.RefObject<HTMLElement | null>;
  onSelect: (selection: PlaybackRangeSelection) => void;
  onClose: () => void;
}

export function PlaybackDropdown({
  open,
  containerRef,
  onSelect,
  onClose,
}: PlaybackDropdownProps) {
  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    document.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, containerRef, onClose]);

  if (!open) return null;

  return (
    <div
      role="menu"
      aria-label="Playback time range options"
      data-testid="playback-dropdown"
      className="absolute left-1/2 top-full z-50 mt-2 w-48 -translate-x-1/2 rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-[#1E3354] dark:bg-[#0B182C]"
    >
      {/* Small pointer triangle matching reference */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-gray-200 bg-white dark:border-[#1E3354] dark:bg-[#0B182C]"
      />
      <div className="relative z-10">
        {PLAYBACK_RANGE_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            role="menuitem"
            data-playback-option={opt.key}
            onClick={() => onSelect(resolvePlaybackRange(opt.key))}
            className={`block w-full px-4 py-2 text-left text-sm text-slate-700 transition-colors hover:bg-gray-50 cursor-pointer dark:text-slate-200 dark:hover:bg-[#10213A] ${
              opt.key === "custom"
                ? "mt-1 border-t border-gray-100 pt-2.5 font-medium text-blue-700 dark:border-[#1E3354] dark:text-sky-300"
                : ""
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
