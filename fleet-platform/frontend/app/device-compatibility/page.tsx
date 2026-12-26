"use client";

import { useState } from "react";
import useSWR from "swr";
import { AlertTriangle, Cpu, Radio, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { fuelFetchJson } from "@/lib/fuel-api";

interface CompatDevice {
  id: string;
  manufacturer: string;
  model: string;
  protocol: string;
  defaultPort: number;
  transports: string[];
  recommendedPort: number;
  intervalSec: number;
  cellular: string;
  smsCommands: string[];
  limitations: string[];
  verificationStatus: string;
  hardwareStatus: string;
}

export default function DeviceCompatibilityPage() {
  const [search, setSearch] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [protocol, setProtocol] = useState("");

  const qs = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(protocol ? { protocol } : {}),
  }).toString();

  const { data = [], isLoading, error } = useSWR<CompatDevice[]>(
    `/api/device-compatibility/supported-devices?${qs}`,
    fuelFetchJson,
  );

  return (
    <AppShell title="Device Compatibility Catalog" subtitle="Supported GPS trackers, protocols, TCP/UDP ports, AU cellular bands & configuration commands">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices", href: "/devices" }, { label: "Compatibility" }]}
        title="Device Compatibility Catalog"
        badge="8 Models"
        description="Reference guide for FleetPulse native adapters (Teltonika, Concox) and Traccar 6.18.1 bridge protocols."
      />

      <div className="fp-card flex flex-wrap gap-3 p-3 text-xs">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search manufacturer, model, 4G/Cat-M1..." className="w-full rounded-lg border py-1.5 pl-8 pr-3 dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <select aria-label="Filter by manufacturer" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Manufacturers</option>
          <option value="Teltonika">Teltonika</option>
          <option value="Concox">Concox</option>
          <option value="Queclink">Queclink</option>
          <option value="CalAmp">CalAmp</option>
          <option value="Ruptela">Ruptela</option>
        </select>
        <select aria-label="Filter by protocol" value={protocol} onChange={(e) => setProtocol(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Protocols</option>
          <option value="teltonika">teltonika</option>
          <option value="concox">concox</option>
          <option value="queclink">queclink</option>
          <option value="calamp">calamp</option>
          <option value="ruptela">ruptela</option>
        </select>
      </div>

      {isLoading ? (
        <div className="fp-card"><SkeletonTableRows rows={5} /></div>
      ) : error ? (
        <div className="fp-card p-6 text-xs text-red-700">{error.message}</div>
      ) : data.length === 0 ? (
        <div className="fp-card p-4"><EmptyState title="No devices match" description="Clear search or filter options above." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {data.map((d) => (
            <article key={d.id} className="fp-card space-y-3 p-5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1E3B] text-white">
                    <Cpu className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-[#0B1E3B] dark:text-white">{d.manufacturer} {d.model}</h2>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">{d.cellular}</p>
                  </div>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                  {d.hardwareStatus}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold dark:bg-[#10213A]">
                  <Radio className="h-3 w-3" aria-hidden="true" /> {d.protocol} · :{d.recommendedPort}
                </span>
                <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold dark:bg-[#10213A]">{d.transports.join(" / ")}</span>
                <span className="rounded bg-sky-50 px-2 py-0.5 font-semibold text-sky-900 dark:bg-sky-950/50 dark:text-sky-200">{d.verificationStatus}</span>
              </div>

              <div className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                {d.smsCommands.map((cmd, i) => (
                  <div key={i}>{cmd}</div>
                ))}
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{d.limitations.join(" ")}</span>
              </div>
            </article>
          ))}
        </div>
      )}
    </AppShell>
  );
}
