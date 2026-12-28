"use client";

import Link from "next/link";
import { AlertTriangle, LifeBuoy, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  supportHref?: string;
  supportLabel?: string;
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  supportHref = "/help",
  supportLabel = "Contact Support",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50/70 px-6 py-10 text-center dark:border-red-900/60 dark:bg-red-950/25"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{title}</h3>
      <p className="max-w-md text-xs text-slate-700 dark:text-slate-300">{message}</p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </button>
        )}
        <Link
          href={supportHref}
          scroll={false}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
        >
          <LifeBuoy className="h-3.5 w-3.5" aria-hidden="true" />
          {supportLabel}
        </Link>
      </div>
    </div>
  );
}
