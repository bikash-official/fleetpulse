"use client";

import type { VehicleStatus } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

export type StatusFilterValue = VehicleStatus | "ALL";

interface StatusBarCard {
  key: StatusFilterValue;
  label: string;
  count: number;
  pct?: number;
  color?: string;
}

interface StatusBarResponse {
  tenantId: string;
  total: number;
  cards: StatusBarCard[];
}

interface StatusCounterBarProps {
  activeStatus: StatusFilterValue;
  onSelectStatus: (status: StatusFilterValue) => void;
  fallbackCounts?: Partial<Record<StatusFilterValue, number>>;
}

const BADGE_CONFIG: Array<{
  key: StatusFilterValue;
  label: string;
  baseClass: string;
  activeClass: string;
}> = [
  {
    key: "RUNNING",
    label: "Running",
    baseClass: "bg-green-100 text-green-800 hover:bg-green-200/70",
    activeClass: "ring-2 ring-green-600 ring-offset-1",
  },
  {
    key: "IDLE",
    label: "Idle",
    baseClass: "bg-yellow-100 text-yellow-800 hover:bg-yellow-200/70",
    activeClass: "ring-2 ring-yellow-500 ring-offset-1",
  },
  {
    key: "STOPPED",
    label: "Stopped",
    baseClass: "bg-red-100 text-red-800 hover:bg-red-200/70",
    activeClass: "ring-2 ring-red-600 ring-offset-1",
  },
  {
    key: "INACTIVE",
    label: "Inactive",
    baseClass: "bg-purple-100 text-purple-800 hover:bg-purple-200/70",
    activeClass: "ring-2 ring-purple-600 ring-offset-1",
  },
  {
    key: "NO_DATA",
    label: "NoData",
    baseClass: "bg-gray-100 text-gray-800 hover:bg-gray-200/70",
    activeClass: "ring-2 ring-gray-500 ring-offset-1",
  },
  {
    key: "ALL",
    label: "Total",
    baseClass: "bg-white text-gray-900 border border-slate-300 hover:bg-slate-50",
    activeClass: "ring-2 ring-[#1D4ED8] ring-offset-1",
  },
];

export function StatusCounterBar({
  activeStatus,
  onSelectStatus,
  fallbackCounts,
}: StatusCounterBarProps) {
  const statusBarRes = useApiResource<StatusBarResponse>("/api/tracking/status-bar", {
    refreshInterval: 10000,
    revalidateOnFocus: false,
  });

  const apiCounts: Partial<Record<StatusFilterValue, number>> = {};
  if (statusBarRes.data?.cards) {
    for (const card of statusBarRes.data.cards) {
      apiCounts[card.key] = card.count;
    }
    apiCounts.ALL = statusBarRes.data.total;
  }

  return (
    <div
      className="flex flex-row w-full justify-between gap-1 bg-white dark:bg-[#0B182C]"
      data-testid="status-counter-bar"
      role="group"
      aria-label="Vehicle status filters"
    >
      {BADGE_CONFIG.map((badge) => {
        const count =
          apiCounts[badge.key] ?? fallbackCounts?.[badge.key] ?? 0;
        const isActive = activeStatus === badge.key;
        return (
          <button
            key={badge.key}
            type="button"
            data-status-badge={badge.key}
            aria-pressed={isActive}
            onClick={() => onSelectStatus(badge.key)}
            className={`flex-1 min-w-0 flex flex-col items-center justify-center rounded px-1 py-2 text-center text-xs font-medium transition-all cursor-pointer ${badge.baseClass} ${
              isActive ? badge.activeClass : ""
            }`}
          >
            <span className="text-sm font-bold leading-tight tabular-nums">
              {count.toLocaleString()}
            </span>
            <span className="mt-0.5 truncate text-[10px] font-medium leading-tight">
              {badge.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
