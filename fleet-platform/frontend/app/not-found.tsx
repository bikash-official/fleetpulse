import Link from "next/link";
import { Activity, ArrowLeft, Map as MapIcon } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 py-16 text-center dark:bg-[#071222]">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white shadow-sm">
          <Activity className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
        </div>
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
          FleetPulse
        </span>
      </div>

      <div className="fp-card flex w-full max-w-md flex-col items-center gap-5 p-8">
        {/* Friendly SVG truck & map pin illustration */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 120"
          className="h-28 w-52"
          fill="none"
        >
          <path
            d="M22 96 H198"
            stroke="#cbd5e1"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray="8 6"
          />
          <path
            d="M40 88 C68 62, 118 62, 146 38"
            stroke="#2563EB"
            strokeWidth="2.5"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          {/* Truck body */}
          <rect x="44" y="56" width="54" height="30" rx="5" fill="#0B1E3B" />
          <path d="M98 64 H116 L124 75 V86 H98 V64 Z" fill="#2563EB" />
          <path d="M102 68 H113 L118 75 H102 V68 Z" fill="#dbeafe" />
          <circle cx="62" cy="88" r="7" fill="#334155" stroke="#ffffff" strokeWidth="2.5" />
          <circle cx="112" cy="88" r="7" fill="#334155" stroke="#ffffff" strokeWidth="2.5" />
          {/* Map pin */}
          <path
            d="M162 20 C150 20 142 29 142 40 C142 54 162 72 162 72 C162 72 182 54 182 40 C182 29 174 20 162 20 Z"
            fill="#2563EB"
          />
          <circle cx="162" cy="40" r="7" fill="#ffffff" />
          <text
            x="162"
            y="43"
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="#2563EB"
          >
            ?
          </text>
        </svg>

        <div className="space-y-2">
          <div className="font-mono text-xs font-bold uppercase tracking-widest text-[#2563EB] dark:text-sky-400">
            Error 404
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Page not found
          </h1>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            We couldn&apos;t locate that route on the FleetPulse map. It may have been moved or removed.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16335F]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Dashboard
          </Link>
          <Link
            href="/tracking"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200 dark:hover:bg-[#162C4D]"
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Live Map
          </Link>
        </div>
      </div>
    </main>
  );
}
