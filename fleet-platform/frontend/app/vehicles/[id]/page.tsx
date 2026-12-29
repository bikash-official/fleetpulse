"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { Suspense, useMemo, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  isResellerOrAboveRole,
  subscribeViewAs,
} from "@/lib/roles";

const VehicleCalibrationChart = dynamic(
  () => import("@/components/VehicleCalibrationChart").then((m) => m.VehicleCalibrationChart),
  {
    ssr: false,
    loading: () => <div className="h-full w-full animate-pulse rounded bg-slate-100 dark:bg-[#10213A]" />,
  },
);
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileText,
  Gauge,
  MessageSquare,
  Plus,
  QrCode,
  RotateCcw,
  Save,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

type TabId = "general" | "profile" | "sensors" | "document";

interface CatalogSensor {
  id: string;
  code: string;
  name: string;
  category: string;
  connectionType: string;
  readingType: string;
  workHourCalculable: boolean;
  calibrationRequired: boolean;
  defaultUnit: string | null;
  protocolRef: string | null;
}

interface SensorBinding {
  sensorCatalogId: string;
  active: boolean;
  connectionType: string;
  readingType: string;
  workHourCalculation: boolean;
  calibrationJson?: { minVoltage?: number; maxVoltage?: number; minLiters?: number; maxLiters?: number; scale?: number; offset?: number } | null;
  channelNo: number;
  unit?: string | null;
}

interface WorkspacePayload {
  vehicleId: string;
  status: string;
  serverAddress: { host: string; tcpPort: number; udpPort: number; protocol: string; ipv6: string | null; displayUrl: string; note: string };
  qrDataUrl: string;
  general: Record<string, unknown>;
  profile: Record<string, unknown>;
  sensors: Array<SensorBinding & { sensorCatalog: CatalogSensor }>;
  documents: Array<{ id: string; code: string; name: string; docType: string; number: string; expiryDate: string; computedStatus: string }>;
  catalogs: {
    vehicleGroups: Array<{ id: string; name: string; color: string }>;
    shiftGroups: Array<{ id: string; name: string; shifts: Array<{ id: string; name: string; startAt: string; endAt: string }> }>;
    deviceModels: Array<{ id: string; brand: string; model: string; protocol: string; defaultPort: number }>;
    sensorCatalog: CatalogSensor[];
  };
}

