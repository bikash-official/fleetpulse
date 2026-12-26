"use client";

import { ShieldOff } from "lucide-react";

export function PermissionDenied({
  requiredPermission = "appropriate role permissions",
}: {
  requiredPermission?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-amber-200 bg-amber-50/70 px-6 py-12 text-center dark:border-amber-900/40 dark:bg-amber-950/20">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
        <ShieldOff className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
        Permission required
      </h2>
      <p className="mt-1 max-w-md text-xs text-slate-600 dark:text-slate-300">
        Your current role does not include <strong>{requiredPermission}</strong>. Contact your fleet administrator to request access.
      </p>
    </div>
  );
}
