"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, Cpu, ExternalLink, Factory, Network, Pencil, Plus, Radio, ShieldCheck, Trash2, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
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
import { useApiResource } from "@/lib/use-api-resource";

type EngineType = "NATIVE" | "TRACCAR_BRIDGE" | "PENDING";
type TransportType = "TCP" | "UDP" | "HTTP" | "HTTPS";
type EnvType = "PROD" | "DEV";
type LifecycleType =
  | "SPECIFICATION_ONLY"
  | "SERVER_PROTOCOL_VERIFIED"
  | "UNVERIFIED_ON_BENCH"
  | "PILOT_CERTIFIED"
  | "SUPPLY_UNCONFIRMED"
  | "END_OF_LIFE";

interface ManufacturerRow {
  id: string;
  name: string;
  slug: string;
  websiteUrl: string | null;
  supportEmail: string | null;
  notes: string | null;
  isActive: boolean;
  _count?: { models: number };
}

interface DecoderRow {
  key: string;
  engine: "NATIVE" | "TRACCAR_BRIDGE" | "NONE";
  transport: TransportType;
  defaultPublicPort: number;
  defaultInternalPort: number | null;
  boundPort: number | null;
  listening: boolean;
  supportedModels: readonly string[];
  aliases: readonly string[];
  packetFormat: string;
  authMethod: string;
  status: "SUPPORTED" | "EXTERNAL_BRIDGE" | "CODE_ADAPTER_REQUIRED";
}

interface EndpointRow {
  id: string;
  protocolFamilyId: string;
  environment: EnvType;
  host: string;
  port: number;
  internalPort?: number | null;
  publicPort?: number;
  resolvedInternalPort?: number | null;
  decoderSupported?: boolean;
  listenerActive?: boolean;
  transport: TransportType;
  tlsEnabled: boolean;
  isActive: boolean;
  publicDisplay: boolean;
  notes: string | null;
  protocolFamily?: { id: string; code: string; displayName: string };
}

interface ProtocolRow {
  id: string;
  code: string;
  displayName: string;
  aliases: string[];
  engine: EngineType;
  adapterKey: string | null;
  defaultTransport: TransportType;
  defaultPort: number;
  capabilities: Record<string, unknown> | null;
  framingNotes: string | null;
  status: string;
  endpoints?: EndpointRow[];
  _count?: { models: number };
}

interface WiringPin {
  wire: string;
  color: string;
  connectTo: string;
  note: string;
}

interface CompatibilityChecklist {
  benchLoginCaptured?: boolean;
  benchGpsFixCaptured?: boolean;
  offlineTransitionVerified?: boolean;
  signedOffAt?: string | null;
}

interface DeviceModelRow {
  id: string;
  brand: string;
  model: string;
  sku: string | null;
  protocol: string;
  defaultPort: number;
  protocolFamilyId: string | null;
  manufacturerId?: string | null;
  modelNumber?: string | null;
  packetFormat?: string | null;
  authMethod?: string | null;
  heartbeatIntervalSec?: number;
  defaultReportingIntervalSec?: number;
  offlineThresholdSec?: number | null;
  gpsStaleThresholdSec?: number;
  documentationUrl?: string | null;
  isActiveForCustomers?: boolean;
  compatibilityChecklist?: CompatibilityChecklist | null;
  cellular: string | null;
  bands: string | null;
  auBand28: boolean;
  auCompatible: boolean | null;
  lifecycleStatus: LifecycleType;
  verificationNote: string | null;
  features: Record<string, unknown> | null;
  wiringDiagram: WiringPin[] | null;
  protocolFamily?: { id: string; code: string; displayName: string; engine: string } | null;
  manufacturer?: { id: string; name: string; slug: string } | null;
}

/** Grounded in `backend/src/gateway/gateway.module.ts` native adapters. */
const NATIVE_DECODERS = new Set(["teltonika", "gt06", "jt808", "osmand"]);

/** Grounded in `deploy/traccar.dev.xml` `protocols.enable` bridge listeners. */
const TRACCAR_BRIDGE_PORTS: Record<string, number> = {
  jt808: 5015,
  h02: 5013,
  gl200: 5004,
  ruptela: 5046,
  meitrack: 5020,
  gps103: 5001,
  suntech: 5011,
  galileo: 5034,
  t800x: 5094,
  eelink: 5064,
  watch: 5093,
  calamp: 5082,
  osmand: 5055,
};

const BAND_PRESETS = ["B1", "B2", "B3", "B4", "B5", "B7", "B8", "B12", "B13", "B18", "B19", "B20", "B26", "B28", "B40", "B66", "B71", "B85"];

const LIFECYCLE_OPTIONS: LifecycleType[] = [
  "SPECIFICATION_ONLY",
  "SERVER_PROTOCOL_VERIFIED",
  "UNVERIFIED_ON_BENCH",
  "PILOT_CERTIFIED",
  "SUPPLY_UNCONFIRMED",
  "END_OF_LIFE",
];

const DEFAULT_WIRING_TEMPLATE: WiringPin[] = [
  { wire: "Pin 1 · VCC (+)", color: "Red", connectTo: "Constant 10–30V DC fused (3A)", note: "Permanent battery feed" },
  { wire: "Pin 2 · GND (-)", color: "Black", connectTo: "Chassis ground bolt", note: "Clean bare metal" },
  { wire: "Pin 3 · DIN1 (IGN)", color: "Yellow", connectTo: "Switched ignition (ACC)", note: "Key ON high" },
  { wire: "Pin 4 · AIN1", color: "Grey", connectTo: "Analog sensor (0–30V DC)", note: "Optional fuel/LLS" },
  { wire: "Pin 5 · DOUT1", color: "White", connectTo: "Relay coil (max 0.5A)", note: "Optional immobilizer/buzzer" },
];

const DECODER_WARNING_TEXT = "Registered — requires native decoder or Traccar bridge for live parsing";

function getDecoderStatus(pf: ProtocolRow): { tone: "native" | "bridge" | "unparsed"; label: string } {
  const code = pf.code.toLowerCase();
  if (pf.engine === "NATIVE" && NATIVE_DECODERS.has(code)) {
    return { tone: "native", label: "Native decoder active" };
  }
  if (pf.engine === "TRACCAR_BRIDGE" && TRACCAR_BRIDGE_PORTS[code] !== undefined) {
    return { tone: "bridge", label: `Traccar bridge port configured (:${TRACCAR_BRIDGE_PORTS[code]})` };
  }
  return { tone: "unparsed", label: DECODER_WARNING_TEXT };
}

