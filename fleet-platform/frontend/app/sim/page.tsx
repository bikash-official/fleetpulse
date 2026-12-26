"use client";

import { useState } from "react";
import useSWR from "swr";
import { Radio, ShieldAlert } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface SimItem {
  id: string;
  iccid: string;
  msisdn: string | null;
  apn: string;
  status: string;
  trackingMode: string;
  monthlyDataMb: number;
  consentStatus: string;
  carrier: { name: string; code: string; apiMode: string };
  vehicle: { registrationNumber: string } | null;
}

export default function SimManagementPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/sim/resources", (p: string) =>
    fuelFetchJson<{ notice: string; summary: { total: number; active: number; consentGranted: number; consentRevoked: number }; resources: SimItem[] }>(p),
  );
  const { data: logs, mutate: mutateLogs } = useSWR("/api/sim/logs", (p: string) =>
    fuelFetchJson<Array<{ id: string; provider: string; mode: string; accuracyM: number | null; status: string; errorMessage: string | null; requestedAt: string; simResource: { iccid: string } }>>(p),
  );
  const [notice, setNotice] = useState<string | null>(null);

  const toggleConsent = async (sim: SimItem) => {
    const next = sim.consentStatus === "GRANTED" ? "REVOKED" : "GRANTED";
    await fuelFetchJson(`/api/sim/resources/${sim.id}/consent`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    setNotice(`SIM ${sim.iccid} consent set to ${next} (logged to AuditLog).`);
    await mutate();
  };

  const mockLocate = async (sim: SimItem) => {
    try {
      const res = await fuelFetchJson<{ accuracyLabel: string }>(`/api/sim/resources/${sim.id}/locate`, { method: "POST" });
      setNotice(`Mock lookup complete: ${res.accuracyLabel}`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Blocked.");
    }
    await mutateLogs();
  };

  return (
    <AppShell title="SIM & Carrier Management" subtitle="IoT SIM inventory, consent gates & approximate cell-location logs (MOCK)">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "SIM Management" }]}
        title="SIM Resources & Consent"
        badge="Carrier API: MOCK"
        description={data?.notice ?? "Manage IoT SIM resources, carrier configurations, location consent, and approximate cell-tower lookup history."}
      />

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <span><strong>Accuracy & Consent Rule:</strong> SIM-network lookups return approximate cell-tower radius only — never precise GPS, telemetry, or remote control. Live carrier API requests remain disabled in dev.</span>
      </div>

      {notice && <div className="rounded-lg bg-sky-50 px-4 py-2 text-xs font-medium text-sky-900">{notice}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total SIMs", value: data?.summary.total ?? 0, accent: "#0B1E3B", icon: Radio },
          { label: "Active", value: data?.summary.active ?? 0, accent: "#10B981" },
          { label: "Consent Granted", value: data?.summary.consentGranted ?? 0, accent: "#2563EB" },
          { label: "Consent Revoked", value: data?.summary.consentRevoked ?? 0, accent: "#ef4444" },
        ]}
      />

      <DataTable
        title="SIM Resources"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.resources ?? []}
        columns={[
          { key: "iccid", header: "ICCID", render: (s) => <span className="font-mono text-[11px]">{s.iccid}</span> },
          { key: "carrier", header: "Carrier", render: (s) => `${s.carrier.name} (${s.carrier.apiMode})` },
          { key: "veh", header: "Vehicle", render: (s) => s.vehicle?.registrationNumber ?? "Unassigned" },
          { key: "mode", header: "Location Mode", render: (s) => <span className="text-[10.5px] font-semibold text-amber-800">{s.trackingMode}</span> },
          { key: "data", header: "Usage (MB)", align: "right", render: (s) => s.monthlyDataMb },
          { key: "consent", header: "Consent", render: (s) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.consentStatus === "GRANTED" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{s.consentStatus}</span> },
          {
            key: "act", header: "Actions", align: "right",
            render: (s) => (
              <div className="inline-flex gap-1.5">
                <button type="button" onClick={() => toggleConsent(s)} className="rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer">
                  {s.consentStatus === "GRANTED" ? "Revoke" : "Grant"}
                </button>
                <button type="button" onClick={() => mockLocate(s)} className="rounded bg-[#0B1E3B] px-2 py-1 text-[10.5px] font-semibold text-white cursor-pointer">
                  Test Approx Locate
                </button>
              </div>
            ),
          },
        ]}
      />

      <DataTable
        title="Location Request History"
        rows={logs ?? []}
        columns={[
          { key: "at", header: "Requested", render: (l) => l.requestedAt.slice(0, 16).replace("T", " ") },
          { key: "sim", header: "SIM", render: (l) => <span className="font-mono text-[11px]">{l.simResource.iccid}</span> },
          { key: "prov", header: "Provider / Mode", render: (l) => `${l.provider} (${l.mode})` },
          { key: "acc", header: "Accuracy", align: "right", render: (l) => (l.accuracyM ? `~${l.accuracyM} m` : "—") },
          { key: "st", header: "Status", render: (l) => l.status },
          { key: "err", header: "Note", render: (l) => l.errorMessage ?? "—" },
        ]}
      />
    </AppShell>
  );
}
