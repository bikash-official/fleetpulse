"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { AlertTriangle, Check, Copy, Radio, Wifi } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { PageHeader } from "@/components/ui/PageHeader";
import { VehicleTypeSearchSelect } from "@/components/VehicleTypeSearchSelect";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";

interface ProtocolEndpoint {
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
  defaultTransport: "TCP" | "UDP" | "HTTP" | "HTTPS";
  defaultPort: number;
  status: string;
  endpoints: ProtocolEndpoint[];
}

interface DeviceModelDto {
  id: string;
  brand: string;
  model: string;
  protocol: string;
  defaultPort: number;
  auBand28: boolean;
  lifecycleStatus: string;
  verificationNote: string | null;
}

interface CustomerDeviceChoiceDto {
  id: string;
  brand: string;
  model: string;
  friendlyLabel: string;
  hasBand28: boolean;
  lifecycleStatus: string;
}

interface PairResult {
  deviceId: string;
  modelId?: string | null;
  imeiMasked: string;
  vehicleId: string;
  registrationNumber: string;
  serverAddress: { host: string; tcpPort: number; transport?: string; displayUrl: string; protocol: string };
  friendlySetupText?: string;
  qrDataUrl: string;
  message: string;
}

async function fetchJson<T>(path: string): Promise<T> {
  const r = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<T>;
}

