"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Activity, ArrowLeft, CheckCircle2, KeyRound, Lock } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

function getUrlTokenSnapshot(): string {
  if (typeof window === "undefined") return "";
  try {
    return new URLSearchParams(window.location.search).get("token") ?? "";
  } catch {
    return "";
  }
}

function subscribeNoop() {
  return () => {};
}

function scorePassword(pwd: string): { score: number; label: string; color: string } {
  let score = 0;
  if (pwd.length >= 10) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score <= 2) return { score, label: "Weak", color: "bg-rose-500" };
  if (score === 3) return { score, label: "Fair", color: "bg-amber-500" };
  if (score === 4) return { score, label: "Good", color: "bg-blue-500" };
  return { score, label: "Strong", color: "bg-emerald-500" };
}

export default function ResetPasswordPage() {
  const urlToken = useSyncExternalStore(
    subscribeNoop,
    getUrlTokenSnapshot,
    () => "",
  );
  const [tokenOverride, setTokenOverride] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const token = tokenOverride ?? urlToken;
  const strength = scorePassword(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim(), newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(data.message ?? "Reset link is invalid or has expired.");
        return;
      }
      setSuccess(data.message ?? "Password updated. You can now sign in.");
    } catch {
      setError("FleetPulse authentication server is unreachable.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-12 dark:bg-[#071222]">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-[#1E3354] dark:bg-[#0B182C]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9] text-white">
            <Activity className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              FleetPulse
            </div>
            <div className="text-xs text-slate-500">Password Recovery</div>
          </div>
        </div>

        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Choose a new password
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            Reset tokens are single-use and expire after 15 minutes.
          </p>
        </div>

        {success ? (
          <div className="space-y-4">
            <div
              role="status"
              data-testid="reset-success"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{success}</span>
            </div>
            <Link
              href="/login"
              className="flex w-full items-center justify-center rounded-xl bg-[#0B1E3B] py-2.5 text-sm font-semibold text-white hover:bg-[#16335F]"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
            <div>
              <label
                htmlFor="fp-reset-token"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Reset Token
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="fp-reset-token"
                  name="fp_reset_token"
                  required
                  type="text"
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  data-testid="reset-token-input"
                  value={token}
                  onChange={(e) => setTokenOverride(e.target.value)}
                  placeholder="Paste the reset token from your email"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 font-mono text-xs text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="fp-reset-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="fp-reset-password"
                  name="fp_new_password"
                  required
                  type="password"
                  autoComplete="new-password"
                  data-testid="reset-new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 10 chars, upper, lower, number, symbol"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                />
              </div>

              {/* 5-bar strength meter */}
              <div className="mt-2 space-y-1" data-testid="password-strength-meter">
                <div className="grid grid-cols-5 gap-1">
                  {[1, 2, 3, 4, 5].map((bar) => (
                    <span
                      key={bar}
                      className={`h-1.5 rounded-full transition-colors ${
                        strength.score >= bar && newPassword.length > 0
                          ? strength.color
                          : "bg-slate-200 dark:bg-[#1E3354]"
                      }`}
                    />
                  ))}
                </div>
                {newPassword.length > 0 && (
                  <p className="text-[11px] font-medium text-slate-500">
                    Strength: <span className="font-semibold text-slate-700 dark:text-slate-200">{strength.label}</span>
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="fp-reset-confirm"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="fp-reset-confirm"
                  name="fp_confirm_password"
                  required
                  type="password"
                  autoComplete="new-password"
                  data-testid="reset-confirm-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                data-testid="reset-error"
                className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              data-testid="reset-submit-button"
              disabled={busy}
              className="flex w-full items-center justify-center rounded-xl bg-[#0B1E3B] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#16335F] disabled:opacity-60 cursor-pointer"
            >
              {busy ? "Updating password..." : "Reset Password"}
            </button>
          </form>
        )}

        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
