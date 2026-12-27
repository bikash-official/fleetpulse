"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { AlertTriangle, Cpu, Radio, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { fuelFetchJson } from "@/lib/fuel-api";

interface EndpointDto {
  id: string;
  environment: "PROD" | "DEV";
  host: string;
  port: number;
  transport: "TCP" | "UDP" | "HTTP" | "HTTPS";
}

interface ProtocolFamilyDto {
  id: string;
  code: string;
  displayName: string;
  aliases: string[];
  engine: "NATIVE" | "TRACCAR_BRIDGE" | "PENDING";
  defaultTransport: string;
  defaultPort: number;
  status: string;
  endpoints: EndpointDto[];
  _count?: { models: number };
}

interface RegistryModelDto {
  id: string;
  brand: string;
  model: string;
  sku: string | null;
  protocol: string;
  defaultPort: number;
  cellular: string | null;
  bands: string | null;
  auBand28: boolean;
  auCompatible: boolean | null;
  lifecycleStatus: string;
  verificationNote: string | null;
  smsTemplates: string[] | null;
  limitations: string[] | null;
  protocolFamily?: {
    code: string;
    displayName: string;
    engine: string;
    defaultTransport: string;
    endpoints: EndpointDto[];
  } | null;
}

const STATUS_BADGE: Record<string, string> = {
  SERVER_PROTOCOL_VERIFIED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  PILOT_CERTIFIED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  UNVERIFIED_ON_BENCH: "bg-amber-100 text-amber-950 dark:bg-amber-950/60 dark:text-amber-200",
  SUPPLY_UNCONFIRMED: "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  END_OF_LIFE: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200",
  SPECIFICATION_ONLY: "bg-slate-100 text-slate-800 dark:bg-[#10213A] dark:text-slate-200",
};

export default function DeviceCompatibilityPage() {
  const [search, setSearch] = useState("");
  const [brand, setBrand] = useState("");
  const [protocol, setProtocol] = useState("");
  const [band28Only, setBand28Only] = useState(false);

  const qs = new URLSearchParams({
    ...(search ? { search } : {}),
    ...(brand ? { brand } : {}),
    ...(protocol ? { protocol } : {}),
    ...(band28Only ? { auBand28: "true" } : {}),
  }).toString();

  const { data: protocols = [] } = useSWR<ProtocolFamilyDto[]>("/api/protocols", fuelFetchJson);
  const { data: allModels = [] } = useSWR<RegistryModelDto[]>("/api/device-models", fuelFetchJson);
  const { data: models = [], isLoading, error } = useSWR<RegistryModelDto[]>(
    `/api/device-models?${qs}`,
    fuelFetchJson,
  );

  const brands = useMemo(
    () => Array.from(new Set(allModels.map((m) => m.brand))).sort(),
    [allModels],
  );

  return (
    <AppShell title="Device Compatibility Catalog" subtitle="Live Protocol Registry: supported GPS trackers, TCP/UDP/HTTP endpoints, AU Band 28 & lifecycle status">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices", href: "/devices" }, { label: "Compatibility" }]}
        title="Device Compatibility Catalog"
        badge={`${models.length} Models · ${protocols.length} Protocols`}
        description="Pulled dynamically from FleetPulse ProtocolFamily and IngestionEndpoint registry records."
      />

      <div className="fp-card flex flex-wrap items-center gap-3 p-3 text-xs">
        <label className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search manufacturer, model, SKU, cellular..." className="w-full rounded-lg border py-1.5 pl-8 pr-3 dark:border-[#1E3354] dark:bg-[#10213A]" />
        </label>
        <select aria-label="Filter by manufacturer" value={brand} onChange={(e) => setBrand(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Manufacturers</option>
          {brands.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select aria-label="Filter by protocol" value={protocol} onChange={(e) => setProtocol(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Protocols</option>
          {protocols.map((pf) => (
            <option key={pf.code} value={pf.code}>
              {pf.code} ({pf.engine === "NATIVE" ? "Native" : "Bridge"} · :{pf.defaultPort})
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
          <input type="checkbox" checked={band28Only} onChange={(e) => setBand28Only(e.target.checked)} />
          AU Band 28 only
        </label>
      </div>

      {isLoading ? (
        <div className="fp-card"><SkeletonTableRows rows={5} /></div>
      ) : error ? (
        <div className="fp-card p-6 text-xs text-red-700">{error.message}</div>
      ) : models.length === 0 ? (
        <div className="fp-card p-4"><EmptyState title="No devices match" description="Clear search or filter options above." /></div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {models.map((d) => {
            const prodEp =
              d.protocolFamily?.endpoints.find((e) => e.environment === "PROD" && e.transport === d.protocolFamily?.defaultTransport) ??
              d.protocolFamily?.endpoints.find((e) => e.environment === "PROD");
            const badgeCls = STATUS_BADGE[d.lifecycleStatus] ?? STATUS_BADGE.SPECIFICATION_ONLY;
            const sms = Array.isArray(d.smsTemplates) ? d.smsTemplates : [];
            const lims = Array.isArray(d.limitations) ? d.limitations : [];
            return (
              <article key={d.id} className="fp-card space-y-3 p-5 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1E3B] text-white">
                      <Cpu className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-[#0B1E3B] dark:text-white">{d.brand} {d.model}{d.sku ? ` · ${d.sku}` : ""}</h2>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">{d.cellular ?? d.bands ?? "Cellular TBD"}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                    {d.lifecycleStatus}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-mono font-semibold dark:bg-[#10213A]">
                    <Radio className="h-3 w-3" aria-hidden="true" /> {d.protocol} · {prodEp ? `${prodEp.host}:${prodEp.port}` : `:${d.defaultPort}`} ({prodEp?.transport ?? d.protocolFamily?.defaultTransport ?? "TCP"})
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold dark:bg-[#10213A]">
                    {d.protocolFamily?.engine === "NATIVE" ? "NATIVE" : "BRIDGE"}
                  </span>
                  {d.auBand28 && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                      AU Band 28
                    </span>
                  )}
                </div>

                {sms.length > 0 && (
                  <div className="rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
                    {sms.map((cmd, i) => (
                      <div key={i}>{cmd}</div>
                    ))}
                  </div>
                )}

                {(d.verificationNote || lims.length > 0) && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{[d.verificationNote, ...lims].filter(Boolean).join(" ")}</span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
