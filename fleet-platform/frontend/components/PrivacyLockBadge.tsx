"use client";

import { Lock } from "lucide-react";

interface PrivacyLockBadgeProps {
  label?: string;
  className?: string;
}

export function PrivacyLockBadge({
  label = "End-to-end encrypted",
  className = "",
}: PrivacyLockBadgeProps) {
  return (
    <span
      className={`group relative inline-flex items-center align-middle focus:outline-none ${className}`}
      tabIndex={0}
      role="img"
      aria-label={label}
      title={label}
    >
      <Lock
        className="h-3.5 w-3.5 text-emerald-600 transition-transform duration-150 group-hover:scale-110 dark:text-emerald-400"
        aria-hidden="true"
      />
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-slate-700 bg-[#081529] px-2 py-1 text-[10px] font-semibold text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus:opacity-100"
      >
        {label}
      </span>
    </span>
  );
}