function ModalShell({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-[#1E3354]">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#10213A] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

async function apiMutate(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetchWithAuthRetry(path, DEFAULT_TENANT_ID, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    let detail = `Request failed (HTTP ${res.status})`;
    try {
      const json = (await res.json()) as { message?: string | string[] };
      if (Array.isArray(json?.message)) detail = json.message.join("; ");
      else if (typeof json?.message === "string" && json.message.trim()) detail = json.message;
    } catch {
      // keep status error
    }
    throw new Error(detail);
  }
  return res.json();
}

export function DeviceIntegrationConsole() {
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
  const isSuperAdmin = effectiveRole === "SUPER_ADMIN";

  const [tab, setTab] = useState<"protocols" | "manufacturers" | "models" | "endpoints" | "decoders">("protocols");
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Super Admin uses full CRUD endpoints; Reseller reads public registry safely (no 403 banners).
  const protocolsRes = useApiResource<ProtocolRow[]>(isSuperAdmin ? "/api/admin/protocols" : "/api/protocols");
  const manufacturersRes = useApiResource<ManufacturerRow[]>(isSuperAdmin ? "/api/admin/manufacturers" : null);
  const modelsRes = useApiResource<DeviceModelRow[]>(isSuperAdmin ? "/api/admin/device-models" : "/api/device-models");
  const endpointsRes = useApiResource<EndpointRow[]>(isSuperAdmin ? "/api/admin/endpoints" : null);
  const decodersRes = useApiResource<{ decoders: DecoderRow[] }>(isSuperAdmin ? "/api/admin/decoders" : null);

  const protocols = useMemo(() => protocolsRes.data ?? [], [protocolsRes.data]);
  const manufacturers = useMemo(() => manufacturersRes.data ?? [], [manufacturersRes.data]);
  const models = useMemo(() => modelsRes.data ?? [], [modelsRes.data]);
  const decoders = useMemo(
    () => (decodersRes.data?.decoders ?? []).map((d) => ({ ...d, id: `${d.engine}-${d.key}` })),
    [decodersRes.data],
  );
  const endpoints = useMemo<EndpointRow[]>(() => {
    if (isSuperAdmin) return endpointsRes.data ?? [];
    return protocols.flatMap((p) =>
      (p.endpoints ?? []).map((ep) => ({
        ...ep,
        protocolFamilyId: p.id,
        protocolFamily: { id: p.id, code: p.code, displayName: p.displayName },
      })),
    );
  }, [isSuperAdmin, endpointsRes.data, protocols]);

  const reloadAll = async () => {
    await Promise.all([
      protocolsRes.mutate(),
      modelsRes.mutate(),
      isSuperAdmin ? manufacturersRes.mutate() : Promise.resolve(undefined),
      isSuperAdmin ? endpointsRes.mutate() : Promise.resolve(undefined),
      isSuperAdmin ? decodersRes.mutate() : Promise.resolve(undefined),
    ]);
  };

  // --- Manufacturer modal state ---
  const [mfgModalOpen, setMfgModalOpen] = useState(false);
  const [editingMfg, setEditingMfg] = useState<ManufacturerRow | null>(null);
  const [mfgName, setMfgName] = useState("");
  const [mfgWebsite, setMfgWebsite] = useState("");
  const [mfgEmail, setMfgEmail] = useState("");
  const [mfgNotes, setMfgNotes] = useState("");

  const openMfgModal = (row?: ManufacturerRow) => {
    setEditingMfg(row ?? null);
    setMfgName(row?.name ?? "");
    setMfgWebsite(row?.websiteUrl ?? "");
    setMfgEmail(row?.supportEmail ?? "");
    setMfgNotes(row?.notes ?? "");
    setMfgModalOpen(true);
  };

  const saveManufacturer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const payload = {
        name: mfgName.trim(),
        websiteUrl: mfgWebsite.trim() || null,
        supportEmail: mfgEmail.trim() || null,
        notes: mfgNotes.trim() || null,
      };
      if (editingMfg) {
        await apiMutate(`/api/admin/manufacturers/${editingMfg.id}`, "PATCH", payload);
        setFeedback({ tone: "success", text: `Updated manufacturer "${payload.name}".` });
      } else {
        await apiMutate("/api/admin/manufacturers", "POST", payload);
        setFeedback({ tone: "success", text: `Added manufacturer "${payload.name}".` });
      }
      setMfgModalOpen(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Failed to save manufacturer." });
    } finally {
      setBusy(false);
    }
  };

  // --- Protocol modal state ---
  const [protoModalOpen, setProtoModalOpen] = useState(false);
  const [editingProto, setEditingProto] = useState<ProtocolRow | null>(null);
  const [pName, setPName] = useState("");
  const [pCode, setPCode] = useState("");
  const [pPort, setPPort] = useState("5015");
  const [pTransport, setPTransport] = useState<TransportType>("TCP");
  const [pEngine, setPEngine] = useState<EngineType>("TRACCAR_BRIDGE");
  const [pAdapterKey, setPAdapterKey] = useState("");
  const [pDocsUrl, setPDocsUrl] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pStatus, setPStatus] = useState("ACTIVE");

  const openProtoModal = (row?: ProtocolRow) => {
    setEditingProto(row ?? null);
    setPName(row?.displayName ?? "");
    setPCode(row?.code ?? "");
    setPPort(String(row?.defaultPort ?? 5015));
    setPTransport(row?.defaultTransport ?? "TCP");
    setPEngine(row?.engine ?? "TRACCAR_BRIDGE");
    setPAdapterKey(row?.adapterKey ?? "");
    setPDocsUrl(typeof row?.capabilities?.docsUrl === "string" ? row.capabilities.docsUrl : "");
    setPNotes(row?.framingNotes ?? "");
    setPStatus(row?.status ?? "ACTIVE");
    setProtoModalOpen(true);
  };

  const saveProtocol = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const capabilities = {
        ...(editingProto?.capabilities ?? {}),
        ...(pDocsUrl.trim() ? { docsUrl: pDocsUrl.trim() } : { docsUrl: undefined }),
      };
      if (editingProto) {
        await apiMutate(`/api/admin/protocols/${editingProto.id}`, "PATCH", {
          displayName: pName.trim(),
          defaultPort: Number(pPort),
          defaultTransport: pTransport,
          engine: pEngine,
          adapterKey: pAdapterKey.trim() || null,
          capabilities,
          framingNotes: pNotes.trim() || null,
          status: pStatus,
        });
        setFeedback({ tone: "success", text: `Updated protocol "${pName.trim()}".` });
      } else {
        await apiMutate("/api/admin/protocols", "POST", {
          code: pCode.trim().toLowerCase(),
          displayName: pName.trim(),
          defaultPort: Number(pPort),
          defaultTransport: pTransport,
          engine: pEngine,
          adapterKey: pAdapterKey.trim() || null,
          capabilities,
          framingNotes: pNotes.trim() || null,
          status: pStatus,
        });
        setFeedback({ tone: "success", text: `Added protocol "${pName.trim()}". ${!NATIVE_DECODERS.has(pCode.trim().toLowerCase()) && TRACCAR_BRIDGE_PORTS[pCode.trim().toLowerCase()] === undefined ? DECODER_WARNING_TEXT : ""}` });
      }
      setProtoModalOpen(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Failed to save protocol family." });
    } finally {
      setBusy(false);
    }
  };

  // --- Device Model modal state ---
  const [modelModalOpen, setModelModalOpen] = useState(false);
  const [editingModel, setEditingModel] = useState<DeviceModelRow | null>(null);
  const [mBrand, setMBrand] = useState("");
  const [mModel, setMModel] = useState("");
  const [mSku, setMSku] = useState("");
  const [mProtoFamilyId, setMProtoFamilyId] = useState("");
  const [mCellular, setMCellular] = useState("");
  const [mBands, setMBands] = useState("");
  const [mAuBand28, setMAuBand28] = useState(false);
  const [mLifecycle, setMLifecycle] = useState<LifecycleType>("UNVERIFIED_ON_BENCH");
  const [mVerificationNote, setMVerificationNote] = useState("");
  const [mSourceUrl, setMSourceUrl] = useState("");
  const [mManufacturerId, setMManufacturerId] = useState("");
  const [mModelNumber, setMModelNumber] = useState("");
  const [mPacketFormat, setMPacketFormat] = useState("");
  const [mAuthMethod, setMAuthMethod] = useState("IMEI_HANDSHAKE");
  const [mHeartbeatSec, setMHeartbeatSec] = useState("180");
  const [mReportingSec, setMReportingSec] = useState("30");
  const [mOfflineSec, setMOfflineSec] = useState("");
  const [mGpsStaleSec, setMGpsStaleSec] = useState("300");
  const [mDocUrl, setMDocUrl] = useState("");
  const [mActiveForCust, setMActiveForCust] = useState(false);
  const [chkLogin, setChkLogin] = useState(false);
  const [chkFix, setChkFix] = useState(false);
  const [chkOffline, setChkOffline] = useState(false);
  const [chkSignedOffAt, setChkSignedOffAt] = useState("");
  const [mWiringJson, setMWiringJson] = useState("");
  const [mWiringErr, setMWiringErr] = useState<string | null>(null);
  // Features checkboxes (NL01 vs NL02 distinction explicit)
  const [featGps, setFeatGps] = useState(true);
  const [featBle, setFeatBle] = useState(false);
  const [featIp67, setFeatIp67] = useState(false);
  const [featCanbus, setFeatCanbus] = useState(false);
  const [featAudio, setFeatAudio] = useState(false);
  const [featCamera, setFeatCamera] = useState(false);
  const [featCameraNote, setFeatCameraNote] = useState("");
  const [featOneWire, setFeatOneWire] = useState(false);
  const [featRfid, setFeatRfid] = useState(false);
  const [featRelay, setFeatRelay] = useState(true);
  const [featFuel, setFeatFuel] = useState(false);
  const [featExtGnss, setFeatExtGnss] = useState(false);
  const [featRs232, setFeatRs232] = useState("0");
  const [featBatteryMah, setFeatBatteryMah] = useState("");
  const [featHarness, setFeatHarness] = useState("");

  const openModelModal = (row?: DeviceModelRow) => {
    setEditingModel(row ?? null);
    setMBrand(row?.brand ?? "");
    setMModel(row?.model ?? "");
    setMSku(row?.sku ?? "");
    const defaultPf = row?.protocolFamilyId ?? protocols.find((p) => p.code === row?.protocol)?.id ?? protocols[0]?.id ?? "";
    setMProtoFamilyId(defaultPf);
    setMCellular(row?.cellular ?? "");
    setMBands(row?.bands ?? "");
    setMAuBand28(Boolean(row?.auBand28));
    setMLifecycle(row?.lifecycleStatus ?? "UNVERIFIED_ON_BENCH");
    setMVerificationNote(row?.verificationNote ?? "");
    setMManufacturerId(row?.manufacturerId ?? "");
    setMModelNumber(row?.modelNumber ?? "");
    setMPacketFormat(row?.packetFormat ?? "");
    setMAuthMethod(row?.authMethod ?? "IMEI_HANDSHAKE");
    setMHeartbeatSec(String(row?.heartbeatIntervalSec ?? 180));
    setMReportingSec(String(row?.defaultReportingIntervalSec ?? 30));
    setMOfflineSec(row?.offlineThresholdSec ? String(row.offlineThresholdSec) : "");
    setMGpsStaleSec(String(row?.gpsStaleThresholdSec ?? 300));
    setMDocUrl(row?.documentationUrl ?? "");
    setMActiveForCust(Boolean(row?.isActiveForCustomers));
    const chk = row?.compatibilityChecklist ?? {};
    setChkLogin(Boolean(chk.benchLoginCaptured));
    setChkFix(Boolean(chk.benchGpsFixCaptured));
    setChkOffline(Boolean(chk.offlineTransitionVerified));
    setChkSignedOffAt(typeof chk.signedOffAt === "string" ? chk.signedOffAt : "");
    const f = row?.features ?? {};
    setMSourceUrl(typeof f.sourceUrl === "string" ? f.sourceUrl : "");
    setFeatGps(f.gps !== false);
    setFeatBle(Boolean(f.ble5 || f.ble || f.ble54));
    setFeatIp67(Boolean(f.ip67));
    setFeatCanbus(Boolean(f.canbus || f.rs485OrCanbus || f.can));
    setFeatAudio(Boolean(f.audioPort35mm));
    setFeatCamera(Boolean(f.camera));
    setFeatCameraNote(typeof f.cameraNote === "string" ? f.cameraNote : "");
    setFeatOneWire(Boolean(f.oneWireTemp || f.oneWireTempMax8));
    setFeatRfid(Boolean(f.rfidIbutton));
    setFeatRelay(Boolean(f.relayDout1 || f.immobilizer));
    setFeatFuel(Boolean(f.fuelAnalogRs232));
    setFeatExtGnss(f.gnssAntenna === "EXTERNAL");
    setFeatRs232(typeof f.rs232Ports === "number" ? String(f.rs232Ports) : "0");
    setFeatBatteryMah(typeof f.backupBatteryMah === "number" ? String(f.backupBatteryMah) : "");
    setFeatHarness(typeof f.cableHarness === "string" ? f.cableHarness : "");
    setMWiringJson(row?.wiringDiagram ? JSON.stringify(row.wiringDiagram, null, 2) : "");
    setMWiringErr(null);
    setModelModalOpen(true);
  };

  const toggleBandPreset = (band: string) => {
    const tokens = mBands
      .split(/[,/\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const has = tokens.includes(band);
    const next = has ? tokens.filter((t) => t !== band) : [...tokens, band];
    setMBands(next.join("/"));
    if (band === "B28") setMAuBand28(!has);
  };

  const saveDeviceModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setMWiringErr(null);
    let parsedWiring: WiringPin[] | undefined;
    if (mWiringJson.trim()) {
      try {
        const parsed = JSON.parse(mWiringJson);
        if (!Array.isArray(parsed)) throw new Error("wiringDiagram must be a JSON array of { wire, color, connectTo, note } objects.");
        parsedWiring = parsed as WiringPin[];
      } catch (err) {
        setMWiringErr(err instanceof Error ? err.message : "Invalid JSON.");
        return;
      }
    }
    const pf = protocols.find((p) => p.id === mProtoFamilyId);
    if (!pf) {
      setFeedback({ tone: "error", text: "Select a valid protocol family." });
      return;
    }

    const features: Record<string, unknown> = {
      ...(editingModel?.features ?? {}),
      gps: featGps,
      ble5: featBle,
      ip67: featIp67,
      canbus: featCanbus,
      rs485OrCanbus: featCanbus,
      audioPort35mm: featAudio,
      camera: featCamera,
      ...(featCameraNote.trim() ? { cameraNote: featCameraNote.trim() } : {}),
      oneWireTemp: featOneWire,
      rfidIbutton: featRfid,
      relayDout1: featRelay,
      fuelAnalogRs232: featFuel,
      gnssAntenna: featExtGnss ? "EXTERNAL" : "INTERNAL",
      rs232Ports: Math.max(0, Number(featRs232) || 0),
      ...(featBatteryMah.trim() ? { backupBatteryMah: Number(featBatteryMah) } : {}),
      ...(featHarness.trim() ? { cableHarness: featHarness.trim() } : {}),
      ...(mSourceUrl.trim() ? { sourceUrl: mSourceUrl.trim() } : {}),
    };

    const payload = {
      brand: mBrand.trim(),
      model: mModel.trim(),
      sku: mSku.trim() || null,
      protocolFamilyId: pf.id,
      protocol: pf.code,
      defaultPort: pf.defaultPort,
      manufacturerId: mManufacturerId || null,
      modelNumber: mModelNumber.trim() || null,
      packetFormat: mPacketFormat.trim() || null,
      authMethod: mAuthMethod.trim() || null,
      heartbeatIntervalSec: Number(mHeartbeatSec) || 180,
      defaultReportingIntervalSec: Number(mReportingSec) || 30,
      offlineThresholdSec: mOfflineSec.trim() ? Number(mOfflineSec) : null,
      gpsStaleThresholdSec: Number(mGpsStaleSec) || 300,
      documentationUrl: mDocUrl.trim() || null,
      isActiveForCustomers: mActiveForCust,
      compatibilityChecklist: {
        benchLoginCaptured: chkLogin,
        benchGpsFixCaptured: chkFix,
        offlineTransitionVerified: chkOffline,
        signedOffAt: chkSignedOffAt.trim() || null,
      },
      cellular: mCellular.trim() || null,
      bands: mBands.trim() || null,
      auBand28: mAuBand28,
      lifecycleStatus: mLifecycle,
      verificationNote: mVerificationNote.trim() || null,
      features,
      ...(parsedWiring !== undefined ? { wiringDiagram: parsedWiring } : {}),
    };

    setBusy(true);
    setFeedback(null);
    try {
      if (editingModel) {
        await apiMutate(`/api/admin/device-models/${editingModel.id}`, "PATCH", payload);
        setFeedback({ tone: "success", text: `Updated device model "${payload.brand} ${payload.model}".` });
      } else {
        await apiMutate("/api/admin/device-models", "POST", payload);
        setFeedback({ tone: "success", text: `Added "${payload.brand} ${payload.model}" on ${pf.code.toUpperCase()} :${pf.defaultPort}. Live in /pair-device and /device-compatibility.` });
      }
      setModelModalOpen(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Failed to save device model." });
    } finally {
      setBusy(false);
    }
  };

  // --- Endpoint modal state ---
  const [epModalOpen, setEpModalOpen] = useState(false);
  const [editingEp, setEditingEp] = useState<EndpointRow | null>(null);
  const [eProtoFamilyId, setEProtoFamilyId] = useState("");
  const [eHost, setEHost] = useState("gps.fleetpulse.com.au");
  const [ePort, setEPort] = useState("5015");
  const [eInternalPort, setEInternalPort] = useState("");
  const [eTransport, setETransport] = useState<TransportType>("TCP");
  const [eEnv, setEEnv] = useState<EnvType>("PROD");
  const [eActive, setEActive] = useState(true);
  const [eTls, setETls] = useState(false);
  const [eNotes, setENotes] = useState("");

  const openEpModal = (row?: EndpointRow) => {
    setEditingEp(row ?? null);
    setEProtoFamilyId(row?.protocolFamilyId ?? protocols[0]?.id ?? "");
    setEHost(row?.host ?? "gps.fleetpulse.com.au");
    setEPort(String(row?.port ?? 5015));
    setEInternalPort(row?.internalPort ? String(row.internalPort) : "");
    setETransport(row?.transport ?? "TCP");
    setEEnv(row?.environment ?? "PROD");
    setEActive(row?.isActive ?? true);
    setETls(Boolean(row?.tlsEnabled));
    setENotes(row?.notes ?? "");
    setEpModalOpen(true);
  };

  const saveEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      if (editingEp) {
        await apiMutate(`/api/admin/endpoints/${editingEp.id}`, "PATCH", {
          host: eHost.trim(),
          port: Number(ePort),
          internalPort: eInternalPort.trim() ? Number(eInternalPort) : null,
          transport: eTransport,
          environment: eEnv,
          isActive: eActive,
          tlsEnabled: eTls,
          notes: eNotes.trim() || null,
        });
        setFeedback({ tone: "success", text: `Updated endpoint ${eHost.trim()}:${ePort} (${eEnv}).` });
      } else {
        await apiMutate("/api/admin/endpoints", "POST", {
          protocolFamilyId: eProtoFamilyId,
          host: eHost.trim(),
          port: Number(ePort),
          internalPort: eInternalPort.trim() ? Number(eInternalPort) : null,
          transport: eTransport,
          environment: eEnv,
          isActive: eActive,
          tlsEnabled: eTls,
          publicDisplay: eEnv === "PROD",
          notes: eNotes.trim() || null,
        });
        setFeedback({ tone: "success", text: `Created endpoint ${eHost.trim()}:${ePort} (${eEnv}).` });
      }
      setEpModalOpen(false);
      await reloadAll();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Couldn't save server port." });
    } finally {
      setBusy(false);
    }
  };

  // --- Shared Delete confirmation ---
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "protocol" | "manufacturer" | "model" | "endpoint"; id: string; label: string } | null>(null);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setFeedback(null);
    try {
      const url =
        deleteTarget.kind === "protocol"
          ? `/api/admin/protocols/${deleteTarget.id}`
          : deleteTarget.kind === "manufacturer"
            ? `/api/admin/manufacturers/${deleteTarget.id}`
            : deleteTarget.kind === "model"
              ? `/api/admin/device-models/${deleteTarget.id}`
              : `/api/admin/endpoints/${deleteTarget.id}`;
      await apiMutate(url, "DELETE");
      setFeedback({ tone: "success", text: `Deleted ${deleteTarget.label}.` });
      setDeleteTarget(null);
      await reloadAll();
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Delete failed." });
    } finally {
      setBusy(false);
    }
  };

  const openWiringPreview = async (modelId: string) => {
    try {
      const res = await fetchWithAuthRetry(`/api/onboarding/device-models/${modelId}/wiring-diagram`, DEFAULT_TENANT_ID);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setFeedback({ tone: "error", text: err instanceof Error ? err.message : "Could not load wiring SVG." });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Settings", href: "/settings/general" },
          { label: "Device Integration" },
        ]}
        title="Device Integration Registry"
        badge={`${protocols.length} Protocols · ${models.length} Models`}
        description="Manage manufacturers, protocols, tracker models, wiring sheets, and server ports."
      />

      {!isSuperAdmin && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Read-only for Reseller — Super Admin permissions are required to add, edit, or delete registry records.</span>
        </div>
      )}

      <ResourceStatusBanner
        resources={isSuperAdmin ? [protocolsRes, modelsRes, endpointsRes] : [protocolsRes, modelsRes]}
        title="Unable to load device registry"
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

      {/* Honest decoder boundary alert */}
      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-100">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          <strong>Decoder Boundary Notice:</strong> Adding a protocol row registers metadata for installers and catalogs only — it does <em>not</em> compile a packet parser. Unknown protocols require either a native adapter in <code className="font-mono">backend/src/gateway/</code> or an enabled Traccar bridge port before live data can be read.
        </span>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => setTab("protocols")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold cursor-pointer ${tab === "protocols" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
        >
          <Radio className="h-3.5 w-3.5" aria-hidden="true" /> Protocol Families ({protocols.length})
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab("manufacturers")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold cursor-pointer ${tab === "manufacturers" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
          >
            <Factory className="h-3.5 w-3.5" aria-hidden="true" /> Manufacturers ({manufacturers.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab("models")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold cursor-pointer ${tab === "models" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
        >
          <Cpu className="h-3.5 w-3.5" aria-hidden="true" /> Device Models ({models.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("endpoints")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold cursor-pointer ${tab === "endpoints" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
        >
          <Network className="h-3.5 w-3.5" aria-hidden="true" /> Server Ports ({endpoints.length})
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab("decoders")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold cursor-pointer ${tab === "decoders" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Decoders &amp; Compatibility ({decoders.length})
          </button>
        )}
      </div>

      {/* Panel A: Protocol Families */}
      {tab === "protocols" && (
        <DataTable
          title="Protocol Families"
          total={protocols.length}
          loading={protocolsRes.isLoading}
          error={protocolsRes.errorMessage}
          onRetry={() => void protocolsRes.retry()}
          rows={protocols}
          headerActions={
            isSuperAdmin ? (
              <button
                type="button"
                onClick={() => openProtoModal()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Protocol
              </button>
            ) : null
          }
          columns={[
            {
              key: "name",
              header: "Protocol",
              render: (r) => (
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{r.displayName}</div>
                  <div className="font-mono text-[11px] text-slate-500">{r.code}{r.adapterKey ? ` · adapter: ${r.adapterKey}` : ""}</div>
                </div>
              ),
            },
            {
              key: "port",
              header: "Default Port",
              render: (r) => <span className="font-mono">{r.defaultTransport} :{r.defaultPort}</span>,
            },
            {
              key: "engine",
              header: "Engine",
              render: (r) => (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold dark:bg-[#10213A]">
                  {r.engine}
                </span>
              ),
            },
            {
              key: "decoder",
              header: "Decoder Status",
              render: (r) => {
                const st = getDecoderStatus(r);
                const cls =
                  st.tone === "native"
                    ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : st.tone === "bridge"
                      ? "bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200"
                      : "bg-amber-100 text-amber-950 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-100 dark:border-amber-700";
                return <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${cls}`}>{st.tone === "unparsed" && <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />}{st.label}</span>;
              },
            },
            {
              key: "models",
              header: "Models",
              align: "right",
              render: (r) => <span className="tabular-nums">{r._count?.models ?? 0}</span>,
            },
            ...(isSuperAdmin
              ? [
                  {
                    key: "act",
                    header: "Actions",
                    align: "right" as const,
                    render: (r: ProtocolRow) => (
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" aria-label={`Edit protocol ${r.code}`} onClick={() => openProtoModal(r)} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold hover:bg-slate-50 dark:border-[#1E3354] cursor-pointer">
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button type="button" aria-label={`Delete protocol ${r.code}`} onClick={() => setDeleteTarget({ kind: "protocol", id: r.id, label: `protocol ${r.code}` })} className="rounded border border-red-200 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 cursor-pointer">
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {/* Panel M: Manufacturers */}
      {tab === "manufacturers" && isSuperAdmin && (
        <DataTable
          title="GPS Hardware Manufacturers"
          total={manufacturers.length}
          loading={manufacturersRes.isLoading}
          error={manufacturersRes.errorMessage}
          onRetry={() => void manufacturersRes.retry()}
          rows={manufacturers}
          headerActions={
            <button type="button" onClick={() => openMfgModal()} className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Manufacturer
            </button>
          }
          columns={[
            { key: "name", header: "Manufacturer", render: (r) => <div><div className="font-semibold">{r.name}</div><div className="font-mono text-[10px] text-slate-500">{r.slug}</div></div> },
            { key: "web", header: "Website", render: (r) => r.websiteUrl ? <a href={r.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-[#1D4ED8] hover:underline">{r.websiteUrl}</a> : "—" },
            { key: "email", header: "Support Email", render: (r) => r.supportEmail ?? "—" },
            { key: "models", header: "Models", align: "right", render: (r) => <span className="tabular-nums">{r._count?.models ?? 0}</span> },
            {
              key: "act",
              header: "Actions",
              align: "right",
              render: (r) => (
                <div className="inline-flex items-center gap-1.5">
                  <button type="button" aria-label={`Edit manufacturer ${r.name}`} onClick={() => openMfgModal(r)} className="rounded border border-slate-300 px-2 py-1 text-[10px] cursor-pointer"><Pencil className="h-3 w-3" /></button>
                  <button type="button" aria-label={`Delete manufacturer ${r.name}`} onClick={() => setDeleteTarget({ kind: "manufacturer", id: r.id, label: `manufacturer ${r.name}` })} className="rounded border border-red-200 px-2 py-1 text-[10px] text-red-700 cursor-pointer"><Trash2 className="h-3 w-3" /></button>
                </div>
              ),
            },
          ]}
        />
      )}

      {/* Panel D: Decoders & Compatibility */}
      {tab === "decoders" && isSuperAdmin && (
        <DataTable
          title="Registered Runtime Decoders & Compatibility"
          total={decoders.length}
          loading={decodersRes.isLoading}
          error={decodersRes.errorMessage}
          onRetry={() => void decodersRes.retry()}
          rows={decoders}
          columns={[
            { key: "key", header: "Protocol Key", render: (r) => <span className="font-mono font-semibold">{r.key}</span> },
            { key: "engine", header: "Engine", render: (r) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold dark:bg-[#10213A]">{r.engine}</span> },
            { key: "ports", header: "Public / Internal Port", render: (r) => <span className="font-mono">{r.transport} :{r.defaultPublicPort} / {r.boundPort ?? r.defaultInternalPort ? `:${r.boundPort ?? r.defaultInternalPort}` : "—"}</span> },
            { key: "fmt", header: "Packet Format / Auth", render: (r) => <div className="text-[11px]"><div>{r.packetFormat}</div><div className="font-mono text-[10px] text-slate-500">{r.authMethod}</div></div> },
            {
              key: "status",
              header: "Decoder Status",
              render: (r) => (
                <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                  r.status === "SUPPORTED"
                    ? "bg-emerald-100 text-emerald-900"
                    : r.status === "EXTERNAL_BRIDGE"
                      ? "bg-sky-100 text-sky-900"
                      : "bg-amber-100 text-amber-950 border border-amber-300"
                }`}>
                  {r.status === "CODE_ADAPTER_REQUIRED" && <AlertTriangle className="h-3 w-3" />}
                  {r.status}
                  {r.listening ? " · LISTENING" : ""}
                </span>
              ),
            },
          ]}
        />
      )}

      {/* Panel B: Device Models */}
      {tab === "models" && (
        <DataTable
          title="Device Models"
          total={models.length}
          loading={modelsRes.isLoading}
          error={modelsRes.errorMessage}
          onRetry={() => void modelsRes.retry()}
          rows={models}
          headerActions={
            isSuperAdmin ? (
              <button
                type="button"
                onClick={() => openModelModal()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Device Model
              </button>
            ) : null
          }
          columns={[
            {
              key: "device",
              header: "Brand / Model",
              render: (r) => (
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">{r.brand} {r.model}</div>
                  {r.sku && <div className="text-[11px] text-slate-500">{r.sku}</div>}
                </div>
              ),
            },
            {
              key: "proto",
              header: "Protocol",
              render: (r) => <span className="font-mono">{r.protocol} :{r.defaultPort}</span>,
            },
            {
              key: "b28",
              header: "AU Band 28",
              render: (r) =>
                r.auBand28 ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">Yes</span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-[#10213A] dark:text-slate-300">Verify</span>
                ),
            },
            {
              key: "cam",
              header: "I/O Key Specs",
              render: (r) => {
                const f = r.features ?? {};
                const rs = typeof f.rs232Ports === "number" ? `${f.rs232Ports}×RS232` : null;
                const cam = f.camera === true ? "Camera" : f.camera === false ? "No camera" : null;
                const ant = f.gnssAntenna === "EXTERNAL" ? "Ext GNSS" : f.gnssAntenna === "INTERNAL" ? "Int GNSS" : null;
                const pins = Array.isArray(r.wiringDiagram) ? `${r.wiringDiagram.length} pins` : "No wiring";
                return <span className="text-[11px] text-slate-600 dark:text-slate-300">{[rs, ant, cam, pins].filter(Boolean).join(" · ")}</span>;
              },
            },
            {
              key: "status",
              header: "Lifecycle",
              render: (r) => (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold dark:bg-[#10213A]">
                  {r.lifecycleStatus}
                </span>
              ),
            },
            {
              key: "svg",
              header: "SVG",
              align: "center",
              render: (r) => (
                <button type="button" onClick={() => void openWiringPreview(r.id)} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer dark:text-sky-400">
                  View <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </button>
              ),
            },
            ...(isSuperAdmin
              ? [
                  {
                    key: "act",
                    header: "Actions",
                    align: "right" as const,
                    render: (r: DeviceModelRow) => (
                      <div className="inline-flex items-center gap-1.5">
                        <button type="button" aria-label={`Edit model ${r.model}`} onClick={() => openModelModal(r)} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold hover:bg-slate-50 dark:border-[#1E3354] cursor-pointer">
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button type="button" aria-label={`Delete model ${r.model}`} onClick={() => setDeleteTarget({ kind: "model", id: r.id, label: `${r.brand} ${r.model}` })} className="rounded border border-red-200 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 cursor-pointer">
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      {/* Panel C: Server Ports */}
      {tab === "endpoints" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
            Server port changes save immediately for setup cards and the Device Library. Live listeners bind at startup via <code className="font-mono">GATEWAY_*_PORT</code> environment settings.
          </div>
          <DataTable
            title="Server Ports"
            total={endpoints.length}
            loading={isSuperAdmin ? endpointsRes.isLoading : protocolsRes.isLoading}
            error={isSuperAdmin ? endpointsRes.errorMessage : protocolsRes.errorMessage}
            onRetry={() => void reloadAll()}
            rows={endpoints}
            headerActions={
              isSuperAdmin ? (
                <button
                  type="button"
                  onClick={() => openEpModal()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add Endpoint
                </button>
              ) : null
            }
            columns={[
              {
                key: "proto",
                header: "Protocol",
                render: (r) => <span className="font-mono font-semibold">{r.protocolFamily?.code ?? r.protocolFamilyId}</span>,
              },
              {
                key: "hp",
                header: "Host : Public / Internal Port",
                render: (r) => (
                  <div className="font-mono">
                    <div>{r.host}:{r.publicPort ?? r.port}</div>
                    <div className="text-[10px] text-slate-500">
                      Internal: {r.resolvedInternalPort ?? r.internalPort ? `:${r.resolvedInternalPort ?? r.internalPort}` : "—"}
                      {r.listenerActive ? " · LISTENING" : ""}
                    </div>
                  </div>
                ),
              },
              {
                key: "transport",
                header: "Transport",
                render: (r) => <span>{r.transport}{r.tlsEnabled ? " + TLS" : ""}</span>,
              },
              {
                key: "env",
                header: "Env",
                render: (r) => (
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.environment === "PROD" ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200" : "bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200"}`}>
                    {r.environment}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                render: (r) => (
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.isActive ? "bg-emerald-100 text-emerald-900" : "bg-slate-200 text-slate-700"}`}>
                    {r.isActive ? "ACTIVE" : "INACTIVE"}
                  </span>
                ),
              },
              ...(isSuperAdmin
                ? [
                    {
                      key: "act",
                      header: "Actions",
                      align: "right" as const,
                      render: (r: EndpointRow) => (
                        <div className="inline-flex items-center gap-1.5">
                          <button type="button" aria-label={`Edit endpoint ${r.host}:${r.port}`} onClick={() => openEpModal(r)} className="rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold hover:bg-slate-50 dark:border-[#1E3354] cursor-pointer">
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button type="button" aria-label={`Delete endpoint ${r.host}:${r.port}`} onClick={() => setDeleteTarget({ kind: "endpoint", id: r.id, label: `endpoint ${r.host}:${r.port}` })} className="rounded border border-red-200 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-50 dark:border-red-900 cursor-pointer">
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}

      {/* Protocol Family Modal */}
      <ModalShell open={protoModalOpen} title={editingProto ? `Edit Protocol: ${editingProto.code}` : "Add Protocol Family"} onClose={() => setProtoModalOpen(false)}>
        <form onSubmit={(e) => void saveProtocol(e)} className="space-y-3 text-xs">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
            {DECODER_WARNING_TEXT}. Only protocols with a native adapter or enabled Traccar bridge port decode live packets.
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Name
              <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. Custom Binary v2" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Code
              <input required disabled={Boolean(editingProto)} value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="e.g. customv2" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal disabled:opacity-60 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Default Port
              <input required type="number" min={1} max={65535} value={pPort} onChange={(e) => setPPort(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Transport
              <select value={pTransport} onChange={(e) => setPTransport(e.target.value as TransportType)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="TCP">TCP</option>
                <option value="UDP">UDP</option>
                <option value="HTTP">HTTP</option>
                <option value="HTTPS">HTTPS</option>
              </select>
            </label>
            <label className="block font-semibold">Engine
              <select value={pEngine} onChange={(e) => setPEngine(e.target.value as EngineType)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="NATIVE">NATIVE</option>
                <option value="TRACCAR_BRIDGE">TRACCAR_BRIDGE</option>
                <option value="PENDING">PENDING</option>
              </select>
            </label>
            <label className="block font-semibold">Traccar Protocol / Adapter Key
              <input value={pAdapterKey} onChange={(e) => setPAdapterKey(e.target.value)} placeholder="e.g. jt808" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Docs URL
              <input type="url" value={pDocsUrl} onChange={(e) => setPDocsUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Status
              <select value={pStatus} onChange={(e) => setPStatus(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="ACTIVE">ACTIVE</option>
                <option value="PENDING_BRIDGE">PENDING_BRIDGE</option>
                <option value="DEPRECATED">DEPRECATED</option>
              </select>
            </label>
          </div>
          <label className="block font-semibold">Framing Notes
            <textarea rows={2} value={pNotes} onChange={(e) => setPNotes(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProtoModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white disabled:opacity-50 cursor-pointer">{busy ? "Saving..." : "Save Protocol"}</button>
          </div>
        </form>
      </ModalShell>

      {/* Device Model Modal */}
      <ModalShell open={modelModalOpen} title={editingModel ? `Edit Model: ${editingModel.brand} ${editingModel.model}` : "Add Device Model"} onClose={() => setModelModalOpen(false)}>
        <form onSubmit={(e) => void saveDeviceModel(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Brand
              <input required value={mBrand} onChange={(e) => setMBrand(e.target.value)} placeholder="e.g. Super Tracker" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Model
              <input required value={mModel} onChange={(e) => setMModel(e.target.value)} placeholder="e.g. X1 Lite" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Order Code / SKU
              <input value={mSku} onChange={(e) => setMSku(e.target.value)} placeholder="e.g. ST-X1L-AU" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Protocol
              <select required value={mProtoFamilyId} onChange={(e) => setMProtoFamilyId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                {protocols.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} — {p.displayName} (:{p.defaultPort})</option>
                ))}
              </select>
            </label>
            <label className="block font-semibold">Cellular
              <input value={mCellular} onChange={(e) => setMCellular(e.target.value)} placeholder="e.g. 4G LTE Cat-M1 / NB2" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Lifecycle Status
              <select value={mLifecycle} onChange={(e) => setMLifecycle(e.target.value as LifecycleType)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                {LIFECYCLE_OPTIONS.map((lc) => <option key={lc} value={lc}>{lc}</option>)}
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold">Cellular Bands Multi-Select</div>
            <div className="flex flex-wrap gap-1.5">
              {BAND_PRESETS.map((b) => {
                const active = mBands.split(/[,/\s]+/).includes(b);
                return (
                  <button key={b} type="button" onClick={() => toggleBandPreset(b)} className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold border cursor-pointer ${active ? "bg-[#0B1E3B] text-white border-[#0B1E3B]" : "bg-white text-slate-700 border-slate-300 dark:bg-[#10213A] dark:text-slate-200 dark:border-[#1E3354]"}`}>
                    {b}
                  </button>
                );
              })}
            </div>
            <input value={mBands} onChange={(e) => setMBands(e.target.value)} placeholder="B1/B3/B5/B7/B8/B20/B28" className="w-full rounded-lg border px-3 py-1.5 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={mAuBand28} onChange={(e) => setMAuBand28(e.target.checked)} />
              AU Band 28 (700 MHz) supported
            </label>
          </div>

          <fieldset className="rounded-xl border border-slate-200 p-3 dark:border-[#1E3354]">
            <legend className="px-1 font-semibold">Hardware Features (NL01 vs NL02 exact distinction)</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                ["GPS", featGps, setFeatGps],
                ["BLE 5.x", featBle, setFeatBle],
                ["IP67", featIp67, setFeatIp67],
                ["RS485 / CANBUS", featCanbus, setFeatCanbus],
                ["3.5mm Audio", featAudio, setFeatAudio],
                ["Camera / Snapshot", featCamera, setFeatCamera],
                ["External GNSS Ant.", featExtGnss, setFeatExtGnss],
                ["1-Wire Temp", featOneWire, setFeatOneWire],
                ["RFID / iButton", featRfid, setFeatRfid],
                ["Relay / DOUT1", featRelay, setFeatRelay],
                ["Fuel Analog/RS232", featFuel, setFeatFuel],
              ].map(([lbl, checked, setter]) => (
                <label key={lbl as string} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={checked as boolean} onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)} />
                  {lbl as string}
                </label>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="block font-semibold">RS232 Ports
                <select value={featRs232} onChange={(e) => setFeatRs232(e.target.value)} className="mt-1 w-full rounded border px-2 py-1 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="0">0</option>
                  <option value="1">1 (e.g. NL02)</option>
                  <option value="2">2 (e.g. NL01)</option>
                </select>
              </label>
              <label className="block font-semibold">Backup Battery (mAh)
                <input type="number" min={0} value={featBatteryMah} onChange={(e) => setFeatBatteryMah(e.target.value)} placeholder="200 or 500" className="mt-1 w-full rounded border px-2 py-1 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">Cable Harness
                <input value={featHarness} onChange={(e) => setFeatHarness(e.target.value)} placeholder="Single 12-pin harness" className="mt-1 w-full rounded border px-2 py-1 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>
            <label className="mt-2 block font-semibold">Camera Note
              <input value={featCameraNote} onChange={(e) => setFeatCameraNote(e.target.value)} placeholder="Camera/snapshot not supported on NL02 (NL01 only)" className="mt-1 w-full rounded border px-2 py-1 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Source URL
              <input type="url" value={mSourceUrl} onChange={(e) => setMSourceUrl(e.target.value)} placeholder="https://wiki.teltonika-gps.com/..." className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Verification Note
              <input value={mVerificationNote} onChange={(e) => setMVerificationNote(e.target.value)} placeholder="UNVERIFIED_ON_BENCH pending hex capture" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Manufacturer (Optional)
              <select value={mManufacturerId} onChange={(e) => setMManufacturerId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">Unlinked</option>
                {manufacturers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label className="block font-semibold">Model Number / Revision
              <input value={mModelNumber} onChange={(e) => setMModelNumber(e.target.value)} placeholder="e.g. NL02-V1.01" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Packet Format
              <input value={mPacketFormat} onChange={(e) => setMPacketFormat(e.target.value)} placeholder="Codec 8E / JT808 0x7e" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Auth Method
              <input value={mAuthMethod} onChange={(e) => setMAuthMethod(e.target.value)} placeholder="IMEI_HANDSHAKE" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Documentation URL
              <input type="url" value={mDocUrl} onChange={(e) => setMDocUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block font-semibold">Heartbeat (s)
                <input type="number" min={15} value={mHeartbeatSec} onChange={(e) => setMHeartbeatSec(e.target.value)} className="mt-1 w-full rounded border px-2 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">Reporting (s)
                <input type="number" min={5} value={mReportingSec} onChange={(e) => setMReportingSec(e.target.value)} className="mt-1 w-full rounded border px-2 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">Offline Threshold (s)
                <input type="number" min={15} value={mOfflineSec} onChange={(e) => setMOfflineSec(e.target.value)} placeholder="auto (3x)" className="mt-1 w-full rounded border px-2 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block font-semibold">GPS Stale (s)
                <input type="number" min={30} value={mGpsStaleSec} onChange={(e) => setMGpsStaleSec(e.target.value)} className="mt-1 w-full rounded border px-2 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>
          </div>

          <fieldset className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900 dark:bg-amber-950/20">
            <legend className="px-1 font-semibold">Compatibility Verification &amp; Customer Activation Gate</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={chkLogin} onChange={(e) => setChkLogin(e.target.checked)} /> Bench login/auth captured</label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={chkFix} onChange={(e) => setChkFix(e.target.checked)} /> Bench valid GPS fix captured</label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={chkOffline} onChange={(e) => setChkOffline(e.target.checked)} /> Offline transition verified</label>
              <label className="block font-semibold">Signed Off Date (ISO)
                <input value={chkSignedOffAt} onChange={(e) => setChkSignedOffAt(e.target.value)} placeholder="2026-12-29T00:00:00Z" className="mt-1 w-full rounded border px-2 py-1 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>
            <label className="mt-2 inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={mActiveForCust} onChange={(e) => setMActiveForCust(e.target.checked)} />
              Active for customers (requires supported decoder + complete checklist)
            </label>
          </fieldset>

          <div className="space-y-1">
            <div className="flex items-center justify-between font-semibold">
              <label htmlFor="di-wiring-json">wiringDiagram JSON (<code>[{`{wire, color, connectTo, note}`}]</code>)</label>
              <button type="button" onClick={() => setMWiringJson(JSON.stringify(DEFAULT_WIRING_TEMPLATE, null, 2))} className="text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer dark:text-sky-400">
                Insert 5-pin template
              </button>
            </div>
            <textarea id="di-wiring-json" rows={6} value={mWiringJson} onChange={(e) => setMWiringJson(e.target.value)} placeholder='[{"wire":"VCC (+)","color":"Red","connectTo":"12V fused","note":"Battery +"}]' className="w-full rounded-lg border px-3 py-2 font-mono text-[11px] font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            {mWiringErr && <span className="mt-1 block text-red-700">{mWiringErr}</span>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModelModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white disabled:opacity-50 cursor-pointer">{busy ? "Saving..." : "Save Model"}</button>
          </div>
        </form>
      </ModalShell>

      {/* Endpoint Modal */}
      <ModalShell open={epModalOpen} title={editingEp ? `Edit Server Port: ${editingEp.host}:${editingEp.port}` : "Add Server Port"} onClose={() => setEpModalOpen(false)}>
        <form onSubmit={(e) => void saveEndpoint(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Protocol
              <select disabled={Boolean(editingEp)} required value={eProtoFamilyId} onChange={(e) => setEProtoFamilyId(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal disabled:opacity-60 dark:border-[#1E3354] dark:bg-[#10213A]">
                {protocols.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.displayName}</option>)}
              </select>
            </label>
            <label className="block font-semibold">Environment
              <select value={eEnv} onChange={(e) => setEEnv(e.target.value as EnvType)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="PROD">PROD</option>
                <option value="DEV">DEV</option>
              </select>
            </label>
            <label className="block font-semibold">Host
              <input required value={eHost} onChange={(e) => setEHost(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Public Port
              <input required type="number" min={1} max={65535} value={ePort} onChange={(e) => setEPort(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Internal Listener Port (Optional)
              <input type="number" min={1} max={65535} value={eInternalPort} onChange={(e) => setEInternalPort(e.target.value)} placeholder="e.g. 6027 / 6015" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Transport
              <select value={eTransport} onChange={(e) => setETransport(e.target.value as TransportType)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="TCP">TCP</option>
                <option value="UDP">UDP</option>
                <option value="HTTP">HTTP</option>
                <option value="HTTPS">HTTPS</option>
              </select>
            </label>
            <div className="flex items-end gap-4 pb-2">
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="checkbox" checked={eActive} onChange={(e) => setEActive(e.target.checked)} /> Active
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="checkbox" checked={eTls} onChange={(e) => setETls(e.target.checked)} /> TLS
              </label>
            </div>
          </div>
          <label className="block font-semibold">Notes
            <textarea rows={2} value={eNotes} onChange={(e) => setENotes(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEpModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white disabled:opacity-50 cursor-pointer">{busy ? "Saving..." : "Save Endpoint"}</button>
          </div>
        </form>
      </ModalShell>

      {/* Manufacturer Modal */}
      <ModalShell open={mfgModalOpen} title={editingMfg ? `Edit Manufacturer: ${editingMfg.name}` : "Add Manufacturer"} onClose={() => setMfgModalOpen(false)}>
        <form onSubmit={(e) => void saveManufacturer(e)} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block font-semibold">Name
              <input required value={mfgName} onChange={(e) => setMfgName(e.target.value)} placeholder="e.g. Teltonika" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <label className="block font-semibold">Support Email
              <input type="email" value={mfgEmail} onChange={(e) => setMfgEmail(e.target.value)} placeholder="support@vendor.example" className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
          </div>
          <label className="block font-semibold">Website URL
            <input type="url" value={mfgWebsite} onChange={(e) => setMfgWebsite(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <label className="block font-semibold">Notes
            <textarea rows={2} value={mfgNotes} onChange={(e) => setMfgNotes(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMfgModalOpen(false)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">Cancel</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white disabled:opacity-50 cursor-pointer">{busy ? "Saving..." : "Save Manufacturer"}</button>
          </div>
        </form>
      </ModalShell>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.label ?? "item"}?`}
        description="This removes the registry record from PostgreSQL immediately. Existing paired devices remain linked."
        confirmLabel="Delete"
        destructive
        busy={busy}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
