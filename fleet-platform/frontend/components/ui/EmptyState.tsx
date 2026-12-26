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
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center dark:border-[#1E3354] dark:bg-[#0F1E35]/60">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1E3B]/10 text-[#0B1E3B] dark:bg-sky-500/20 dark:text-sky-300">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-slate-600 dark:text-slate-300">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex min-h-[40px] items-center rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
