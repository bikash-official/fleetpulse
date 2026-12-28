"use client";

import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-14 text-center dark:border-[#1E3354] dark:bg-[#0F1E35]/60">
      <div
        aria-hidden="true"
        className="pointer-events-none flex items-center justify-center"
      >
        <Icon
          className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 text-slate-400/12 dark:text-sky-300/8"
          strokeWidth={1}
        />
      </div>
      <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200/80 bg-white text-blue-600 shadow-sm dark:border-[#1E3A66] dark:bg-[#102546] dark:text-sky-300">
        <Icon className="h-7 w-7 transition-transform duration-200 hover:scale-105" strokeWidth={1.8} aria-hidden="true" />
      </div>
      <h3 className="relative z-10 mt-4 text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
      <p className="relative z-10 mt-1 max-w-sm text-xs text-slate-600 dark:text-slate-300">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="relative z-10 mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16335F] cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
