"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

interface Crumb {
  label: string;
  href?: string;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400">
      {items.map((item, idx) => (
        <span key={item.label} className="inline-flex items-center gap-1">
          {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-400" aria-hidden="true" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-[#0B1E3B] hover:underline dark:hover:text-white">
              {item.label}
            </Link>
          ) : (
            <span className="font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
