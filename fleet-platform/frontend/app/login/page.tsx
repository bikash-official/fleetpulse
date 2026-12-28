"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, ArrowRight, Lock, Mail, ShieldAlert, ShieldCheck } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@fleetpulse.com.au");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuspended(false);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data.message ?? "Invalid email or password.");
        if (
          res.status === 403 &&
          (data.error === "ACCOUNT_SUSPENDED" || msg.toLowerCase().includes("suspended"))
        ) {
          setSuspended(true);
          return;
        }
        setError(msg);
        return;
      }
      window.localStorage.setItem("fleetpulse_access_token", data.accessToken);
      window.localStorage.setItem("fleetpulse_refresh_token", data.refreshToken);
      window.localStorage.setItem("fleetpulse_user", JSON.stringify(data.user));
      router.push("/dashboard");
    } catch {
      setError("FleetPulse authentication server is unreachable.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-white lg:grid-cols-2 dark:bg-[#071222]">
      {/* Left: Brand & Sydney Corridor Illustration */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#0B1E3B] p-10 text-white lg:p-14">
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9]">
            <Activity className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight">FleetPulse</div>
            <div className="text-xs text-sky-300/80">Sydney Command Platform</div>
          </div>
        </div>

        {/* Stylized Sydney Harbor & Freight Hub Vector Backdrop */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 420"
          className="pointer-events-none my-8 w-full max-w-lg self-center opacity-90"
        >
          <defs>
            <linearGradient id="fpRoute" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <rect width="600" height="420" rx="24" fill="#102546" />
          {/* Grid lines */}
          {Array.from({ length: 8 }).map((_, i) => (
            <line key={`h${i}`} x1="20" y1={50 * (i + 1)} x2="580" y2={50 * (i + 1)} stroke="#1E3A66" strokeWidth="1" />
          ))}
          {Array.from({ length: 11 }).map((_, i) => (
            <line key={`v${i}`} x1={50 * (i + 1)} y1="20" x2={50 * (i + 1)} y2="400" stroke="#1E3A66" strokeWidth="1" />
          ))}
          {/* Freight Corridors */}
          <path d="M 90 140 Q 220 120 310 210 T 500 280" fill="none" stroke="url(#fpRoute)" strokeWidth="4" strokeLinecap="round" />
          <path d="M 160 320 Q 280 240 420 150 T 510 110" fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeDasharray="8 6" />
          {/* Hub Pins */}
          {[
            { x: 90, y: 140, label: "Penrith", color: "#22c55e" },
            { x: 210, y: 155, label: "Blacktown", color: "#22c55e" },
            { x: 310, y: 210, label: "Western Sydney", color: "#f59e0b" },
            { x: 420, y: 150, label: "Ryde", color: "#22c55e" },
            { x: 450, y: 245, label: "Sydney Airport", color: "#38BDF8" },
            { x: 500, y: 280, label: "Port Botany", color: "#ef4444" },
          ].map((hub) => (
            <g key={hub.label}>
              <circle cx={hub.x} cy={hub.y} r="14" fill={hub.color} fillOpacity="0.22" />
              <circle cx={hub.x} cy={hub.y} r="6" fill={hub.color} stroke="#0B1E3B" strokeWidth="2" />
              <text x={hub.x + 12} y={hub.y + 4} fill="#E2E8F0" fontSize="11" fontWeight="600">
                {hub.label}
              </text>
            </g>
          ))}
        </svg>

        <div className="relative z-10 space-y-2">
          <h2 className="text-2xl font-bold tracking-tight">
            Precision fleet intelligence across Australia.
          </h2>
          <p className="max-w-md text-sm text-slate-300">
            Real-time GPS telemetry, NHVR electronic work diaries, EV battery diagnostics, and automated AU GST billing hosted in Sydney (ap-southeast-2).
          </p>
        </div>
      </div>

      {/* Right: Auth Form or Suspended State */}
      <div className="flex items-center justify-center p-8 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          {suspended ? (
            <div
              role="alert"
              className="space-y-4 rounded-2xl border border-red-200 bg-red-50/70 p-6 text-slate-900 dark:border-red-900/70 dark:bg-red-950/30 dark:text-slate-100"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-300">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-red-900 dark:text-red-200">
                  Account Suspended — Contact Support
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-red-800 dark:text-red-100/90">
                  Access to this organization&apos;s FleetPulse workspace has been temporarily paused by a platform administrator. Your historical fleet telemetry and records remain encrypted and preserved in Sydney (ap-southeast-2).
                </p>
              </div>
              <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                <a
                  href="mailto:ops@fleetpulse.com.au?subject=Account%20Suspension%20Inquiry"
                  className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#0B1E3B] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#16335F]"
                >
                  Contact Support
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSuspended(false);
                    setPassword("");
                  }}
                  className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200 cursor-pointer"
                >
                  Use another account
                </button>
              </div>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Sign in to FleetPulse
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your operator credentials to access your tenant workspace.
                </p>
              </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Work Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  required
                  type="password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1E3B] py-2.5 text-sm font-semibold text-white hover:bg-[#16335F] disabled:opacity-60 cursor-pointer transition-colors"
            >
              {submitting ? "Signing in..." : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-[#1E3354]">
            <span>
              New fleet tenant?{" "}
              <Link href="/register" className="font-semibold text-[#1D4ED8] hover:underline">
                Register workspace
              </Link>
            </span>
            <Link href="/dashboard" className="hover:underline">
              Local preview →
            </Link>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-300">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#22c55e]" />
            <span>
              Australian Privacy Act 1988 compliant · Data hosted in Sydney (ap-southeast-2).
            </span>
          </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
