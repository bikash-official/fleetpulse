"use client";

import Link from "next/link";
import { RefreshCw, WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B1E3B] px-6 text-center text-white">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 ring-1 ring-sky-400/40">
        <WifiOff className="h-8 w-8 text-sky-300" />
      </div>
      <h1 className="mt-6 text-2xl font-bold tracking-tight">You&apos;re Offline</h1>
      <p className="mt-2 max-w-md text-sm text-slate-300">
        FleetPulse couldn&apos;t reach the live telemetry server. Any DVIR reports, fuel logs, or commands you submit offline are queued locally and will sync automatically when you reconnect.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" /> Retry Connection
        </button>
        <Link
          href="/dashboard"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-600 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          View Cached Dashboard
        </Link>
      </div>
    </div>
  );
}
