"use client";

import useSWR from "swr";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Radio,
  RefreshCw,
  Satellite,
  Server,
  ShieldAlert,
  Signal,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";

interface GatewayMetrics {
  enabled: boolean;
  connectedSockets: number;
  packetsReceived: number;
  packetsValid: number;
  packetsInvalid: number;
  malformedFrames: number;
  authFailures: number;
  duplicatesDropped: number;
  outOfOrderAccepted: number;
  dbFailures: number;
  disconnections: number;
  avgProcessingLatencyMs: number;
  listeners: Array<{ protocol: string; port: number; listening: boolean }>;
}

interface GatewayProtocol {
  name: string;
  version: string;
  transport: string;
  defaultPort: number;
  devPort?: number;
  crc?: string;
  models: string[];
  status: string;
}

interface DeviceStatusRow {
  id: string;
  imei: string;
  protocol: string;
  registrationNumber: string | null;
  lastCommunicationAt: string | null;
  lastValidPositionAt: string | null;
  state: string;
  commAgeSec: number | null;
  posAgeSec: number | null;
  warnings: string[];
}

interface DeviceStatusesResponse {
  sampledDevices: number;
  counts: Record<string, number>;
  items: DeviceStatusRow[];
}

interface TelemetryHealthState {
  status: string;
  online: boolean;
  configured: boolean;
  authReady: boolean;
  version: string | null;
  newServer: boolean | null;
  latencyMs: number | null;
  detail: string;
}