export default function PairDevicePage() {
  const rawRole = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );
  const effectiveRole = getEffectiveRole(rawRole, viewAsCustomer);
  const isRegistryViewer = effectiveRole === "SUPER_ADMIN" || effectiveRole === "RESELLER";

  const [step, setStep] = useState(1);
  const [imei, setImei] = useState("");
  const [protocol, setProtocol] = useState("teltonika");
  const [port, setPort] = useState(5027);
  const [model, setModel] = useState("FMC130");
  const [simIccid, setSimIccid] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [vehicleType, setVehicleType] = useState<string>("CAR");
  const [result, setResult] = useState<PairResult | null>(null);
  const [onlineState, setOnlineState] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingOnline, setCheckingOnline] = useState(false);

  const openAuthBlob = async (path: string, filename?: string) => {
    try {
      const r = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders() });
      if (!r.ok) return;
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      if (filename) a.download = filename;
      else a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setErr("Could not download installer document right now.");
    }
  };

  const checkOnlineNow = async () => {
    if (!result?.deviceId) return;
    setCheckingOnline(true);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const r = await fetch(`${API_BASE_URL}/api/onboarding/verify-device`, {
        method: "POST",
        headers,
        body: JSON.stringify({ deviceId: result.deviceId }),
      });
      if (r.ok) {
        const j = (await r.json()) as { online?: boolean };
        setOnlineState(Boolean(j.online));
      }
    } finally {
      setCheckingOnline(false);
    }
  };

  // Admin / Reseller fetches full registry; Customer fetches stripped friendly choices ONLY (no ports/protocols).
  const { data: protocols = [] } = useSWR<ProtocolFamilyDto[]>(
    isRegistryViewer ? "/api/protocols" : null,
    fetchJson,
  );
  const { data: deviceModels = [] } = useSWR<DeviceModelDto[]>(
    isRegistryViewer ? "/api/device-models" : null,
    fetchJson,
  );
  const { data: deviceChoices = [] } = useSWR<CustomerDeviceChoiceDto[]>(
    !isRegistryViewer ? "/api/onboarding/device-choices" : null,
    fetchJson,
  );

  const { data: grid } = useSWR<{ rows: Array<{ id: string; PlateNumber: string; VehicleName: string }> }>(
    "/api/vehicles/grid?size=100",
    async (p: string) => {
      const r = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      return r.ok ? r.json() : { rows: [] };
    },
  );

  const selectedFamily = useMemo(
    () => protocols.find((pf) => pf.code === protocol) ?? null,
    [protocols, protocol],
  );
  const prodEndpoint = useMemo(
    () =>
      selectedFamily?.endpoints.find((e) => e.environment === "PROD" && e.transport === selectedFamily.defaultTransport) ??
      selectedFamily?.endpoints.find((e) => e.environment === "PROD") ??
      null,
    [selectedFamily],
  );
  const devEndpoint = useMemo(
    () => selectedFamily?.endpoints.find((e) => e.environment === "DEV") ?? null,
    [selectedFamily],
  );
  const matchingModels = useMemo(
    () => deviceModels.filter((m) => m.protocol === protocol),
    [deviceModels, protocol],
  );
  const selectedModelMeta = useMemo(
    () => matchingModels.find((m) => m.model.toLowerCase() === model.toLowerCase()) ?? null,
    [matchingModels, model],
  );
  const selectedChoiceMeta = useMemo(
    () => deviceChoices.find((c) => c.model.toLowerCase() === model.toLowerCase()) ?? null,
    [deviceChoices, model],
  );

  const nativeFamilies = useMemo(() => protocols.filter((p) => p.engine === "NATIVE"), [protocols]);
  const bridgeFamilies = useMemo(() => protocols.filter((p) => p.engine !== "NATIVE"), [protocols]);

  const handleProtocolChange = (nextCode: string) => {
    setProtocol(nextCode);
    const fam = protocols.find((pf) => pf.code === nextCode);
    if (fam) {
      const ep =
        fam.endpoints.find((e) => e.environment === "PROD" && e.transport === fam.defaultTransport) ??
        fam.endpoints.find((e) => e.environment === "PROD");
      setPort(ep?.port ?? fam.defaultPort);
    }
    const firstModel = deviceModels.find((m) => m.protocol === nextCode);
    if (firstModel) setModel(firstModel.model);
  };

  useEffect(() => {
    if (!result?.deviceId) return;
    const timer = window.setInterval(async () => {
      try {
        const headers = getAuthHeaders();
        headers.set("Content-Type", "application/json");
        const r = await fetch(`${API_BASE_URL}/api/onboarding/verify-device`, {
          method: "POST",
          headers,
          body: JSON.stringify({ deviceId: result.deviceId }),
        });
        if (r.ok) {
          const j = (await r.json()) as { online?: boolean };
          setOnlineState(Boolean(j.online));
        }
      } catch {
        // Retry silently
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [result?.deviceId]);

  const submitPair = async () => {
    if (!vehicleId) { setErr("Select a vehicle first."); return; }
    setBusy(true);
    setErr(null);
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const payload = isRegistryViewer
        ? { imei: imei.replace(/\D/g, ""), protocol, port, model, simIccid: simIccid.trim() || undefined }
        : { imei: imei.replace(/\D/g, ""), model, simIccid: simIccid.trim() || undefined };
      const res = await fetch(`${API_BASE_URL}/api/vehicles/${vehicleId}/pair-device`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message ?? `HTTP ${res.status}`);
      // Best-effort update of selected vehicle type for Live Map icon rendering
      await fetch(`${API_BASE_URL}/api/vehicles/${vehicleId}/workspace`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ profile: { vehicleType: vehicleType || "UNKNOWN" } }),
      }).catch(() => undefined);
      setResult(body as PairResult);
      setStep(5);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Pairing failed.");
    } finally {
      setBusy(false);
    }
  };

  const stepLabels = isRegistryViewer
    ? ["1. IMEI", "2. Protocol & Port", "3. SIM ICCID", "4. Vehicle", "5. Confirm & Radar"]
    : ["1. IMEI", "2. Tracker Model", "3. SIM Card", "4. Vehicle", "5. Connect & Verify"];

  return (
    <AppShell
      title="Add Tracker"
      subtitle={
        isRegistryViewer
          ? "5-step guided setup to link a GPS tracker to a vehicle"
          : "Simple 5-step guide to connect a GPS tracker to your vehicle"
      }
    >
      <PageHeader breadcrumbs={[{ label: "Vehicles", href: "/vehicles" }, { label: "Add Tracker" }]} title="Add Tracker" />

      <div className="flex flex-wrap gap-2 text-xs">
        {stepLabels.map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            disabled={idx + 1 > step && !result}
            onClick={() => idx + 1 <= step && setStep(idx + 1)}
            className={`rounded-full px-3.5 py-1.5 font-semibold ${step === idx + 1 ? "bg-[#0B1E3B] text-white" : idx + 1 < step ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{err}</div>}

      <div className="fp-card max-w-2xl space-y-5 p-6 text-xs">
        {step === 1 && (
          <div className="space-y-3">
            <label className="block font-bold">
              <span className="inline-flex items-center gap-1.5">
                Scan or Enter 15-Digit IMEI <span className="text-red-600">*</span>
                <PrivacyLockBadge label="End-to-end encrypted device identifier" />
              </span>
              <input value={imei} onChange={(e) => setImei(e.target.value.replace(/\D/g, "").slice(0, 15))} placeholder="352093080001234" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 font-mono text-sm dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <p className="text-slate-600 dark:text-slate-300">Digits entered: {imei.length} / 15</p>
            <button type="button" disabled={imei.length !== 15} onClick={() => setStep(2)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white disabled:opacity-40 cursor-pointer">Next →</button>
          </div>
        )}

        {step === 2 && !isRegistryViewer && (
          <div className="space-y-3">
            <label className="block font-bold">Select Your GPS Tracker
              <select
                value={deviceChoices.some((c) => c.model === model) ? model : (deviceChoices[0]?.model ?? model)}
                onChange={(e) => setModel(e.target.value)}
                className="mt-1.5 w-full rounded-lg border px-3 py-2.5 dark:border-[#1E3354] dark:bg-[#10213A]"
              >
                {deviceChoices.map((c) => (
                  <option key={c.id} value={c.model}>
                    {c.friendlyLabel}{c.hasBand28 ? " · AU 4G Ready" : ""}
                  </option>
                ))}
                {deviceChoices.length === 0 && (
                  <option value="FMC130">Loading supported trackers...</option>
                )}
              </select>
            </label>

            {selectedChoiceMeta &&
              (selectedChoiceMeta.lifecycleStatus === "END_OF_LIFE" ||
                selectedChoiceMeta.lifecycleStatus === "UNVERIFIED_ON_BENCH" ||
                selectedChoiceMeta.lifecycleStatus === "SUPPLY_UNCONFIRMED") && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {selectedChoiceMeta.lifecycleStatus === "END_OF_LIFE"
                      ? "This older tracker model is no longer recommended for Australian 4G networks."
                      : "Pending bench confirmation — confirm your installer tests the first live signal before leaving the vehicle."}
                  </span>
                </div>
              )}

            <p className="text-slate-600 dark:text-slate-300">
              FleetPulse automatically prepares the connection details and printable setup card for your installer after you finish pairing.
            </p>

            <div className="flex gap-2">
              <button type="button" onClick={() => setStep(1)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(3)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white cursor-pointer">Next →</button>
            </div>
          </div>
        )}

        {step === 2 && isRegistryViewer && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block font-bold">Protocol Family ({protocols.length || "loading"} live)
                <select
                  value={protocol}
                  onChange={(e) => handleProtocolChange(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]"
                >
                  {nativeFamilies.length > 0 && (
                    <optgroup label="Native Gateway">
                      {nativeFamilies.map((pf) => (
                        <option key={pf.code} value={pf.code}>
                          {pf.displayName} ({pf.defaultTransport} :{pf.defaultPort})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {bridgeFamilies.length > 0 && (
                    <optgroup label="Bridge Protocols">
                      {bridgeFamilies.map((pf) => (
                        <option key={pf.code} value={pf.code}>
                          {pf.displayName} ({pf.defaultTransport} :{pf.defaultPort})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {protocols.length === 0 && (
                    <option value="teltonika">Teltonika Codec 8 / 8E (TCP :5027)</option>
                  )}
                </select>
              </label>
              <label className="block font-bold">{selectedFamily?.defaultTransport ?? "TCP"} Port
                <input type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>

            {prodEndpoint && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 dark:border-[#1E3354] dark:bg-[#0A172B] dark:text-slate-200">
                <div><strong>PROD Endpoint:</strong> {prodEndpoint.host}:{prodEndpoint.port} ({prodEndpoint.transport})</div>
                {devEndpoint && (
                  <div className="text-slate-600 dark:text-slate-400"><strong>DEV Listener:</strong> {devEndpoint.host}:{devEndpoint.port} ({devEndpoint.transport})</div>
                )}
              </div>
            )}

            <label className="block font-bold">Hardware Model
              {matchingModels.length > 0 ? (
                <select value={matchingModels.some((m) => m.model === model) ? model : "__custom__"} onChange={(e) => e.target.value !== "__custom__" && setModel(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                  {matchingModels.map((m) => (
                    <option key={m.id} value={m.model}>
                      {m.brand} {m.model} {m.auBand28 ? "· Band 28" : ""} ({m.lifecycleStatus})
                    </option>
                  ))}
                  <option value="__custom__">Custom / Other Model...</option>
                </select>
              ) : null}
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model code" className="mt-1.5 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>

            {selectedModelMeta && (selectedModelMeta.lifecycleStatus === "END_OF_LIFE" || selectedModelMeta.lifecycleStatus === "UNVERIFIED_ON_BENCH" || selectedModelMeta.lifecycleStatus === "SUPPLY_UNCONFIRMED") && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span><strong>{selectedModelMeta.lifecycleStatus}:</strong> {selectedModelMeta.verificationNote ?? "Verify cellular bands and firmware before commissioning."}</span>
              </div>
            )}

            <div className="flex gap-2">
              <button type="button" onClick={() => setStep(1)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(3)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white cursor-pointer">Next →</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <label className="block font-bold">
              <span className="inline-flex items-center gap-1.5">
                SIM ICCID (optional — leave blank to bind later)
                <PrivacyLockBadge label="End-to-end encrypted (AES-256-GCM)" />
              </span>
              <input value={simIccid} onChange={(e) => setSimIccid(e.target.value)} placeholder="896101..." className="mt-1.5 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setStep(2)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(4)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white cursor-pointer">Next →</button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <label className="block font-bold">Assign to Vehicle <span className="text-red-600">*</span>
              <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="mt-1.5 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">Select vehicle...</option>
                {(grid?.rows ?? []).map((v) => <option key={v.id} value={v.id}>{v.PlateNumber} — {v.VehicleName}</option>)}
              </select>
            </label>
            <VehicleTypeSearchSelect value={vehicleType} onChange={setVehicleType} label="Vehicle Type (Map Icon)" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setStep(3)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">← Back</button>
              <button type="button" disabled={busy || !vehicleId} onClick={() => void submitPair()} className="rounded-lg bg-[#1D4ED8] px-5 py-2 font-bold text-white disabled:opacity-40 cursor-pointer">
                {busy ? "Pairing..." : "Confirm & Pair Device"}
              </button>
            </div>
          </div>
        )}

        {step === 5 && result && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-gradient-to-r from-[#0B1E3B] to-[#1D4ED8] p-5 text-white shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-200">Installer Setup Card</div>
                  <div className="mt-1 text-base font-bold sm:text-lg">
                    {isRegistryViewer
                      ? result.serverAddress.displayUrl
                      : (result.friendlySetupText ?? `Point your device to ${result.serverAddress.host} port ${result.serverAddress.tcpPort}`)}
                  </div>
                  <div className="mt-1 text-[11px] text-sky-100">{result.registrationNumber} · IMEI {result.imeiMasked}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const textToCopy = `${result.serverAddress.host}:${result.serverAddress.tcpPort}`;
                    void navigator.clipboard?.writeText(textToCopy);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/25 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 rounded-xl border border-slate-200 p-4 dark:border-[#1E3354]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.qrDataUrl} alt="Device pairing QR" width={144} height={144} className="h-36 w-36 rounded-lg border bg-white p-1.5" />
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  {onlineState ? (
                    <><Wifi className="h-4 w-4 text-emerald-600" /> Device is ONLINE!</>
                  ) : (
                    <><Radio className="h-4 w-4 animate-ping text-[#1D4ED8]" /> Waiting for first signal (checks every 5s)...</>
                  )}
                </div>
                <p className="max-w-xs text-slate-600 dark:text-slate-300">{result.message}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void openAuthBlob(`/api/onboarding/devices/${result.deviceId}/config-card`, `fleetpulse-install-card-${result.registrationNumber}.pdf`)}
                    className="rounded-lg bg-[#1D4ED8] px-3 py-1.5 font-semibold text-white cursor-pointer"
                  >
                    Install Card PDF
                  </button>
                  {result.modelId && (
                    <button
                      type="button"
                      onClick={() => void openAuthBlob(`/api/onboarding/device-models/${result.modelId}/wiring-diagram`)}
                      className="rounded-lg border px-3 py-1.5 font-semibold cursor-pointer"
                    >
                      Wiring Diagram SVG
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={checkingOnline}
                    onClick={() => void checkOnlineNow()}
                    className="rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {checkingOnline ? "Checking..." : "Verify Device Online"}
                  </button>
                  <Link href={`/vehicles/${result.vehicleId}`} className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white">Open Workspace</Link>
                  <Link href="/tracking" className="rounded-lg border px-3 py-1.5 font-semibold">Live Map</Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
