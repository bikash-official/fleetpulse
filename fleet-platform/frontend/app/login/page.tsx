"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Activity, ArrowLeft, ArrowRight, CheckCircle2, Lock, Mail, ShieldAlert, ShieldCheck } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

function mapOAuthError(raw: string): string {
  if (raw === "google_not_configured") {
    return "Google sign-in is not configured yet. Please use email and password.";
  }
  return raw;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@fleetpulse.com.au");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [suspended, setSuspended] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotStatus, setForgotStatus] = useState<{ message: string; note?: string } | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  // Handle Google OAuth callback hash fragment or ?error= query param
  useEffect(() => {
    try {
      const search = new URLSearchParams(window.location.search);
      const errParam = search.get("error");
      if (errParam) {
        void Promise.resolve().then(() => setError(mapOAuthError(errParam)));
        window.history.replaceState({}, "", "/login");
      }

      const rawHash = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : "";
      if (!rawHash) return;
      const hash = new URLSearchParams(rawHash);
      const accessToken = hash.get("oauth_token");
      const refreshToken = hash.get("refresh_token");
      if (!accessToken) return;

      window.history.replaceState({}, "", "/login");
      void (async () => {
        try {
          const meRes = await fetch(`${API_BASE_URL}/api/auth/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!meRes.ok) {
            setError("Google sign-in session could not be verified.");
            return;
          }
          const meData = (await meRes.json()) as { user?: Record<string, unknown> };
          if (!meData.user) {
            setError("Google sign-in did not return a user profile.");
            return;
          }
          window.localStorage.setItem("fleetpulse_access_token", accessToken);
          if (refreshToken) {
            window.localStorage.setItem("fleetpulse_refresh_token", refreshToken);
          }
          window.localStorage.setItem("fleetpulse_user", JSON.stringify(meData.user));
          router.push("/dashboard");
        } catch {
          setError("FleetPulse authentication server is unreachable.");
        }
      })();
    } catch {
      // Ignore URL parsing issues
    }
  }, [router]);

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotBusy(true);
    setForgotError(null);
    setForgotStatus(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        note?: string;
      };
      if (!res.ok) {
        setForgotError(data.message ?? "Unable to request password reset.");
        return;
      }
      setForgotStatus({
        message:
          data.message ?? "If an account exists for that email, a reset link has been sent.",
        note: data.note,
      });
    } catch {
      setForgotError("FleetPulse authentication server is unreachable.");
    } finally {
      setForgotBusy(false);
    }
  };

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
          ) : forgotMode ? (
            <div className="space-y-5" data-testid="forgot-password-panel">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Reset your password
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Enter your work email and we&apos;ll send a single-use reset link valid for 15 minutes.
                </p>
              </div>

              <form onSubmit={handleForgotSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="fp-forgot-email"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="fp-forgot-email"
                      required
                      type="email"
                      data-testid="forgot-email-input"
                      placeholder="you@company.com.au"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                    />
                  </div>
                </div>

                {forgotError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                    {forgotError}
                  </div>
                )}

                {forgotStatus && (
                  <div
                    role="status"
                    data-testid="forgot-status"
                    className="space-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900"
                  >
                    <p className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      {forgotStatus.message}
                    </p>
                    {forgotStatus.note && (
                      <p className="text-[11px] text-amber-800">{forgotStatus.note}</p>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="forgot-submit-button"
                  disabled={forgotBusy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1E3B] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#16335F] disabled:opacity-60 cursor-pointer"
                >
                  {forgotBusy ? "Sending reset link..." : "Send Reset Link"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setForgotError(null);
                  setForgotStatus(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to sign in
              </button>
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
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  data-testid="forgot-password-link"
                  onClick={() => {
                    setForgotEmail(email);
                    setForgotMode(true);
                    setError(null);
                  }}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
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
              <div
                role="alert"
                data-testid="login-error"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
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

          <div className="flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-slate-400">
            <span className="h-px flex-1 bg-slate-200 dark:bg-[#1E3354]" />
            <span>or</span>
            <span className="h-px flex-1 bg-slate-200 dark:bg-[#1E3354]" />
          </div>

          <a
            href={`${API_BASE_URL}/api/auth/google`}
            data-testid="google-signin-button"
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition-colors hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-100 dark:hover:bg-[#162845]"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Continue with Google
          </a>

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
