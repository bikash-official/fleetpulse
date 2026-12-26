"use client";

import { Breadcrumbs } from "./Breadcrumbs";

interface Crumb {
  label: string;
  href?: string;
}

interface PageHeaderProps {
  breadcrumbs: Crumb[];
  title: string;
  description?: string;
  badge?: string;
  actions?: React.ReactNode;
}

export function PageHeader({
  breadcrumbs,
  title,
  description,
  badge,
  actions,
}: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-[#1E3354]">
      <div className="space-y-1.5 min-w-0">
        <Breadcrumbs items={breadcrumbs} />
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
            {title}
          </h1>
          {badge && (
            <span className="inline-flex items-center rounded-full bg-[#0B1E3B]/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0B1E3B] dark:bg-sky-500/20 dark:text-sky-300">
              {badge}
            </span>
          )}
        </div>
        {description && (
          <p className="max-w-3xl text-xs text-slate-600 sm:text-[13px] dark:text-slate-300">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
