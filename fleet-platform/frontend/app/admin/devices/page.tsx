"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import {
  Activity,
  Link2,
  Plus,
  RefreshCw,
  Truck,
  Unlink,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OutboxDlqPanel } from "@/components/admin/OutboxDlqPanel";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { VehicleTypeSearchSelect } from "@/components/VehicleTypeSearchSelect";
import { adminFetchJson } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { formatAuDateTime } from "@/lib/au-locale";

interface MonitoringRow {
  id: string;
  imeiMasked: string;
  deviceName: string | null;
  tenant: { id: string; name: string };
  vehicle: { id: string; registrationNumber: string; name: string } | null;
  model: string;
  protocol: string;
  publicPort: number | null;
  internalPort: number | null;
  connectionState: string;
  tcpConnected: boolean;
  registeredAt: string | null;
  authenticatedAt: string | null;
  lastHeartbeatAt: string | null;
  lastPacketAt: string | null;
  lastGpsFixAt: string | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
  lastSpeedKmh: number | null;
  lastIgnition: boolean | null;
  gsmSignal: number | null;
  lastError: string | null;
  offlineThresholdSec: number;
  dataSource: string;
}

interface TenantOption {
  id: string;
  name: string;
}

interface VehicleOption {
  id: string;
  registrationNumber: string;
  name: string;
  tenant: { id: string; name: string };
  device: { imeiMasked: string | null } | null;
}

interface ModelOption {
  id: string;
  brand: string;
  model: string;
  protocol: string;
  defaultPort: number;
  isActiveForCustomers?: boolean;
}

interface ConnectionTestResult {
  checkedAt: string;
  deviceId: string;
  imeiMasked: string;
  tenant: { id: string; name: string };
  vehicle: { id: string; registrationNumber: string } | null;
  protocol: string;
  model: string;
  publicHost: string;
  publicPort: number | null;
  internalPort: number | null;
  listenerActive: boolean;
  connectionState: string;
  tcpConnected: boolean;
  registeredAt: string | null;
  authenticatedAt: string | null;
  lastHeartbeatAt: string | null;
  lastPacketAt: string | null;
  lastGpsFixAt: string | null;
  lastPosition: { latitude: number; longitude: number; speedKmh: number; fixTime: string; dataSource: string } | null;
  gsmSignal: number | null;
  lastError: string | null;
  expectedIntervalSec: number;
  offlineThresholdSec: number;
  message: string;
}

const ALL_STATES = [
  "ALL",
  "ONLINE",
  "GPS_FIX_RECEIVED",
  "AUTHENTICATED",
  "REGISTERED",
  "CONNECTED",
  "AWAITING_CONNECTION",
  "STALE",
  "OFFLINE",
  "AUTH_FAILED",
  "PROTOCOL_ERROR",
  "NOT_CONFIGURED",
] as const;

const STATE_COLOR: Record<string, string> = {
  ONLINE: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  GPS_FIX_RECEIVED: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200",
  AUTHENTICATED: "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  REGISTERED: "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200",
  CONNECTED: "bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200",
  AWAITING_CONNECTION: "bg-indigo-50 text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200",
  STALE: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  OFFLINE: "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  AUTH_FAILED: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
  PROTOCOL_ERROR: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
  NOT_CONFIGURED: "bg-slate-100 text-slate-600 dark:bg-slate-900 dark:text-slate-300",
};

function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#1E3354]">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
          <button type="button" aria-label="Close modal" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

