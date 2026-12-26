"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavSubItem } from "@/lib/navigation";

export function SubmoduleTabs({
  items,
  label = "Module navigation",
}: {
  items: NavSubItem[];
  label?: string;
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className="flex items-center gap-1.5 overflow-x-auto pb-1"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              active
                ? "border-[#0B1E3B] bg-[#0B1E3B] text-white dark:border-sky-500 dark:bg-sky-600"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200 dark:hover:bg-[#142C52]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
