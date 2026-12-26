"use client";

import type { LucideIcon } from "lucide-react";

export interface SummaryCardItem {
  label: string;
  value: string | number;
  subtext?: string;
  accent?: string;
  icon?: LucideIcon;
  badge?: string;
}

export function SummaryCardGrid({
  items,
  columns = 4,
}: {
  items: SummaryCardItem[];
  columns?: 2 | 3 | 4;
}) {
  const gridCls =
    columns === 2
      ? "sm:grid-cols-2"
      : columns === 3
        ? "sm:grid-cols-3"
        : "sm:grid-cols-2 lg:grid-cols-4";

  return (
    <div className={`grid grid-cols-1 gap-4 ${gridCls}`}>
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.label}
            className="fp-card flex flex-col justify-between p-4 sm:p-5"
            style={{ borderTopWidth: "3px", borderTopColor: item.accent ?? "#1D4ED8" }}
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {item.label}
              </span>
              {Icon && (
                <Icon
                  className="h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-3xl dark:text-white">
                {item.value}
              </span>
              {item.badge && (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-[#10213A] dark:text-slate-300">
                  {item.badge}
                </span>
              )}
            </div>
            {item.subtext && (
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                {item.subtext}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
