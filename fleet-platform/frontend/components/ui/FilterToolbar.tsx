"use client";

import { RotateCcw, Search } from "lucide-react";

export interface FilterSelectConfig {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: Array<{ value: string; label: string }>;
}

interface FilterToolbarProps {
  search?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  fromDate?: string;
  toDate?: string;
  onFromDateChange?: (val: string) => void;
  onToDateChange?: (val: string) => void;
  selects?: FilterSelectConfig[];
  onReset?: () => void;
  extra?: React.ReactNode;
}

export function FilterToolbar({
  search,
  onSearchChange,
  searchPlaceholder = "Search...",
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  selects = [],
  onReset,
  extra,
}: FilterToolbarProps) {
  return (
    <div className="fp-card flex flex-wrap items-end gap-3 p-3.5">
      {onSearchChange && (
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span>Search</span>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-[36px] w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
            />
          </div>
        </label>
      )}

      {onFromDateChange && (
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span>From</span>
          <input
            type="date"
            value={fromDate ?? ""}
            onChange={(e) => onFromDateChange(e.target.value)}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
          />
        </label>
      )}

      {onToDateChange && (
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
          <span>To</span>
          <input
            type="date"
            value={toDate ?? ""}
            onChange={(e) => onToDateChange(e.target.value)}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
          />
        </label>
      )}

      {selects.map((sel) => (
        <label
          key={sel.id}
          className="flex min-w-[130px] flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
        >
          <span>{sel.label}</span>
          <select
            aria-label={sel.label}
            value={sel.value}
            onChange={(e) => sel.onChange(e.target.value)}
            className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
          >
            {sel.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      ))}

      {extra}

      {onReset && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      )}
    </div>
  );
}
