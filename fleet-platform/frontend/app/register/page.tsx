"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Activity, ArrowRight, Building2, ShieldCheck } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    companyName: "",
    abn: "",
    gstRegistered: true,
    name: "",
    email: "",
    password: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.message ?? "Registration failed.");
        return;
      }
      window.localStorage.setItem("fleetpulse_access_token", data.accessToken);
      window.localStorage.setItem("fleetpulse_refresh_token", data.refreshToken);
      window.localStorage.setItem("fleetpulse_user", JSON.stringify(data.user));
      router.push("/dashboard");
    } catch {
      setError("FleetPulse API is unreachable.");
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1D4ED8] focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-white";

  return (
    <div className="grid min-h-screen grid-cols-1 bg-white lg:grid-cols-2 dark:bg-[#071222]">
      <div className="flex flex-col justify-between bg-[#0B1E3B] p-10 text-white lg:p-14">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#2563EB] to-[#0EA5E9]">
            <Activity className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight">FleetPulse</div>
            <div className="text-xs text-sky-300/80">Multi-Tenant SaaS Onboarding</div>
          </div>
        </div>

        <div className="my-10 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-sky-200">
            <Building2 className="h-3.5 w-3.5" /> Australia Launch Ready
          </div>
          <h2 className="text-3xl font-bold leading-tight tracking-tight">
            Launch your isolated fleet workspace in 30 seconds.
          </h2>
          <ul className="space-y-3 text-sm text-slate-300">
            <li>• Dedicated tenant isolation with JWT-derived workspace keys</li>
            <li>• ATO ABN validation &amp; 10% GST tax invoices built in</li>
            <li>• NHVR fatigue rules enforced on every Electronic Work Diary entry</li>
            <li>• Sydney (ap-southeast-2) data residency for Privacy Act compliance</li>
          </ul>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-300">
          <ShieldCheck className="h-4 w-4 text-[#22c55e]" />
          Passwords encrypted with bcrypt (12 salt rounds).
        </div>
      </div>

      <div className="flex items-center justify-center p-8 lg:p-14">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Create your FleetPulse tenant
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Start tracking vehicles across Sydney, Nepal, India, and global corridors.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Company Name
              </label>
              <input
                required
                placeholder="e.g. Pacific Freight Pty Ltd"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Australian Business Number (ABN, optional)
              </label>
              <input
                placeholder="51 824 753 556"
                value={form.abn}
                onChange={(e) => setForm({ ...form, abn: e.target.value })}
                className={`${inputCls} tabular-nums`}
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.gstRegistered}
                onChange={(e) => setForm({ ...form, gstRegistered: e.target.checked })}
                className="accent-[#1D4ED8]"
              />
              <span>GST registered in Australia (10% GST added to tax invoices · 14-day free trial included)</span>
            </label>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Administrator Full Name
              </label>
              <input
                required
                placeholder="Jane Smith"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Work Email
              </label>
              <input
                required
                type="email"
                placeholder="jane@company.com.au"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Password (10+ chars, upper/lower/digit/symbol)
              </label>
              <input
                required
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className={inputCls}
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B1E3B] py-2.5 text-sm font-semibold text-white hover:bg-[#16335F] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? "Creating workspace..." : "Create Tenant Workspace"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="text-center text-xs text-slate-500">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-[#1D4ED8] hover:underline">
              Sign in
            </Link>{" "}
            ·{" "}
            <Link href="/terms" className="hover:underline">
              Terms &amp; Privacy
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