const fetcher = async <T,>(path: string): Promise<T> => {
  const res = await fetchWithAuthRetry(path, DEFAULT_TENANT_ID, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Gateway API failed (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
};

const STATE_STYLES: Record<string, string> = {
  ONLINE: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  CONNECTING: "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  STALE_POSITION: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  NO_RECENT_COMM: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  GPS_UNAVAILABLE: "bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200",
  OFFLINE: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200",
  NEVER_CONNECTED: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  UNKNOWN: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
};

function formatAge(sec: number | null): string {
  if (sec === null) return "—";
  if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export default function GatewayObservabilityPage() {
  const {
    data: metrics,
    error: metricsError,
    isLoading: metricsLoading,
    mutate: refreshMetrics,
  } = useSWR<GatewayMetrics>("/api/gateway/metrics", fetcher, { refreshInterval: 10_000 });
  const {
    data: protocols,
    error: protocolsError,
    isLoading: protocolsLoading,
  } = useSWR<GatewayProtocol[]>("/api/gateway/protocols", fetcher);
  const {
    data: statuses,
    error: statusError,
    isLoading: statusLoading,
    mutate: refreshStatuses,
  } = useSWR<DeviceStatusesResponse>("/api/gateway/device-statuses", fetcher, { refreshInterval: 15_000 });
  const { data: engineHealth, mutate: refreshEngine } = useSWR<TelemetryHealthState>(
    "/api/telemetry/health",
    fetcher,
    { refreshInterval: 15_000 },
  );

  const refreshAll = () => {
    void refreshMetrics();
    void refreshStatuses();
    void refreshEngine();
  };

  return (
    <AppShell
      title="GPS Device Gateway"
      subtitle="TCP/HTTP protocol adapters, packet reliability guardrails, and separated communication vs GNSS health"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              metrics?.enabled
                ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Native TCP Listeners:{" "}
              {metrics?.enabled ? "Active (GATEWAY_ENABLED=true)" : "Standby (GATEWAY_ENABLED=false)"}
            </span>
          </div>
          {engineHealth && (
            <div
              title={engineHealth.detail}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                engineHealth.status === "CONNECTED"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : engineHealth.status === "AUTHENTICATION_REQUIRED"
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-red-300 bg-red-50 text-red-900"
              }`}
            >
              <Server className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Traccar Bridge: {engineHealth.status}
                {engineHealth.version ? ` (v${engineHealth.version})` : ""}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={refreshAll}
          className="inline-flex min-h-[36px] items-center gap-2 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh Data
        </button>
      </div>

      {/* Explicit hardware & architecture honesty notices */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1E3354] dark:bg-[#0E1E36]">
          <div className="flex items-start gap-3">
            <Satellite className="mt-0.5 h-4 w-4 shrink-0 text-[#0B1E3B] dark:text-sky-300" aria-hidden="true" />
            <div className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
              <p className="font-semibold text-[#0B1E3B] dark:text-white">
                How SIM-Based GPS Tracking Works
              </p>
              <p>
                <strong>GNSS receiver</strong> computes latitude/longitude from satellites.{" "}
                <strong>SIM card</strong> authenticates on the carrier network.{" "}
                <strong>Cellular data (APN)</strong> transports TCP/UDP/HTTP packets to FleetPulse.
                A SIM card alone does not provide GPS coordinates to the server.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800/80 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" aria-hidden="true" />
            <div className="space-y-1 text-xs text-amber-950 dark:text-amber-100">
              <p className="font-semibold">Simulator ≠ Real Hardware Verification</p>
              <p>
                Automated tests and <code>scripts/gps-simulator.mjs</code> verify framing, CRC,
                partial TCP reassembly, and guards only. Physical Teltonika/Concox devices over live
                carrier APNs remain <strong>UNVERIFIED</strong> until bench-tested.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Live Metrics KPI Grid */}
      {metricsError ? (
        <div className="fp-card flex flex-col items-center gap-2 p-8 text-center">
          <AlertCircle className="h-6 w-6 text-red-700" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">
            Unable to load gateway metrics
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{metricsError.message}</p>
          <button
            type="button"
            onClick={refreshAll}
            className="mt-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <section aria-label="Gateway Ingestion Metrics" className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Packets Received", value: metrics?.packetsReceived ?? 0, accent: "#1D4ED8", icon: Activity },
            { label: "Packets Valid", value: metrics?.packetsValid ?? 0, accent: "#22c55e", icon: CheckCircle2 },
            { label: "Malformed Frames", value: metrics?.malformedFrames ?? 0, accent: "#f59e0b", icon: ShieldAlert },
            { label: "Duplicates Dropped", value: metrics?.duplicatesDropped ?? 0, accent: "#64748b", icon: Cpu },
            { label: "Unknown IMEI Auth", value: metrics?.authFailures ?? 0, accent: "#ef4444", icon: AlertCircle },
            { label: "Avg Decode (ms)", value: metrics?.avgProcessingLatencyMs ?? 0, accent: "#0B1E3B", icon: Server },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="fp-card p-4"
                style={{ borderTopWidth: "3px", borderTopColor: card.accent }}
              >
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{card.label}</span>
                  <Icon className="h-3.5 w-3.5" style={{ color: card.accent }} aria-hidden="true" />
                </div>
                <div className="mt-2 text-2xl font-bold text-[#0B1E3B] tabular-nums dark:text-white">
                  {metricsLoading ? "—" : card.value}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Protocol Adapters Table */}
      <section className="fp-card overflow-hidden" aria-labelledby="protocol-adapters-heading">
        <div className="border-b border-slate-200 px-5 py-4 dark:border-[#1E3354]">
          <h2 id="protocol-adapters-heading" className="text-sm font-bold text-[#0B1E3B] dark:text-white">
            Protocol Adapters (Hybrid Ingestion Strategy)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
            Native TypeScript adapters handle flagship protocols with strict CRC verification; the external Apache 2.0 telemetry bridge remains available for 200+ legacy trackers.
          </p>
        </div>
        {protocolsLoading ? (
          <SkeletonTableRows rows={4} />
        ) : protocolsError ? (
          <div className="p-6 text-xs text-red-700 dark:text-red-300">{protocolsError.message}</div>
        ) : !protocols || protocols.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No protocol adapters registered" description="Start the backend gateway module to inspect supported hardware protocols." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Adapter</th>
                  <th className="px-4 py-2.5 font-semibold">Version</th>
                  <th className="px-4 py-2.5 font-semibold">Transport</th>
                  <th className="px-4 py-2.5 font-semibold">Public / Internal Port</th>
                  <th className="px-4 py-2.5 font-semibold">Listener</th>
                  <th className="px-4 py-2.5 font-semibold">Models</th>
                  <th className="px-4 py-2.5 font-semibold">Mode</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                {protocols.map((p) => {
                  const listener = metrics?.listeners.find((l) => l.protocol.toLowerCase() === p.name.toLowerCase());
                  const internalPort = listener?.port ?? p.devPort ?? null;
                  return (
                  <tr key={p.name} className="hover:bg-slate-50/70 dark:hover:bg-[#10213A]/50">
                    <td className="px-4 py-3 font-semibold text-[#0B1E3B] dark:text-white">{p.name}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{p.version}</td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{p.transport}</td>
                    <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-200">
                      :{p.defaultPort} / {internalPort ? `:${internalPort}` : "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                      {listener ? (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${listener.listening ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                          {listener.listening ? `LISTENING :${listener.port}` : "STANDBY"}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500">{p.crc ?? "External/HTTP"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-200">{p.models.join(", ")}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          p.status === "NATIVE_ADAPTER"
                            ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                            : "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 10-State Device Status Breakdown */}
      <section className="fp-card overflow-hidden" aria-labelledby="device-status-heading">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-[#1E3354]">
          <div>
            <h2 id="device-status-heading" className="text-sm font-bold text-[#0B1E3B] dark:text-white">
              Communication vs GNSS Health (10-State Engine)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              Separates <code>lastCommunicationAt</code> (cellular heartbeat) from <code>lastValidPositionAt</code> (GNSS fix). Showing up to 200 devices.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(statuses?.counts ?? {}).map(([state, count]) => (
              <span
                key={state}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  STATE_STYLES[state] ?? STATE_STYLES.UNKNOWN
                }`}
              >
                <Signal className="h-3 w-3" aria-hidden="true" />
                {state}: {count}
              </span>
            ))}
          </div>
        </div>

        {statusLoading ? (
          <SkeletonTableRows rows={6} />
        ) : statusError ? (
          <div className="p-6 text-xs text-red-700 dark:text-red-300">{statusError.message}</div>
        ) : !statuses || statuses.items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title="No trackers reporting yet"
              description="We haven't received any data from a tracker yet. Add a tracker and check the wiring."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">IMEI</th>
                  <th className="px-4 py-2.5 font-semibold">Vehicle</th>
                  <th className="px-4 py-2.5 font-semibold">Protocol</th>
                  <th className="px-4 py-2.5 font-semibold">State</th>
                  <th className="px-4 py-2.5 font-semibold">Last Comm</th>
                  <th className="px-4 py-2.5 font-semibold">Last Valid Fix</th>
                  <th className="px-4 py-2.5 font-semibold">Warnings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                {statuses.items.slice(0, 50).map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-[#10213A]/50">
                    <td className="px-4 py-2.5 font-mono text-slate-800 dark:text-slate-100">{d.imei}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#0B1E3B] dark:text-white">
                      {d.registrationNumber ?? "Unassigned"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">{d.protocol}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          STATE_STYLES[d.state] ?? STATE_STYLES.UNKNOWN
                        }`}
                      >
                        {d.state}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-700 dark:text-slate-200">
                      {formatAge(d.commAgeSec)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-700 dark:text-slate-200">
                      {formatAge(d.posAgeSec)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                      {d.warnings.length > 0 ? d.warnings.join(", ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
