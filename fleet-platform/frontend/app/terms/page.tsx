"use client";

import { useState } from "react";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

const TERMS_VERSION = "v2.0-au-2026";

export default function TermsPage() {
  const [accepted, setAccepted] = useState(false);
  const [acceptedAt, setAcceptedAt] = useState<string | null>(null);

  const handleAccept = async () => {
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/settings/terms/accept`, {
      method: "POST",
      headers,
      body: JSON.stringify({ version: TERMS_VERSION }),
    });
    if (res.ok) {
      const data = await res.json();
      setAccepted(true);
      setAcceptedAt(data.acceptedAt);
    }
  };

  return (
    <AppShell
      title="Terms, Privacy & Australian Compliance"
      subtitle={`Version ${TERMS_VERSION} — FleetPulse SaaS terms of service, data residency, and driver monitoring notice`}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section className="fp-card space-y-5 p-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300 lg:col-span-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              1. Service Agreement &amp; Multi-Tenant Isolation
            </h2>
            <p className="mt-1.5">
              FleetPulse provides multi-tenant GPS telematics, vehicle diagnostics, and compliance analytics. Each organization operates in an isolated tenant workspace (tenantId scoped at API and database level). Subscriptions are billed monthly in Australian Dollars (AUD) plus 10% GST.
            </p>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              2. Australian Privacy Act 1988 &amp; Workplace Surveillance
            </h2>
            <p className="mt-1.5">
              Before assigning any driver to a monitored asset, fleet operators must provide transparent notice and capture consent acknowledging continuous GPS location, speed, ignition, and fatigue work-diary logging in accordance with NSW Workplace Surveillance Act 2005 and the Australian Privacy Principles (APPs).
            </p>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              3. NHVR Electronic Work Diary Compliance
            </h2>
            <p className="mt-1.5">
              FleetPulse E-Log enforces standard hours fatigue checks (max 12h driving, max 14h work, minimum 8h continuous rest per 24h cycle) and logs automatic violation alerts and amendment requests for roadside audit readiness.
            </p>
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              4. Remote Immobilization Safety
            </h2>
            <p className="mt-1.5">
              Authorized operators may only issue starter-relay immobilization commands when a vehicle is safely parked. Every remote command is logged to the immutable Command Audit Log with operator identity and timestamp.
            </p>
          </div>

          <div className="border-t border-slate-200 pt-4 dark:border-[#1E3354]">
            {accepted ? (
              <div className="inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Accepted {TERMS_VERSION} at {acceptedAt?.slice(0, 19).replace("T", " ")} UTC
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleAccept()}
                className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
              >
                Acknowledge &amp; Accept Terms ({TERMS_VERSION})
              </button>
            )}
          </div>
        </section>

        <aside className="fp-card h-fit space-y-3 p-6">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldCheck className="h-5 w-5 text-[#22c55e]" />
            Data Residency Notice
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Primary PostgreSQL and telemetry archives for Australian launch tenants are configured for <strong>Sydney (ap-southeast-2)</strong>.
          </p>
          <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
            <div><strong>GST Rate:</strong> 10% (ATO Compliant)</div>
            <div><strong>ABN Validation:</strong> Mod-89 Checksum</div>
            <div><strong>Password Hashing:</strong> bcrypt (12 rounds)</div>
            <div><strong>Auth Tokens:</strong> Signed JWT with tenantId</div>
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