async function adminMutate<T>(path: string, method: "POST" | "PATCH", body?: unknown): Promise<T> {
  const res = await fetchWithAuthRetry(path, DEFAULT_TENANT_ID, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    let msg = `Request failed (HTTP ${res.status})`;
    try {
      const json = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(json.message)) msg = json.message.join("; ");
      else if (typeof json.message === "string") msg = json.message;
    } catch {
      // keep default
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

function fmtTs(v: string | null) {
  return formatAuDateTime(v);
}

export default function AdminDevicesPage() {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<string>("ALL");
  const [tenantFilter, setTenantFilter] = useState("");
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (search.trim()) qs.set("search", search.trim());
  if (stateFilter !== "ALL") qs.set("state", stateFilter);
  if (tenantFilter) qs.set("tenantId", tenantFilter);

  const { data, isLoading, error, mutate } = useSWR<{ total: number; stateCounts: Record<string, number>; items: MonitoringRow[] }>(
    `/api/admin/monitoring?${qs.toString()}`,
    (p: string) => adminFetchJson<{ total: number; stateCounts: Record<string, number>; items: MonitoringRow[] }>(p),
    { refreshInterval: 10_000 },
  );

  const { data: customersData } = useSWR<{ tenants: TenantOption[] }>(
    "/api/admin/customers",
    (p: string) => adminFetchJson<{ tenants: TenantOption[] }>(p),
  );
  const { data: models } = useSWR<ModelOption[]>(
    "/api/admin/device-models",
    (p: string) => adminFetchJson<ModelOption[]>(p),
  );
  const tenants = customersData?.tenants ?? [];

  // Create Vehicle Modal
  const [vehOpen, setVehOpen] = useState(false);
  const [vTenantId, setVTenantId] = useState("");
  const [vPlate, setVPlate] = useState("");
  const [vName, setVName] = useState("");
  const [vBranch, setVBranch] = useState("Sydney Metro Hub");
  const [vMake, setVMake] = useState("");
  const [vModel, setVModel] = useState("");
  const [vType, setVType] = useState<string>("CAR");

  const submitVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await adminMutate(`/api/admin/customers/${vTenantId}/vehicles`, "POST", {
        registrationNumber: vPlate.trim().toUpperCase(),
        name: vName.trim(),
        branchName: vBranch.trim() || undefined,
        make: vMake.trim() || undefined,
        model: vModel.trim() || undefined,
        vehicleType: vType || "UNKNOWN",
      });
      setFeedback({ tone: "success", text: `Created vehicle ${vPlate.trim().toUpperCase()}.` });
      setVehOpen(false);
      setVPlate(""); setVName(""); setVMake(""); setVModel(""); setVType("CAR");
      await mutate();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Failed to create vehicle." });
    } finally {
      setBusy(false);
    }
  };

  // Register Device Modal
  const [regOpen, setRegOpen] = useState(false);
  const [dTenantId, setDTenantId] = useState("");
  const [dImei, setDImei] = useState("");
  const [dModelId, setDModelId] = useState("");
  const [dName, setDName] = useState("");
  const [dSerial, setDSerial] = useState("");
  const [dVehicleId, setDVehicleId] = useState("");
  const [dSimIccid, setDSimIccid] = useState("");
  const [dCarrier, setDCarrier] = useState("Telstra IoT");
  const [dApn, setDApn] = useState("telstra.iot");
  const [dApnUser, setDApnUser] = useState("");
  const [dApnPass, setDApnPass] = useState("");
  const [dNotes, setDNotes] = useState("");

  const { data: tenantVehiclesData } = useSWR<{ vehicles: VehicleOption[] }>(
    regOpen && dTenantId ? `/api/admin/vehicles?tenantId=${encodeURIComponent(dTenantId)}&pageSize=200` : null,
    (p: string) => adminFetchJson<{ vehicles: VehicleOption[] }>(p),
  );

  const submitDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await adminMutate<{
        imeiMasked: string;
        installationConfig: { serverHost: string; publicPort: number; internalPort: number | null; transport: string; protocol: string };
      }>(`/api/admin/customers/${dTenantId}/devices`, "POST", {
        imei: dImei.trim(),
        modelId: dModelId,
        deviceName: dName.trim() || undefined,
        serialNumber: dSerial.trim() || undefined,
        vehicleId: dVehicleId || undefined,
        notes: dNotes.trim() || undefined,
        ...(dSimIccid.trim()
          ? {
              sim: {
                iccid: dSimIccid.trim(),
                carrier: dCarrier,
                apn: dApn.trim() || "telstra.iot",
                apnUser: dApnUser.trim() || undefined,
                apnPassword: dApnPass || undefined,
              },
            }
          : {}),
      });
      setFeedback({
        tone: "success",
        text: `Registered ${res.imeiMasked}. Configure device to ${res.installationConfig.serverHost}:${res.installationConfig.publicPort} (${res.installationConfig.transport}/${res.installationConfig.protocol}).`,
      });
      setRegOpen(false);
      setDImei(""); setDName(""); setDSerial(""); setDVehicleId(""); setDSimIccid(""); setDApnUser(""); setDApnPass(""); setDNotes("");
      await mutate();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Device registration failed." });
    } finally {
      setBusy(false);
    }
  };

  // Pair / Reassign Modal
  const [pairTarget, setPairTarget] = useState<MonitoringRow | null>(null);
  const [pairMode, setPairMode] = useState<"pair" | "reassign">("pair");
  const [pairVehicleId, setPairVehicleId] = useState("");
  const [pairReason, setPairReason] = useState("");

  const { data: pairVehiclesData } = useSWR<{ vehicles: VehicleOption[] }>(
    pairTarget ? `/api/admin/vehicles?tenantId=${encodeURIComponent(pairTarget.tenant.id)}&pageSize=200` : null,
    (p: string) => adminFetchJson<{ vehicles: VehicleOption[] }>(p),
  );

  const submitPair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pairTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      await adminMutate(`/api/admin/devices/${pairTarget.id}/${pairMode}`, "POST", {
        vehicleId: pairVehicleId,
        reason: pairReason.trim() || undefined,
      });
      setFeedback({ tone: "success", text: `${pairMode === "reassign" ? "Reassigned" : "Paired"} ${pairTarget.imeiMasked}.` });
      setPairTarget(null);
      setPairVehicleId("");
      setPairReason("");
      await mutate();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Pairing failed." });
    } finally {
      setBusy(false);
    }
  };

  const handleUnpair = async (row: MonitoringRow) => {
    setBusy(true);
    setFeedback(null);
    try {
      await adminMutate(`/api/admin/devices/${row.id}/unpair`, "POST", { reason: "UNPAIRED_FROM_MONITORING" });
      setFeedback({ tone: "success", text: `Unpaired ${row.imeiMasked}.` });
      await mutate();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Unpair failed." });
    } finally {
      setBusy(false);
    }
  };

  // Connection Test Modal
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testOpen, setTestOpen] = useState(false);

  const runConnectionTest = async (row: MonitoringRow) => {
    setTestOpen(true);
    setTestResult(null);
    try {
      const res = await adminFetchJson<ConnectionTestResult>(`/api/admin/devices/${row.id}/connection-test`);
      setTestResult(res);
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Connection test failed." });
      setTestOpen(false);
    }
  };

  return (
    <AppShell
      title="Back Office · Devices & Live Monitoring"
      subtitle="11-state GPS monitoring, cross-tenant vehicle/device provisioning, pairing, and live connection diagnostics"
    >
      <PageHeader
        breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Devices & Monitoring" }]}
        title="GPS Devices & 11-State Live Monitoring"
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => { setVTenantId(tenants[0]?.id ?? ""); setVehOpen(true); }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
            >
              <Truck className="h-3.5 w-3.5" /> Create Vehicle
            </button>
            <button
              type="button"
              onClick={() => { setDTenantId(tenants[0]?.id ?? ""); setDModelId(models?.[0]?.id ?? ""); setRegOpen(true); }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Register Device
            </button>
            <Link href="/settings/device-integration" className="rounded-lg border px-3 py-1.5 text-xs font-semibold">Registry</Link>
            <button type="button" onClick={() => void mutate()} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.tone === "error"
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-100"
              : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* State counts strip */}
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {Object.entries(data?.stateCounts ?? {}).map(([st, cnt]) => (
          <button
            key={st}
            type="button"
            onClick={() => { setStateFilter(stateFilter === st ? "ALL" : st); setPage(1); }}
            className={`rounded-full px-2.5 py-0.5 font-semibold cursor-pointer ${STATE_COLOR[st] ?? "bg-slate-100 text-slate-700"}`}
          >
            {st}: {cnt}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-2 text-xs">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search IMEI, plate, model, protocol..."
          className="w-64 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        />
        <select value={tenantFilter} onChange={(e) => { setTenantFilter(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Customers</option>
          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={stateFilter} onChange={(e) => { setStateFilter(e.target.value); setPage(1); }} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          {ALL_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <DataTable
        title="Live Monitoring (11-State Lifecycle)"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => void mutate()}
        rows={data?.items ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          {
            key: "imei",
            header: "IMEI (Masked)",
            render: (d) => (
              <div>
                <span className="inline-flex items-center gap-1 font-mono font-semibold">{d.imeiMasked}<PrivacyLockBadge /></span>
                {d.deviceName && <div className="text-[10px] text-slate-500">{d.deviceName}</div>}
              </div>
            ),
          },
          { key: "tenant", header: "Customer / Plate", render: (d) => <div><div className="font-semibold">{d.tenant.name}</div><div className="font-mono text-[11px] text-slate-500">{d.vehicle?.registrationNumber ?? "Unassigned"}</div></div> },
          { key: "proto", header: "Model / Ports", render: (d) => <div><div className="text-[11px] font-semibold">{d.model}</div><div className="font-mono text-[10px] text-slate-500">{d.protocol} pub:{d.publicPort ?? "—"} int:{d.internalPort ?? "—"}</div></div> },
          {
            key: "state",
            header: "State",
            render: (d) => (
              <div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATE_COLOR[d.connectionState] ?? "bg-slate-100 text-slate-600"}`}>{d.connectionState}</span>
                <div className="mt-0.5 text-[10px] text-slate-500">TCP: {d.tcpConnected ? "Open" : "Closed"} · {d.dataSource}</div>
              </div>
            ),
          },
          {
            key: "hb",
            header: "Auth / Packet / GPS",
            render: (d) => (
              <div className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                <div>HB: {fmtTs(d.lastHeartbeatAt)}</div>
                <div>GPS: {fmtTs(d.lastGpsFixAt)}</div>
              </div>
            ),
          },
          {
            key: "pos",
            header: "Coords / Telemetry",
            render: (d) => (
              <div className="font-mono text-[10px]">
                <div>{d.lastLatitude !== null && d.lastLongitude !== null ? `${d.lastLatitude.toFixed(4)}, ${d.lastLongitude.toFixed(4)}` : "—"}</div>
                <div className="text-slate-500">Spd:{d.lastSpeedKmh ?? "—"} Ign:{d.lastIgnition === null ? "—" : d.lastIgnition ? "ON" : "OFF"} GSM:{d.gsmSignal ?? "—"}</div>
              </div>
            ),
          },
          { key: "err", header: "Last Error", render: (d) => <span className="text-[11px] text-red-700 dark:text-red-300">{d.lastError ?? "—"}</span> },
          {
            key: "act",
            header: "Actions",
            align: "right",
            render: (d) => (
              <div className="inline-flex flex-wrap items-center justify-end gap-1">
                <button type="button" title="Test Connection" onClick={() => void runConnectionTest(d)} className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[10px] font-semibold text-sky-900 cursor-pointer">
                  <Activity className="h-3 w-3" /> Test
                </button>
                <button
                  type="button"
                  onClick={() => { setPairTarget(d); setPairMode(d.vehicle ? "reassign" : "pair"); setPairVehicleId(d.vehicle?.id ?? ""); }}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer"
                >
                  <Link2 className="h-3 w-3" /> {d.vehicle ? "Reassign" : "Pair"}
                </button>
                {d.vehicle && (
                  <button type="button" disabled={busy} onClick={() => void handleUnpair(d)} className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[10px] font-semibold text-red-700 cursor-pointer">
                    <Unlink className="h-3 w-3" /> Unpair
                  </button>
                )}
              </div>
            ),
          },
        ]}
      />

      <OutboxDlqPanel />

      {/* Create Vehicle Modal */}
      <Modal open={vehOpen} title="Create Customer Vehicle" onClose={() => setVehOpen(false)}>
        <form onSubmit={(e) => void submitVehicle(e)} className="space-y-3 text-xs">
          <label className="block font-semibold">Customer Tenant
            <select required value={vTenantId} onChange={(e) => setVTenantId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">Select customer...</option>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-semibold">Registration Plate
              <input required value={vPlate} onChange={(e) => setVPlate(e.target.value)} placeholder="NSW-901" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Vehicle Name
              <input required value={vName} onChange={(e) => setVName(e.target.value)} placeholder="Hilux Bench Unit" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Branch
              <input value={vBranch} onChange={(e) => setVBranch(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Make / Model
              <div className="mt-1 flex gap-2">
                <input value={vMake} onChange={(e) => setVMake(e.target.value)} placeholder="Toyota" className="w-1/2 rounded-lg border px-2 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
                <input value={vModel} onChange={(e) => setVModel(e.target.value)} placeholder="Hilux" className="w-1/2 rounded-lg border px-2 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </div>
            </label>
          </div>
          <VehicleTypeSearchSelect value={vType} onChange={setVType} />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setVehOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">{busy ? "Creating..." : "Create Vehicle"}</button>
          </div>
        </form>
      </Modal>

      {/* Register Device Modal */}
      <Modal open={regOpen} title="Register Physical GPS Device" onClose={() => setRegOpen(false)}>
        <form onSubmit={(e) => void submitDevice(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Customer Tenant
              <select required value={dTenantId} onChange={(e) => { setDTenantId(e.target.value); setDVehicleId(""); }} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">Select customer...</option>
                {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className="block font-semibold">Device Model
              <select required value={dModelId} onChange={(e) => setDModelId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">Select model...</option>
                {(models ?? []).map((m) => <option key={m.id} value={m.id}>{m.brand} {m.model} ({m.protocol} :{m.defaultPort})</option>)}
              </select>
            </label>
            <label className="block font-semibold">IMEI (15 digits, Luhn validated)
              <input required inputMode="numeric" pattern="\d{15}" maxLength={15} value={dImei} onChange={(e) => setDImei(e.target.value.replace(/\D/g, ""))} placeholder="352093080001232" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Device Label (Optional)
              <input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="Truck-01 Main Tracker" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Serial Number (Optional)
              <input value={dSerial} onChange={(e) => setDSerial(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Pair Vehicle (Optional)
              <select value={dVehicleId} onChange={(e) => setDVehicleId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">Leave unpaired</option>
                {(tenantVehiclesData?.vehicles ?? []).filter((v) => !v.device).map((v) => (
                  <option key={v.id} value={v.id}>{v.registrationNumber} — {v.name}</option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-[#1E3354]">
            <legend className="px-1 font-semibold">Optional SIM &amp; APN (password encrypted AES-256-GCM)</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block font-semibold">SIM ICCID
                <input value={dSimIccid} onChange={(e) => setDSimIccid(e.target.value)} placeholder="896101..." className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">Carrier
                <select value={dCarrier} onChange={(e) => setDCarrier(e.target.value)} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="Telstra IoT">Telstra IoT</option>
                  <option value="Optus IoT">Optus IoT</option>
                  <option value="Vodafone IoT">Vodafone IoT</option>
                  <option value="1NCE">1NCE</option>
                </select>
              </label>
              <label className="block font-semibold">APN
                <input value={dApn} onChange={(e) => setDApn(e.target.value)} placeholder="telstra.iot" className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">APN User / Password (Optional)
                <div className="mt-1 flex gap-1.5">
                  <input value={dApnUser} onChange={(e) => setDApnUser(e.target.value)} placeholder="user" className="w-1/2 rounded border px-2 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
                  <input type="password" value={dApnPass} onChange={(e) => setDApnPass(e.target.value)} placeholder="pass" className="w-1/2 rounded border px-2 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
                </div>
              </label>
            </div>
          </fieldset>
          <label className="block font-semibold">Installation Notes
            <textarea rows={2} value={dNotes} onChange={(e) => setDNotes(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRegOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">{busy ? "Registering..." : "Register Device"}</button>
          </div>
        </form>
      </Modal>

      {/* Pair / Reassign Modal */}
      <Modal open={Boolean(pairTarget)} title={`${pairMode === "reassign" ? "Reassign" : "Pair"} ${pairTarget?.imeiMasked ?? ""}`} onClose={() => setPairTarget(null)}>
        <form onSubmit={(e) => void submitPair(e)} className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300">Customer: <strong>{pairTarget?.tenant.name}</strong></p>
          <label className="block font-semibold">Target Vehicle
            <select required value={pairVehicleId} onChange={(e) => setPairVehicleId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">Select vehicle...</option>
              {(pairVehiclesData?.vehicles ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNumber} — {v.name}{v.device ? ` (occupied ${v.device.imeiMasked})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="block font-semibold">Audit Reason (Optional)
            <input value={pairReason} onChange={(e) => setPairReason(e.target.value)} placeholder="Hardware swap / replacement" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPairTarget(null)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">{busy ? "Saving..." : pairMode === "reassign" ? "Confirm Reassign" : "Confirm Pair"}</button>
          </div>
        </form>
      </Modal>

      {/* Connection Test Modal */}
      <Modal open={testOpen} title={`Connection Test${testResult ? ` · ${testResult.imeiMasked}` : ""}`} onClose={() => setTestOpen(false)}>
        {!testResult ? (
          <div className="py-8 text-center text-xs text-slate-500">Checking live gateway sockets and heartbeat record...</div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1E3354] dark:bg-[#10213A]">
              <div>
                <div className="text-[11px] text-slate-500">Lifecycle State</div>
                <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${STATE_COLOR[testResult.connectionState] ?? "bg-slate-200"}`}>
                  {testResult.connectionState}
                </span>
              </div>
              <div className="text-right font-mono text-[11px]">
                <div>Public: {testResult.publicHost}:{testResult.publicPort ?? "—"}</div>
                <div>Internal: :{testResult.internalPort ?? "—"} ({testResult.listenerActive ? "LISTENING" : "STANDBY"})</div>
              </div>
            </div>
            <p className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
              {testResult.message}
            </p>
            <dl className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 dark:border-[#1E3354]">
              <div><dt className="text-[10px] text-slate-500">TCP Socket</dt><dd className="font-semibold">{testResult.tcpConnected ? "Connected" : "Closed"}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Protocol / Model</dt><dd className="font-mono">{testResult.protocol} · {testResult.model}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Registered At</dt><dd className="font-mono">{fmtTs(testResult.registeredAt)}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Authenticated At</dt><dd className="font-mono">{fmtTs(testResult.authenticatedAt)}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Last Heartbeat</dt><dd className="font-mono">{fmtTs(testResult.lastHeartbeatAt)}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Last GPS Fix</dt><dd className="font-mono">{fmtTs(testResult.lastGpsFixAt)}</dd></div>
              <div><dt className="text-[10px] text-slate-500">GSM Signal</dt><dd className="font-mono">{testResult.gsmSignal ?? "—"}</dd></div>
              <div><dt className="text-[10px] text-slate-500">Expected / Offline</dt><dd className="font-mono">{testResult.expectedIntervalSec}s / {testResult.offlineThresholdSec}s</dd></div>
              <div className="col-span-2"><dt className="text-[10px] text-slate-500">Last Error</dt><dd className="font-mono text-red-700 dark:text-red-300">{testResult.lastError ?? "None"}</dd></div>
              {testResult.lastPosition && (
                <div className="col-span-2">
                  <dt className="text-[10px] text-slate-500">Latest Position ({testResult.lastPosition.dataSource})</dt>
                  <dd className="font-mono">
                    {testResult.lastPosition.latitude.toFixed(5)}, {testResult.lastPosition.longitude.toFixed(5)} · {testResult.lastPosition.speedKmh} km/h · {fmtTs(testResult.lastPosition.fixTime)}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
