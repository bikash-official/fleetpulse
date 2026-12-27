"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface DeviceMapping {
  manufacturer: string;
  models: string[];
  protocol: string;
  decoder: "NATIVE" | "TRACCAR_BRIDGE" | "UNINTEGRATED";
  adapterFile: string | null;
  transport: string;
  defaultPort: number;
  nativeInternalPort: number | null;
  capabilities: string[];
  verificationStatus: string;
  hardwareStatus: string;
  notes: string;
}

const DECODER_BADGE: Record<DeviceMapping["decoder"], string> = {
  NATIVE: "bg-emerald-50 text-emerald-700",
  TRACCAR_BRIDGE: "bg-amber-50 text-amber-800",
  UNINTEGRATED: "bg-slate-200 text-slate-700",
};

export default function DeviceTypeMappingPage() {
  const [search, setSearch] = useState("");
  const [decoderFilter, setDecoderFilter] = useState<"ALL" | DeviceMapping["decoder"]>("ALL");

  const { data = [], isLoading, error } = useSWR<DeviceMapping[]>(
    "/api/device-compatibility/mappings",
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const filtered = data.filter((m) => {
    if (decoderFilter !== "ALL" && m.decoder !== decoderFilter) return false;
    if (!search.trim()) return true;
    return `${m.manufacturer} ${m.models.join(" ")} ${m.protocol} ${m.capabilities.join(" ")}`
      .toLowerCase()
      .includes(search.toLowerCase());
  });

  return (
    <AppShell title="Device Type Mapping" subtitle="Manufacturer → Model → Protocol → Decoder → Port → Capabilities">
      <PageHeader
        breadcrumbs={[{ label: "Devices", href: "/devices" }, { label: "Device Type Mapping" }]}
        title="Device Type Mapping"
        description="Explicit mapping keeping protocol decoders isolated and normalizing accepted packets into FleetPulse's canonical telemetry model."
        actions={
          <div className="flex gap-2">
            <Link href="/device-compatibility" className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Compatibility Catalog</Link>
            <Link href="/troubleshooting" className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white">Troubleshoot</Link>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search manufacturer, model, protocol..." className="w-64 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        {(["ALL", "NATIVE", "TRACCAR_BRIDGE", "UNINTEGRATED"] as const).map((f) => (
          <button key={f} type="button" onClick={() => setDecoderFilter(f)} className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${decoderFilter === f ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            {f.replace("_", " ")}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          Failed to load protocol mappings: {error instanceof Error ? error.message : "Backend unavailable."}
        </div>
      )}

      <div className="grid gap-4">
        {isLoading ? (
          <div className="fp-card p-8 text-center text-xs text-slate-500">Loading protocol mappings...</div>
        ) : filtered.map((m) => (
          <article key={`${m.manufacturer}-${m.protocol}`} className="fp-card space-y-3 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">{m.manufacturer}</h2>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${DECODER_BADGE[m.decoder]}`}>
                    {m.decoder}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] dark:bg-[#10213A]">
                    {m.protocol} · {m.transport} :{m.defaultPort}{m.nativeInternalPort ? ` (internal :${m.nativeInternalPort})` : ""}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Models: <strong>{m.models.join(", ")}</strong>
                </p>
              </div>
              <div className="text-right text-[10.5px]">
                <div className="font-semibold text-slate-700 dark:text-slate-200">{m.verificationStatus}</div>
                <div className="text-amber-700 dark:text-amber-400">{m.hardwareStatus}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {m.capabilities.map((cap) => (
                <span key={cap} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10px] dark:border-[#1E3354] dark:bg-[#10213A]">
                  {cap}
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>{m.notes}</span>
              {m.adapterFile && <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] dark:bg-[#10213A]">{m.adapterFile}</code>}
            </div>
          </article>
        ))}
      </div>
    </AppShell>
  );
}
