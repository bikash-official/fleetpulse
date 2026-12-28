"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, KeyRound, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

export default function SecurityPage() {
  const mfaRes = useApiResource<{ enabled: boolean; email: string | null; sessionTimeoutMin: number; backupCodesRemaining: number }>("/api/security/2fa/status");
  const sessRes = useApiResource<{ timeoutMin: number; sessions: Array<{ id: string; deviceInfo: string | null; ipAddress: string | null; lastActiveAt: string }> }>("/api/security/sessions");
  const wlRes = useApiResource<{ enabled: boolean; ips: string[] }>("/api/security/ip-whitelist");
  const mfa = mfaRes.data;
  const sess = sessRes.data;
  const wl = wlRes.data;
  const mutateMfa = mfaRes.mutate;
  const mutateSess = sessRes.mutate;
  const mutateWl = wlRes.mutate;

  const [setupData, setSetupData] = useState<{ secret: string; qrDataUrl: string; backupCodes: string[] } | null>(null);
  const [code, setCode] = useState("");
  const [ipText, setIpText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const start2fa = async () => {
    const res = await fuelFetchJson<{ secret: string; qrDataUrl: string; backupCodes: string[] }>("/api/security/2fa/setup", { method: "POST" });
    setSetupData(res);
  };

  const verify2fa = async () => {
    try {
      await fuelFetchJson("/api/security/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      setNotice("Two-Factor Authentication (TOTP) enabled.");
      setSetupData(null); setCode("");
      await mutateMfa();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Invalid code.");
    }
  };

  const disable2fa = async () => {
    await fuelFetchJson("/api/security/2fa/disable", { method: "POST" });
    setNotice("2FA disabled.");
    await mutateMfa();
  };

  const saveTimeout = async (min: number) => {
    await fuelFetchJson("/api/security/sessions/timeout", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timeoutMin: min }),
    });
    setNotice(`Session timeout updated to ${min === 0 ? "Never" : `${min} min`}.`);
    await mutateSess();
  };

  const saveWhitelist = async (enabled: boolean) => {
    const ips = ipText ? ipText.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) : (wl?.ips ?? []);
    await fuelFetchJson("/api/security/ip-whitelist", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled, ips }),
    });
    setNotice(`IP whitelisting ${enabled ? "enabled" : "disabled"}.`);
    await mutateWl();
  };

  const exportMyData = async () => {
    const res = await fetchWithAuthRetry("/api/security/export-my-data", DEFAULT_TENANT_ID);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-my-data-export.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="Enterprise Security & Privacy" subtitle="TOTP 2FA/MFA, session management, Privacy Act data export & IP whitelisting">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Security" }]}
        title="Security & Compliance Center"
        badge="Phase 7"
        description="Harden admin access with authenticator 2FA, manage active sessions, export personal data, and configure IP allowlists."
        actions={
          <Link href="/audit-logs" className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white">Open Audit Logs</Link>
        }
      />

      <ResourceStatusBanner resources={[mfaRes, sessRes, wlRes]} />
      {notice && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-900">{notice}</div>}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 2FA */}
        <section className="fp-card space-y-3 p-5 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold"><KeyRound className="h-4 w-4 text-[#1D4ED8]" /> Two-Factor Authentication (TOTP)</h2>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${mfa?.enabled ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>
              {mfa?.enabled ? "ENABLED" : "DISABLED"}
            </span>
          </div>
          <p className="text-slate-500">Works with Google Authenticator, Authy, or 1Password. Required for platform admin roles.</p>
          {!mfa?.enabled && !setupData && (
            <button type="button" onClick={() => void start2fa()} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">Start 2FA Setup</button>
          )}
          {mfa?.enabled && (
            <button type="button" onClick={() => void disable2fa()} className="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 cursor-pointer">Disable 2FA</button>
          )}
          {setupData && (
            <div className="space-y-3 rounded-xl border bg-slate-50 p-4 dark:border-[#1E3354] dark:bg-[#10213A]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={setupData.qrDataUrl} alt="TOTP QR code" width={144} height={144} className="h-36 w-36 rounded bg-white p-1" />
              <div className="font-mono text-[11px]">Secret: <strong>{setupData.secret}</strong></div>
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {setupData.backupCodes.map((c) => <span key={c} className="rounded bg-white px-2 py-0.5 border">{c}</span>)}
              </div>
              <div className="flex gap-2">
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" className="w-36 rounded-lg border px-3 py-1.5 font-mono dark:bg-[#0F1E35]" />
                <button type="button" onClick={() => void verify2fa()} className="rounded-lg bg-[#22c55e] px-4 py-1.5 font-bold text-white cursor-pointer">Verify &amp; Enable</button>
              </div>
            </div>
          )}
        </section>

        {/* Privacy Export */}
        <section className="fp-card space-y-3 p-5 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-bold"><ShieldCheck className="h-4 w-4 text-[#22c55e]" /> Privacy Act 1988 / GDPR Data Export</h2>
          <p className="text-slate-500">Export your profile, workspace metadata, audit trail, and access logs as structured JSON. Account deletions retain encrypted backups for 30 days.</p>
          <button type="button" onClick={() => void exportMyData()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Export My Data (JSON)
          </button>
        </section>

        {/* Sessions */}
        <section className="fp-card space-y-3 p-5 text-xs">
          <h2 className="text-sm font-bold">Session Management &amp; Timeout</h2>
          <div className="flex flex-wrap gap-1.5">
            {[15, 30, 60, 0].map((m) => (
              <button key={m} type="button" onClick={() => void saveTimeout(m)} className={`rounded-lg px-3 py-1 font-semibold cursor-pointer ${sess?.timeoutMin === m ? "bg-[#0B1E3B] text-white" : "border bg-white dark:bg-[#10213A]"}`}>
                {m === 0 ? "Never" : `${m} min`}
              </button>
            ))}
          </div>
          {(sess?.sessions ?? []).length === 0 ? (
            <p className="text-slate-500">Current JWT session is active. Additional multi-device sessions appear here when logged in.</p>
          ) : (
            <div className="space-y-1.5">
              {(sess?.sessions ?? []).map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg bg-slate-50 p-2.5 dark:bg-[#10213A]">
                  <span>{s.deviceInfo ?? "Browser"} · <span className="font-mono">{s.ipAddress ?? "—"}</span></span>
                  <button type="button" onClick={() => void fuelFetchJson(`/api/security/sessions/${s.id}`, { method: "DELETE" }).then(() => mutateSess())} className="text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* IP Whitelist */}
        <section className="fp-card space-y-3 p-5 text-xs">
          <h2 className="flex items-center gap-2 text-sm font-bold"><Lock className="h-4 w-4 text-[#f59e0b]" /> IP Whitelisting (Enterprise)</h2>
          <textarea rows={3} value={ipText} onChange={(e) => setIpText(e.target.value)} placeholder={(wl?.ips ?? []).join("\n") || "203.0.113.10\n198.51.100.0/24"} className="w-full rounded-lg border p-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
          <div className="flex gap-2">
            <button type="button" onClick={() => void saveWhitelist(true)} className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer">Save &amp; Enable</button>
            <button type="button" onClick={() => void saveWhitelist(false)} className="rounded-lg border px-3.5 py-1.5 font-semibold cursor-pointer">Disable</button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