function VehicleWorkspaceInner() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const rawRole = useSyncExternalStore(subscribeStoredUserRole, getStoredUserRoleSnapshot, getStoredUserRoleServerSnapshot);
  const viewAsCustomer = useSyncExternalStore(subscribeViewAs, getViewAsSnapshot, getViewAsServerSnapshot);
  const isPlatformStaff = Boolean(rawRole) && isResellerOrAboveRole(getEffectiveRole(rawRole, viewAsCustomer));
  const [tab, setTab] = useState<TabId>("general");
  const [general, setGeneral] = useState<Record<string, unknown>>({});
  const [profile, setProfile] = useState<Record<string, unknown>>({});
  const [sensorMap, setSensorMap] = useState<Record<string, SensorBinding>>({});
  const [sensorSearch, setSensorSearch] = useState("");
  const [calModal, setCalModal] = useState<CatalogSensor | null>(null);
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [newDoc, setNewDoc] = useState({ name: "", docType: "REGISTRATION", number: "", expiryDate: "" });
  const [pendingDocs, setPendingDocs] = useState<Array<{ name: string; docType: string; number: string; expiryDate: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const hydrate = (payload: WorkspacePayload) => {
    setGeneral({ ...payload.general });
    setProfile({ ...payload.profile });
    const m: Record<string, SensorBinding> = {};
    for (const b of payload.sensors) {
      m[b.sensorCatalogId] = {
        sensorCatalogId: b.sensorCatalogId,
        active: b.active,
        connectionType: b.connectionType,
        readingType: b.readingType,
        workHourCalculation: b.workHourCalculation,
        calibrationJson: b.calibrationJson ?? null,
        channelNo: b.channelNo ?? 1,
        unit: b.unit ?? b.sensorCatalog?.defaultUnit ?? null,
      };
    }
    setSensorMap(m);
    setPendingDocs([]);
  };

  const { data, isLoading, error, mutate } = useSWR<WorkspacePayload>(
    id ? `/api/vehicles/${id}/workspace` : null,
    async (p: string) => {
      const r = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    },
    { revalidateOnFocus: false, onSuccess: hydrate },
  );

  const { data: copyList } = useSWR<{ rows: Array<{ id: string; PlateNumber: string; VehicleName: string; SensorCount: number }> }>(
    copyModalOpen ? "/api/vehicles/grid?size=100" : null,
    async (p: string) => {
      const r = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      return r.ok ? r.json() : { rows: [] };
    },
  );

  const filteredCatalog = useMemo(() => {
    const q = sensorSearch.trim().toLowerCase();
    const list = data?.catalogs.sensorCatalog ?? [];
    if (!q) return list;
    return list.filter((s) => `${s.name} ${s.code} ${s.category} ${s.connectionType}`.toLowerCase().includes(q));
  }, [data?.catalogs.sensorCatalog, sensorSearch]);

  const saveWorkspace = async () => {
    setSaving(true);
    setErr(null);
    setSavedFlag(false);
    try {
      const lbs = Number(general.lbsDetectionRadiusM ?? 0);
      if (general.lbsDetectionRadiusM !== null && general.lbsDetectionRadiusM !== undefined && general.lbsDetectionRadiusM !== "" && (lbs < 0 || lbs > 5000)) {
        throw new Error("LBS Detection Radius must be between 0 and 5000 m.");
      }
      const activeSensors = Object.values(sensorMap).filter((s) => s.active);
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/vehicles/${id}/workspace`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ general, profile, sensors: activeSensors, documents: pendingDocs }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message ?? `Save failed (HTTP ${res.status})`);
      await mutate(body as WorkspacePayload, false);
      setPendingDocs([]);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to save workspace.");
    } finally {
      setSaving(false);
    }
  };

  const applyStarterTemplate = () => {
    const next = { ...sensorMap };
    for (const code of ["IGNITION", "FUEL_LEVEL_ANALOG", "OVERSPEED"]) {
      const cat = data?.catalogs.sensorCatalog.find((c) => c.code === code);
      if (cat) {
        next[cat.id] = {
          sensorCatalogId: cat.id,
          active: true,
          connectionType: cat.connectionType,
          readingType: cat.readingType,
          workHourCalculation: code === "IGNITION",
          calibrationJson: code === "FUEL_LEVEL_ANALOG" ? { minVoltage: 0.5, maxVoltage: 4.5, minLiters: 0, maxLiters: 300, offset: 0 } : null,
          channelNo: 1,
          unit: cat.defaultUnit,
        };
      }
    }
    setSensorMap(next);
  };

  const handleCopyFrom = async (sourceId: string) => {
    setCopyModalOpen(false);
    const res = await fetch(`${API_BASE_URL}/api/vehicles/${id}/copy-from/${sourceId}`, {
      method: "POST",
      headers: getAuthHeaders(),
    });
    if (res.ok) await mutate();
  };

  const downloadInstallCard = async () => {
    const res = await fetch(`${API_BASE_URL}/api/vehicles/${id}/installation-card`, { headers: getAuthHeaders() });
    if (!res.ok) {
      setErr("Pair a GPS device before generating the installation card PDF.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleetpulse-install-${String(general.registrationNumber ?? id)}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCalibration = useMemo(() => {
    if (!calModal) return null;
    return (
      sensorMap[calModal.id]?.calibrationJson ?? {
        minVoltage: 0.5,
        maxVoltage: 4.5,
        minLiters: 0,
        maxLiters: 300,
        scale: 1,
        offset: 0,
      }
    );
  }, [calModal, sensorMap]);
  const calibrationChart = useMemo(() => {
    if (!activeCalibration) return [];
    const minV = activeCalibration.minVoltage ?? 0;
    const maxV = activeCalibration.maxVoltage ?? 5;
    const minL = activeCalibration.minLiters ?? 0;
    const maxL = activeCalibration.maxLiters ?? 100;
    const off = activeCalibration.offset ?? 0;
    return [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      v: Number((minV + t * (maxV - minV)).toFixed(2)),
      out: Number((minL + t * (maxL - minL) + off).toFixed(1)),
    }));
  }, [activeCalibration]);

  if (isLoading) {
    return (
      <AppShell title="Vehicle Workspace" subtitle="Loading 4-tab configuration...">
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-2xl bg-slate-200 dark:bg-[#10213A]" />
          <div className="h-80 animate-pulse rounded-2xl bg-slate-100 dark:bg-[#10213A]" />
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell title="Vehicle Workspace" subtitle="Error loading vehicle">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-xs text-red-800">
          Unable to load vehicle workspace: {error?.message ?? "Not found."}
        </div>
      </AppShell>
    );
  }

  const plate = String(data.general.registrationNumber ?? "");
  const smsBody = encodeURIComponent(`FleetPulse install ${plate}: server ${data.serverAddress.host} port ${data.serverAddress.tcpPort} (${data.serverAddress.protocol.toUpperCase()})`);

  return (
    <AppShell title={`Vehicle Workspace · ${plate}`} subtitle={String(data.general.name ?? "")}>
      {/* Server Address Hero Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-[#0B1E3B] via-[#133060] to-[#1D4ED8] p-5 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={data.qrDataUrl} alt={`QR code for ${plate}`} width={80} height={80} className="h-20 w-20 rounded-xl border-2 border-white/30 bg-white p-1" />
            <div>
              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-200">
                GPS Server Endpoint · {data.serverAddress.protocol.toUpperCase()}
              </div>
              <div className="mt-0.5 font-mono text-xl font-bold tracking-tight">
                {data.serverAddress.displayUrl}
              </div>
              <p className="mt-1 text-[11px] text-sky-100/90">{data.serverAddress.note}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(data.serverAddress.displayUrl);
                setCopiedAddr(true);
                setTimeout(() => setCopiedAddr(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 font-semibold hover:bg-white/25 cursor-pointer"
            >
              {copiedAddr ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedAddr ? "Copied ✓" : "Copy Endpoint"}
            </button>
            <button type="button" onClick={() => void downloadInstallCard()} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 font-semibold text-[#0B1E3B] hover:bg-sky-50 cursor-pointer">
              <Download className="h-3.5 w-3.5" /> Install Card PDF
            </button>
            <a href={`sms:?body=${smsBody}`} className="inline-flex items-center gap-1.5 rounded-lg bg-sky-400/20 px-3 py-2 font-semibold ring-1 ring-white/30 hover:bg-sky-400/30">
              <MessageSquare className="h-3.5 w-3.5" /> SMS Installer
            </a>
          </div>
        </div>
      </section>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{err}</div>}

      {/* Glassmorphism 4-Tab Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Vehicle workspace tabs" className="inline-flex rounded-xl border border-slate-200 bg-white/80 p-1 shadow-xs backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0B182C]/80">
          {([
            ["general", "General", SlidersHorizontal],
            ["profile", "Profile", Gauge],
            ["sensors", `Sensors (${Object.values(sensorMap).filter((s) => s.active).length})`, SlidersHorizontal],
            ["document", `Document (${data.documents.length + pendingDocs.length})`, FileText],
          ] as Array<[TabId, string, React.ComponentType<{ className?: string }>]>).map(([tid, label, Icon]) => (
            <button
              key={tid}
              type="button"
              role="tab"
              aria-selected={tab === tid}
              onClick={() => setTab(tid)}
              className={`relative inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
                tab === tid ? "bg-[#0B1E3B] text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#10213A]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        <button type="button" onClick={() => setCopyModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A]">
          <Copy className="h-3.5 w-3.5" /> Copy From Vehicle...
        </button>
      </div>

      {/* Tab Body */}
      <section className="fp-card p-6 text-xs">
        {tab === "general" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h3 className="border-b pb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Organization & Identification</h3>
              <label className="block font-semibold">Company <span className="text-red-600">*</span><input value={String(general.companyName ?? "")} onChange={(e) => setGeneral({ ...general, companyName: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Branch <span className="text-red-600">*</span><input value={String(general.branchName ?? "")} onChange={(e) => setGeneral({ ...general, branchName: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Vehicle Name <span className="text-red-600">*</span><input value={String(general.name ?? "")} onChange={(e) => setGeneral({ ...general, name: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Shift Group
                <select value={String(general.shiftGroupId ?? "")} onChange={(e) => setGeneral({ ...general, shiftGroupId: e.target.value || null })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="">None</option>
                  {data.catalogs.shiftGroups.map((sg) => <option key={sg.id} value={sg.id}>{sg.name} ({sg.shifts.length} shifts)</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-semibold">Unit of Distance
                  <select value={String(general.unitOfDistance ?? "km")} onChange={(e) => setGeneral({ ...general, unitOfDistance: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                    <option value="km">Kilometers (km)</option>
                    <option value="mi">Miles (mi)</option>
                  </select>
                </label>
                <label className="block font-semibold">Device Timezone
                  <select value={String(general.deviceTimezone ?? "Australia/Sydney")} onChange={(e) => setGeneral({ ...general, deviceTimezone: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                    <option value="Australia/Sydney">Australia/Sydney</option>
                    <option value="Australia/Melbourne">Australia/Melbourne</option>
                    <option value="Australia/Perth">Australia/Perth</option>
                    <option value="Asia/Kathmandu">Asia/Kathmandu</option>
                    <option value="Asia/Kolkata">Asia/Kolkata</option>
                    <option value="UTC">UTC</option>
                  </select>
                </label>
              </div>
              <div>
                <span className="block font-semibold mb-1">Object Groups</span>
                <div className="flex flex-wrap gap-2">
                  {data.catalogs.vehicleGroups.map((g) => {
                    const arr = Array.isArray(general.groupIds) ? (general.groupIds as string[]) : [];
                    const checked = arr.includes(g.id);
                    return (
                      <label key={g.id} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 cursor-pointer ${checked ? "border-[#1D4ED8] bg-blue-50 text-[#1D4ED8]" : "border-slate-200"}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => setGeneral({ ...general, groupIds: checked ? arr.filter((x) => x !== g.id) : [...arr, g.id] })}
                        />
                        {g.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {isPlatformStaff && (
              <div className="space-y-3">
                <h3 className="border-b pb-2 text-xs font-bold uppercase tracking-wider text-slate-500">GPS Tracker & Calibration</h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block font-semibold">Tracker ID<input readOnly value={String(general.trackerId ?? "Unpaired")} className="mt-1 w-full rounded-lg border bg-slate-50 px-3 py-1.5 font-mono text-slate-500 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                  <label className="block font-semibold">Tracker Serial<input value={String(general.trackerSerial ?? "")} onChange={(e) => setGeneral({ ...general, trackerSerial: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block font-semibold">Device Type<input value={String(general.deviceType ?? "")} onChange={(e) => setGeneral({ ...general, deviceType: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                  <label className="block font-semibold">IMEI (Masked / 15-digit edit)<input value={String(general.imei ?? general.imeiMasked ?? "")} onChange={(e) => setGeneral({ ...general, imei: e.target.value })} placeholder="••••1234" className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block font-semibold">Satellite IMEI<input value={String(general.satelliteImei ?? "")} onChange={(e) => setGeneral({ ...general, satelliteImei: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                  <label className="block font-semibold">Secondary SIM<input value={String(general.secondarySimNumber ?? general.secondarySimMasked ?? "")} onChange={(e) => setGeneral({ ...general, secondarySimNumber: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                </div>
              </div>
            )}
            <div className="space-y-3">
              <div>
                <span className="block font-semibold">Speed Detection</span>
                <div className="mt-1 flex gap-4">
                  {(["FROM_DEVICE", "FROM_SERVER"] as const).map((src) => (
                    <label key={src} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input type="radio" name="speed-src" checked={(general.speedDetectionSource ?? "FROM_DEVICE") === src} onChange={() => setGeneral({ ...general, speedDetectionSource: src })} />
                      {src === "FROM_DEVICE" ? "From Device" : "From Server"}
                    </label>
                  ))}
                </div>
              </div>
              <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={Boolean(general.ignBasedOnSpeed)} onChange={(e) => setGeneral({ ...general, ignBasedOnSpeed: e.target.checked })} />
                IGN Based on Speed
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-semibold">Distance Counter (km)<input type="number" value={String(general.distanceCounterKm ?? 0)} onChange={(e) => setGeneral({ ...general, distanceCounterKm: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                <label className="block font-semibold">Distance Variation %<input type="number" step="0.1" value={String(general.distanceVariationPct ?? "")} onChange={(e) => setGeneral({ ...general, distanceVariationPct: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                <label className="block font-semibold">Accuracy Tolerance (m)<input type="number" value={String(general.deviceAccuracyToleranceM ?? "")} onChange={(e) => setGeneral({ ...general, deviceAccuracyToleranceM: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                <label className="block font-semibold">LBS Radius (m, max 5000)<input type="number" max={5000} value={String(general.lbsDetectionRadiusM ?? "")} onChange={(e) => setGeneral({ ...general, lbsDetectionRadiusM: e.target.value })} className="mt-1 w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              </div>
              <a href={data.qrDataUrl} download={`fleetpulse-qr-${plate}.png`} className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold hover:bg-slate-50 dark:border-[#1E3354]">
                <QrCode className="h-3.5 w-3.5" /> Download Pairing QR PNG
              </a>
            </div>
          </div>
        )}

        {tab === "profile" && (
          <div className="space-y-6">
            <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-4 dark:border-[#1E3354]">
              <legend className="px-2 font-bold text-[#0B1E3B] dark:text-sky-200">Identification</legend>
              <label className="block font-semibold">Plate / Registration<input readOnly value={String(profile.registrationNumber ?? "")} className="mt-1 w-full rounded border bg-slate-50 px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">VIN<input value={String(profile.vin ?? "")} onChange={(e) => setProfile({ ...profile, vin: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Engine Number<input value={String(profile.engineNumber ?? "")} onChange={(e) => setProfile({ ...profile, engineNumber: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">National Registry No.<input value={String(profile.nationalRegistryNumber ?? "")} onChange={(e) => setProfile({ ...profile, nationalRegistryNumber: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
            </fieldset>

            <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-4 dark:border-[#1E3354]">
              <legend className="px-2 font-bold text-[#0B1E3B] dark:text-sky-200">Classification & Financial</legend>
              <label className="block font-semibold">Category
                <select value={String(profile.vehicleCategory ?? "MOVABLE")} onChange={(e) => setProfile({ ...profile, vehicleCategory: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="MOVABLE">Movable</option>
                  <option value="IMMOVABLE">Immovable</option>
                </select>
              </label>
              <label className="block font-semibold">Color<input value={String(profile.color ?? "")} onChange={(e) => setProfile({ ...profile, color: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Passenger Seats<input type="number" value={String(profile.passengerSeats ?? "")} onChange={(e) => setProfile({ ...profile, passengerSeats: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Permit Type
                <select value={String(profile.permitType ?? "")} onChange={(e) => setProfile({ ...profile, permitType: e.target.value || null })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="">None</option>
                  <option value="STANDARD">Standard</option>
                  <option value="HEAVY_MASS">Heavy Mass</option>
                  <option value="OVER_DIMENSION">Over Dimension</option>
                  <option value="DANGEROUS_GOODS">Dangerous Goods</option>
                  <option value="COLD_CHAIN">Cold Chain</option>
                </select>
              </label>
              <label className="block font-semibold">Purchase Date<input type="date" value={String(profile.purchaseDate ?? "")} onChange={(e) => setProfile({ ...profile, purchaseDate: e.target.value || null })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Purchase Amount<input type="number" value={String(profile.purchaseAmount ?? "")} onChange={(e) => setProfile({ ...profile, purchaseAmount: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">GPS Warranty (yrs)<input type="number" value={String(profile.gpsWarrantyYears ?? "")} onChange={(e) => setProfile({ ...profile, gpsWarrantyYears: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Company Avg (L/100km)<input type="number" step="0.1" value={String(profile.companyAverageL100Km ?? "")} onChange={(e) => setProfile({ ...profile, companyAverageL100Km: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
            </fieldset>

            <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-4 dark:border-[#1E3354]">
              <legend className="px-2 font-bold text-[#0B1E3B] dark:text-sky-200">Fuel, Operational & Sensors Config</legend>
              <label className="block font-semibold">Fuel Idling (L/hr)<input type="number" step="0.01" value={String(profile.fuelIdlingConsumptionLph ?? 1.89)} onChange={(e) => setProfile({ ...profile, fuelIdlingConsumptionLph: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Consumption Tol. %<input type="number" step="0.1" value={String(profile.consumptionTolerancePct ?? "")} onChange={(e) => setProfile({ ...profile, consumptionTolerancePct: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Odometer (km)<input type="number" value={String(profile.odometerKm ?? 0)} onChange={(e) => setProfile({ ...profile, odometerKm: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Engine Hours (hr)<input type="number" step="0.1" value={String(profile.engineHourHrs ?? "")} onChange={(e) => setProfile({ ...profile, engineHourHrs: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Cost Based On
                <select value={String(profile.costBasedOn ?? "DISTANCE")} onChange={(e) => setProfile({ ...profile, costBasedOn: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="DISTANCE">Distance</option>
                  <option value="DURATION">Duration</option>
                </select>
              </label>
              <label className="block font-semibold">Fuel Sensor Type
                <select value={String(profile.fuelSensorType ?? "NONE")} onChange={(e) => setProfile({ ...profile, fuelSensorType: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="NONE">None</option><option value="SINGLE">Single</option><option value="MULTIPLE">Multiple</option>
                </select>
              </label>
              <label className="block font-semibold">Weight Sensor Type
                <select value={String(profile.weightSensorType ?? "NONE")} onChange={(e) => setProfile({ ...profile, weightSensorType: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="NONE">None</option><option value="SINGLE">Single</option><option value="MULTIPLE">Multiple</option>
                </select>
              </label>
              <label className="block font-semibold">Work Hour Mode
                <select value={String(profile.engineWorkHourConsideration ?? "IGNITION")} onChange={(e) => setProfile({ ...profile, engineWorkHourConsideration: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="IGNITION">Ignition</option><option value="MOVEMENT">Movement</option><option value="COMBINED">Combined</option>
                </select>
              </label>
              <label className="block font-semibold">RFID Timeout (sec)<input type="number" value={String(profile.rfidTimeoutSec ?? 120)} onChange={(e) => setProfile({ ...profile, rfidTimeoutSec: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Sleep Mode (min)<input type="number" value={String(profile.sleepModeDurationMin ?? "")} onChange={(e) => setProfile({ ...profile, sleepModeDurationMin: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Min Working Hours<input type="number" step="0.5" value={String(profile.minimumWorkingHours ?? "")} onChange={(e) => setProfile({ ...profile, minimumWorkingHours: e.target.value })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="flex items-center gap-2 pt-5 font-semibold cursor-pointer">
                <input type="checkbox" checked={Boolean(profile.gSensorEnabled)} onChange={(e) => setProfile({ ...profile, gSensorEnabled: e.target.checked })} />
                G-Sensor Enabled
              </label>
            </fieldset>

            <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-3 dark:border-[#1E3354]">
              <legend className="px-2 font-bold text-[#0B1E3B] dark:text-sky-200">Lifecycle Dates</legend>
              <label className="block font-semibold">Manufacture Date<input type="date" value={String(profile.manufactureDate ?? "")} onChange={(e) => setProfile({ ...profile, manufactureDate: e.target.value || null })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Installation Date<input type="date" value={String(profile.installationDate ?? "")} onChange={(e) => setProfile({ ...profile, installationDate: e.target.value || null })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="block font-semibold">Disposal Date<input type="date" value={String(profile.disposalDate ?? "")} onChange={(e) => setProfile({ ...profile, disposalDate: e.target.value || null })} className="mt-1 w-full rounded border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
            </fieldset>
          </div>
        )}

        {tab === "sensors" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input value={sensorSearch} onChange={(e) => setSensorSearch(e.target.value)} placeholder={`Search ${data.catalogs.sensorCatalog.length} sensors...`} className="w-64 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              <button type="button" onClick={applyStarterTemplate} className="rounded-lg border border-[#1D4ED8] bg-blue-50 px-3 py-1.5 font-semibold text-[#1D4ED8] hover:bg-blue-100 cursor-pointer">
                + Bulk Bind Starter Template (Ign + Fuel + Overspeed)
              </button>
            </div>
            <div className="max-h-[480px] overflow-auto rounded-xl border border-slate-200 dark:border-[#1E3354]">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-slate-50 text-[11px] font-bold dark:bg-[#10213A]">
                  <tr>
                    <th className="px-3 py-2">Active</th>
                    <th className="px-3 py-2">Sensor</th>
                    <th className="px-3 py-2">Connection</th>
                    <th className="px-3 py-2">Reading</th>
                    <th className="px-3 py-2">Work Hour Calc</th>
                    <th className="px-3 py-2 text-right">Calibration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                  {filteredCatalog.map((cat) => {
                    const bind = sensorMap[cat.id];
                    const active = Boolean(bind?.active);
                    return (
                      <tr key={cat.id} className={active ? "bg-blue-50/40 dark:bg-blue-950/20" : ""}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Toggle ${cat.name}`}
                            checked={active}
                            onChange={(e) =>
                              setSensorMap((prev) => ({
                                ...prev,
                                [cat.id]: {
                                  sensorCatalogId: cat.id,
                                  active: e.target.checked,
                                  connectionType: bind?.connectionType ?? cat.connectionType,
                                  readingType: bind?.readingType ?? cat.readingType,
                                  workHourCalculation: bind?.workHourCalculation ?? false,
                                  calibrationJson: bind?.calibrationJson ?? null,
                                  channelNo: bind?.channelNo ?? 1,
                                  unit: bind?.unit ?? cat.defaultUnit,
                                },
                              }))
                            }
                          />
                        </td>
                        <td className="px-3 py-2"><div className="font-semibold">{cat.name}</div><div className="font-mono text-[10px] text-slate-400">{cat.code} · {cat.protocolRef}</div></td>
                        <td className="px-3 py-2">
                          <select value={bind?.connectionType ?? cat.connectionType} onChange={(e) => setSensorMap((prev) => ({ ...prev, [cat.id]: { ...(prev[cat.id] ?? { sensorCatalogId: cat.id, active: true, readingType: cat.readingType, workHourCalculation: false, channelNo: 1 }), connectionType: e.target.value } }))} className="rounded border px-2 py-1 text-[11px] dark:border-[#1E3354] dark:bg-[#10213A]">
                            {["ANALOG", "DIGITAL", "CAN", "IBUTTON", "RFID", "BLE", "WIRELESS"].map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </td>
                        <td className="px-3 py-2">{bind?.readingType ?? cat.readingType}</td>
                        <td className="px-3 py-2">
                          <input type="checkbox" aria-label={`Work hour for ${cat.name}`} checked={Boolean(bind?.workHourCalculation)} onChange={(e) => setSensorMap((prev) => ({ ...prev, [cat.id]: { ...(prev[cat.id] ?? { sensorCatalogId: cat.id, active: true, connectionType: cat.connectionType, readingType: cat.readingType, channelNo: 1 }), workHourCalculation: e.target.checked } }))} />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button type="button" onClick={() => setCalModal(cat)} className="rounded border px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer dark:border-[#1E3354]">Calibrate</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "document" && (
          <div className="space-y-4">
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-5 dark:border-[#1E3354] dark:bg-[#10213A]">
              <input placeholder="Document name" value={newDoc.name} onChange={(e) => setNewDoc({ ...newDoc, name: e.target.value })} className="rounded border px-2.5 py-1.5 bg-white dark:border-[#1E3354] dark:bg-[#0B182C]" />
              <select value={newDoc.docType} onChange={(e) => setNewDoc({ ...newDoc, docType: e.target.value })} className="rounded border px-2.5 py-1.5 bg-white dark:border-[#1E3354] dark:bg-[#0B182C]">
                <option value="REGISTRATION">Registration</option><option value="INSURANCE">Insurance</option><option value="PERMIT">Permit</option><option value="FITNESS">Fitness</option><option value="PUC">PUC</option>
              </select>
              <input placeholder="Document number" value={newDoc.number} onChange={(e) => setNewDoc({ ...newDoc, number: e.target.value })} className="rounded border px-2.5 py-1.5 bg-white dark:border-[#1E3354] dark:bg-[#0B182C]" />
              <input type="date" value={newDoc.expiryDate} onChange={(e) => setNewDoc({ ...newDoc, expiryDate: e.target.value })} className="rounded border px-2.5 py-1.5 bg-white dark:border-[#1E3354] dark:bg-[#0B182C]" />
              <button
                type="button"
                onClick={() => {
                  if (!newDoc.name || !newDoc.number || !newDoc.expiryDate) return;
                  setPendingDocs((p) => [...p, newDoc]);
                  setNewDoc({ name: "", docType: "REGISTRATION", number: "", expiryDate: "" });
                }}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Stage Doc
              </button>
            </div>

            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-[#1E3354] dark:border-[#1E3354]">
              {[...data.documents, ...pendingDocs.map((d, i) => ({ id: `pending-${i}`, code: "PENDING", ...d, computedStatus: "STAGED" }))].map((doc) => (
                <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div>
                    <div className="font-semibold">{doc.name} <span className="font-mono text-[10px] text-slate-400">({doc.docType})</span></div>
                    <div className="font-mono text-[11px] text-slate-500">#{doc.number} · Expires {String(doc.expiryDate).slice(0, 10)}</div>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    doc.computedStatus === "EXPIRED" ? "bg-red-100 text-red-800" : doc.computedStatus === "EXPIRING_30D" ? "bg-amber-100 text-amber-800" : doc.computedStatus === "STAGED" ? "bg-blue-100 text-blue-800" : "bg-emerald-100 text-emerald-800"
                  }`}>
                    {doc.computedStatus}
                  </span>
                </div>
              ))}
              {data.documents.length === 0 && pendingDocs.length === 0 && (
                <div className="p-8 text-center text-slate-500">No documents attached yet. Stage one above and click Save.</div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Sticky Footer Actions */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 px-5 py-3 shadow-lg backdrop-blur-md dark:border-[#1E3354] dark:bg-[#0B182C]/95">
        <Link href="/vehicles" className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-[#1E3354]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Grid
        </Link>
        <div className="flex gap-2">
          <button type="button" onClick={() => void mutate()} className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button type="button" disabled={saving} onClick={() => void saveWorkspace()} className={`inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-bold text-white transition-all cursor-pointer ${savedFlag ? "bg-emerald-600" : "bg-[#0B1E3B] hover:bg-[#16335F]"}`}>
            {savedFlag ? <><Check className="h-3.5 w-3.5" /> Saved ✓</> : <><Save className="h-3.5 w-3.5" /> {saving ? "Saving..." : "Save Workspace"}</>}
          </button>
        </div>
      </div>

      {/* Calibration Modal w/ Live Preview Chart */}
      {calModal && activeCalibration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" onClick={() => setCalModal(null)}>
          <div className="w-full max-w-lg space-y-4 rounded-2xl border bg-white p-6 text-xs shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Calibrate · {calModal.name}</h2><button type="button" aria-label="Close" onClick={() => setCalModal(null)}><X className="h-4 w-4" /></button></div>
            <div className="grid grid-cols-2 gap-3">
              {(["minVoltage", "maxVoltage", "minLiters", "maxLiters", "scale", "offset"] as const).map((k) => (
                <label key={k} className="block font-semibold">
                  {k}
                  <input
                    type="number"
                    step="0.1"
                    value={String(activeCalibration[k] ?? "")}
                    onChange={(e) =>
                      setSensorMap((prev) => ({
                        ...prev,
                        [calModal.id]: {
                          ...(prev[calModal.id] ?? { sensorCatalogId: calModal.id, active: true, connectionType: calModal.connectionType, readingType: calModal.readingType, workHourCalculation: false, channelNo: 1 }),
                          active: true,
                          calibrationJson: { ...activeCalibration, [k]: Number(e.target.value) },
                        },
                      }))
                    }
                    className="mt-1 w-full rounded border px-2.5 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]"
                  />
                </label>
              ))}
            </div>
            <div className="h-44 rounded-lg border p-2 dark:border-[#1E3354]">
              <VehicleCalibrationChart data={calibrationChart} />
            </div>
            <div className="flex justify-end"><button type="button" onClick={() => setCalModal(null)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white cursor-pointer">Done</button></div>
          </div>
        </div>
      )}

      {/* Copy From Modal */}
      {copyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="dialog" aria-modal="true" onClick={() => setCopyModalOpen(false)}>
          <div className="max-h-[70vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border bg-white p-5 text-xs shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Copy Config From Vehicle</h2><button type="button" aria-label="Close" onClick={() => setCopyModalOpen(false)}><X className="h-4 w-4" /></button></div>
            <p className="text-slate-500">Clones profile tolerances, fuel settings & sensor bindings (never copies IMEI, SIM, VIN, or Plate).</p>
            <div className="divide-y dark:divide-[#1E3354]">
              {(copyList?.rows ?? []).filter((r) => r.id !== id).slice(0, 30).map((r) => (
                <button key={r.id} type="button" onClick={() => void handleCopyFrom(r.id)} className="flex w-full items-center justify-between py-2 text-left hover:bg-slate-50 dark:hover:bg-[#10213A] cursor-pointer">
                  <span><strong className="font-mono">{r.PlateNumber}</strong> · {r.VehicleName}</span>
                  <span className="font-mono text-[10px] text-slate-500">{r.SensorCount} sensors</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function VehicleWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 p-8 text-sm text-slate-500 dark:bg-[#060E1A]">
          Loading vehicle workspace...
        </div>
      }
    >
      <VehicleWorkspaceInner />
    </Suspense>
  );
}
