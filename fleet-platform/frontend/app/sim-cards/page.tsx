"use client";

import { useState } from "react";
import useSWR from "swr";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface SimCardRow {
  id: string;
  iccid: string;
  imsi: string | null;
  carrier: string;
  apn: string;
  dataLimitMb: number;
  dataUsedMb: number;
  usagePct: number;
  over80Alert: boolean;
  status: string;
  assignedToDevice: { imei: string; model: string | null; vehicle: { registrationNumber: string } | null } | null;
}

export default function SimCardsPage() {
  const { data = [], isLoading, error, mutate } = useSWR<SimCardRow[]>("/api/onboarding/sim-cards", fuelFetchJson);
  const [iccid, setIccid] = useState("");
  const [carrier, setCarrier] = useState("1NCE");
  const [limitMb, setLimitMb] = useState("500");

  const addSim = async (e: React.FormEvent) => {
    e.preventDefault();
    await fuelFetchJson("/api/onboarding/sim-cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ iccid, carrier, dataLimitMb: Number(limitMb) }),
    });
    setIccid("");
    await mutate();
  };

  const over80 = data.filter((s) => s.over80Alert).length;
  const active = data.filter((s) => s.status === "ACTIVE").length;

  return (
    <AppShell title="SIM Card Management" subtitle="AU IoT carriers (Telstra, Optus, Vodafone, 1NCE), APN config & data usage alerts">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices", href: "/devices" }, { label: "SIM Cards" }]}
        title="SIM Card Management"
        badge="Phase 1"
        description="Track ICCID/IMSI inventory, carrier APN settings, and receive automatic alerts when SIM usage exceeds 80%."
      />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total SIMs", value: data.length, accent: "#0B1E3B" },
          { label: "Active", value: active, accent: "#22c55e" },
          { label: ">80% Data Alerts", value: over80, accent: "#ef4444" },
          { label: "Suspended / Expired", value: data.length - active, accent: "#f59e0b" },
        ]}
      />

      <section className="fp-card p-5">
        <h2 className="text-sm font-semibold">SIM Data Usage (% of Monthly Limit)</h2>
        <div className="mt-3 h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.slice(0, 12).map((s) => ({ name: s.iccid.slice(-5), usagePct: s.usagePct, over80: s.over80Alert }))}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis unit="%" tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip unit="%" />} />
              <Bar dataKey="usagePct" name="Usage" radius={[6, 6, 0, 0]}>
                {data.slice(0, 12).map((s) => (
                  <Cell key={s.id} fill={s.over80Alert ? "#ef4444" : "#1D4ED8"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <form onSubmit={(e) => void addSim(e)} className="fp-card flex flex-wrap items-end gap-3 p-4 text-xs">
        <label className="flex-1 min-w-[200px]">
          <span className="inline-flex items-center gap-1.5">ICCID * <PrivacyLockBadge label="End-to-end encrypted (AES-256-GCM)" /></span>
          <input required minLength={15} value={iccid} onChange={(e) => setIccid(e.target.value)} placeholder="8988228066600049999" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <label>Carrier<select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="mt-1 block rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"><option>Telstra IoT</option><option>Optus IoT</option><option>Vodafone IoT</option><option>1NCE</option></select></label>
        <label className="w-28">Limit (MB)<input type="number" value={limitMb} onChange={(e) => setLimitMb(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
        <button type="submit" className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Add SIM</button>
      </form>

      <DataTable
        title="SIM Inventory"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data}
        columns={[
          { key: "iccid", header: "ICCID", render: (r) => <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold">{r.iccid}<PrivacyLockBadge /></span> },
          { key: "carrier", header: "Carrier", render: (r) => r.carrier },
          { key: "apn", header: "APN", render: (r) => <span className="font-mono text-[11px]">{r.apn}</span> },
          {
            key: "usage",
            header: "Data Used / Limit",
            render: (r) => (
              <div className="w-36">
                <div className="flex justify-between text-[10px] tabular-nums">
                  <span>{r.dataUsedMb} / {r.dataLimitMb} MB</span>
                  <span className={r.over80Alert ? "font-bold text-red-600" : ""}>{r.usagePct}%</span>
                </div>
                <div className="mt-0.5 h-1.5 rounded-full bg-slate-100 dark:bg-[#162C4D]">
                  <div className={`h-full rounded-full ${r.over80Alert ? "bg-red-500" : "bg-[#1D4ED8]"}`} style={{ width: `${Math.min(100, r.usagePct)}%` }} />
                </div>
              </div>
            ),
          },
          { key: "status", header: "Status", render: (r) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{r.status}</span> },
          { key: "dev", header: "Assigned Device", render: (r) => r.assignedToDevice ? <span className="font-mono text-[11px]">{r.assignedToDevice.imei}</span> : "Unassigned" },
        ]}
      />
    </AppShell>
  );
}
