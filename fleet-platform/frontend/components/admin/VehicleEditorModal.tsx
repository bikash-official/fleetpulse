"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Check, Copy, Cpu, Radio, Settings2, Sliders, Truck, X } from "lucide-react";
import { adminFetchJson } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { VehicleTypeSearchSelect } from "@/components/VehicleTypeSearchSelect";

interface ResellerOpt { id: string; name: string; code: string }
interface CompanyOpt { id: string; name: string; resellerId: string | null }
interface BranchOpt { id: string; tenantId: string; name: string; timezone: string }
interface DeviceModelOpt { id: string; brand: string; model: string; protocol: string; defaultPort: number; supportedSensors?: string[] }
interface SensorCatalogOpt {
  id: string;
  code: string;
  name: string;
  category: string;
  connectionType: "ANALOG" | "DIGITAL" | "CAN" | "IBUTTON" | "RFID" | "BLE" | "WIRELESS";
  readingType: "DIRECT" | "DERIVED" | "ACCUMULATED";
  workHourCalculable: boolean;
  defaultUnit: string | null;
}

interface DeviceConfigResponse {
  id: string;
  manufacturer: string;
  modelName: string;
  protocolType: string;
  transport: string;
  defaultServerHost: string;
  defaultServerPort: number;
  prodPort: number;
  internalListenerPort: number | null;
  supportedSensors: string[];
  smsCommands: Array<{ label: string; command: string; description: string }>;
  smsNote: string | null;
  lifecycleStatus: string;
}

interface SensorRowState {
  sensorCatalogId: string;
  sensorCode: string;
  sensorName: string;
  active: boolean;
  connectionType: SensorCatalogOpt["connectionType"];
  connectedSensorId: string;
  readingType: SensorCatalogOpt["readingType"];
  workHourCalculation: boolean;
  calibrationText: string;
  unit: string;
}

const vehicleFormSchema = z.object({
  // Tab 1: General
  resellerId: z.string().optional(),
  companyId: z.string().min(1, "Select a company."),
  branchId: z.string().optional(),
  name: z.string().min(1, "Vehicle name is required."),
  plateNumber: z.string().min(1, "Plate number is required."),
  vehicleCategory: z.enum(["MOVABLE", "IMMOVABLE"]),
  vehicleType: z.string().min(1),
  color: z.string().optional(),
  make: z.string().optional(),
  model: z.string().optional(),
  year: z.string().optional(),
  vehicleGroup: z.string().optional(),
  // Tab 2: Device & Telemetry
  deviceModelId: z.string().optional(),
  imei: z
    .string()
    .optional()
    .refine((v) => !v || v.trim() === "" || /^\d{15}$/.test(v.trim()), {
      message: "IMEI must be exactly 15 numeric digits.",
    }),
  serialNumber: z.string().optional(),
  simNumber: z.string().optional(),
  secondarySimNumber: z.string().optional(),
  apn: z.string().optional(),
  apnUsername: z.string().optional(),
  apnPassword: z.string().optional(),
  deviceStatus: z.enum(["ACTIVE", "INACTIVE"]),
  installationDate: z.string().optional(),
  expiryDate: z.string().optional(),
  speedDetectionSource: z.enum(["FROM_DEVICE", "FROM_SERVER"]),
  // Tab 3: Profile
  manufactureDate: z.string().optional(),
  purchaseDate: z.string().optional(),
  weightCapacityKg: z.string().optional(),
  fuelType: z.string().optional(),
  companyAverageL100Km: z.string().optional(),
  distanceBasedFuelConsumptionKm: z.string().optional(),
  durationBasedFuelConsumptionMin: z.string().optional(),
  fuelIdlingConsumptionLph: z.string().optional(),
  engineNumber: z.string().optional(),
  vin: z.string().optional(),
  odometerKm: z.string().optional(),
  passengerSeats: z.string().optional(),
  rfidTimeoutSec: z.string().optional(),
  sleepModeDurationMin: z.string().optional(),
});

type VehicleFormValues = z.infer<typeof vehicleFormSchema>;

function toDateInput(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

interface VehicleEditorModalProps {
  open: boolean;
  vehicleId: string | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

type ModalTab = "general" | "device" | "profile" | "sensors";

export function VehicleEditorModal({ open, vehicleId, onClose, onSaved }: VehicleEditorModalProps) {
  const [tab, setTab] = useState<ModalTab>("general");
  const [resellers, setResellers] = useState<ResellerOpt[]>([]);
  const [companies, setCompanies] = useState<CompanyOpt[]>([]);
  const [branches, setBranches] = useState<BranchOpt[]>([]);
  const [models, setModels] = useState<DeviceModelOpt[]>([]);
  const [deviceConfig, setDeviceConfig] = useState<DeviceConfigResponse | null>(null);
  const [sensorRows, setSensorRows] = useState<SensorRowState[]>([]);
  const [loadingInit, setLoadingInit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const form = useForm<VehicleFormValues>({
    resolver: zodResolver(vehicleFormSchema),
    defaultValues: {
      resellerId: "",
      companyId: "",
      branchId: "",
      name: "",
      plateNumber: "",
      vehicleCategory: "MOVABLE",
      vehicleType: "CAR",
      color: "",
      make: "",
      model: "",
      year: "",
      vehicleGroup: "",
      deviceModelId: "",
      imei: "",
      serialNumber: "",
      simNumber: "",
      secondarySimNumber: "",
      apn: "telstra.iot",
      apnUsername: "",
      apnPassword: "",
      deviceStatus: "ACTIVE",
      installationDate: "",
      expiryDate: "",
      speedDetectionSource: "FROM_DEVICE",
      manufactureDate: "",
      purchaseDate: "",
      weightCapacityKg: "",
      fuelType: "DIESEL",
      companyAverageL100Km: "",
      distanceBasedFuelConsumptionKm: "",
      durationBasedFuelConsumptionMin: "",
      fuelIdlingConsumptionLph: "1.89",
      engineNumber: "",
      vin: "",
      odometerKm: "0",
      passengerSeats: "",
      rfidTimeoutSec: "120",
      sleepModeDurationMin: "",
    },
  });

  const watchedReseller = useWatch({ control: form.control, name: "resellerId" });
  const watchedCompany = useWatch({ control: form.control, name: "companyId" });
  const watchedModelId = useWatch({ control: form.control, name: "deviceModelId" });
  const watchedApn = useWatch({ control: form.control, name: "apn" });
  const watchedApnUser = useWatch({ control: form.control, name: "apnUsername" });
  const watchedApnPass = useWatch({ control: form.control, name: "apnPassword" });
  const watchedVehicleType = useWatch({ control: form.control, name: "vehicleType" });

  // Load lookup catalogs + optional existing vehicle
  useEffect(() => {
    if (!open) return;
    let active = true;

    void (async () => {
      await Promise.resolve();
      if (!active) return;
      setLoadingInit(true);
      setSubmitErr(null);
      setTab("general");
      setDeviceConfig(null);
      try {
        const [rList, cList, bList, mList, sList] = await Promise.all([
          adminFetchJson<ResellerOpt[]>("/api/admin/resellers").catch(() => []),
          adminFetchJson<{ companies: CompanyOpt[] }>("/api/admin/companies").catch(() => ({ companies: [] })),
          adminFetchJson<{ branches: BranchOpt[] }>("/api/admin/branches").catch(() => ({ branches: [] })),
          adminFetchJson<DeviceModelOpt[]>("/api/device-models").catch(() => []),
          adminFetchJson<{ sensors: SensorCatalogOpt[] }>("/api/admin/sensor-catalog").catch(() => ({ sensors: [] })),
        ]);
        if (!active) return;
        setResellers(Array.isArray(rList) ? rList : []);
        setCompanies(cList.companies ?? []);
        setBranches(bList.branches ?? []);
        setModels(Array.isArray(mList) ? mList : []);
        const cat = sList.sensors ?? [];

        if (vehicleId) {
          const detail = await adminFetchJson<{
            vehicle: Record<string, unknown>;
            device: Record<string, unknown> | null;
            sensors: Array<Record<string, unknown>>;
          }>(`/api/admin/enterprise-vehicles/${encodeURIComponent(vehicleId)}`);
          if (!active) return;
          const v = detail.vehicle;
          const d = detail.device;
          form.reset({
            resellerId: String(v.resellerId ?? ""),
            companyId: String(v.companyId ?? ""),
            branchId: String(v.branchId ?? ""),
            name: String(v.name ?? ""),
            plateNumber: String(v.plateNumber ?? ""),
            vehicleCategory: v.vehicleCategory === "IMMOVABLE" ? "IMMOVABLE" : "MOVABLE",
            vehicleType: String(v.vehicleType ?? "CAR"),
            color: String(v.color ?? ""),
            make: String(v.make ?? ""),
            model: String(v.model ?? ""),
            year: v.year ? String(v.year) : "",
            vehicleGroup: String(v.vehicleGroup ?? ""),
            deviceModelId: String(d?.deviceModelId ?? ""),
            imei: String(d?.imei ?? ""),
            serialNumber: String(d?.serialNumber ?? ""),
            simNumber: String(d?.simNumber ?? ""),
            secondarySimNumber: String(d?.secondarySimNumber ?? ""),
            apn: String(d?.apn ?? "telstra.iot"),
            apnUsername: String(d?.apnUsername ?? ""),
            apnPassword: String(d?.apnPassword ?? ""),
            deviceStatus: d?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE",
            installationDate: toDateInput((d?.installationDate ?? v.installationDate) as string | null),
            expiryDate: toDateInput(d?.expiryDate as string | null),
            speedDetectionSource: d?.speedDetectionSource === "FROM_SERVER" ? "FROM_SERVER" : "FROM_DEVICE",
            manufactureDate: toDateInput(v.manufactureDate as string | null),
            purchaseDate: toDateInput(v.purchaseDate as string | null),
            weightCapacityKg: v.weightCapacityKg !== null && v.weightCapacityKg !== undefined ? String(v.weightCapacityKg) : "",
            fuelType: String(v.fuelType ?? "DIESEL"),
            companyAverageL100Km: v.companyAverageL100Km !== null && v.companyAverageL100Km !== undefined ? String(v.companyAverageL100Km) : "",
            distanceBasedFuelConsumptionKm: v.distanceBasedFuelConsumptionKm !== null && v.distanceBasedFuelConsumptionKm !== undefined ? String(v.distanceBasedFuelConsumptionKm) : "",
            durationBasedFuelConsumptionMin: v.durationBasedFuelConsumptionMin !== null && v.durationBasedFuelConsumptionMin !== undefined ? String(v.durationBasedFuelConsumptionMin) : "",
            fuelIdlingConsumptionLph: v.fuelIdlingConsumptionLph !== null && v.fuelIdlingConsumptionLph !== undefined ? String(v.fuelIdlingConsumptionLph) : "1.89",
            engineNumber: String(v.engineNumber ?? ""),
            vin: String(v.vin ?? ""),
            odometerKm: String(v.odometerKm ?? 0),
            passengerSeats: v.passengerSeats !== null && v.passengerSeats !== undefined ? String(v.passengerSeats) : "",
            rfidTimeoutSec: String(v.rfidTimeoutSec ?? 120),
            sleepModeDurationMin: v.sleepModeDurationMin !== null && v.sleepModeDurationMin !== undefined ? String(v.sleepModeDurationMin) : "",
          });

          const savedMap = new Map(
            (detail.sensors ?? []).map((s) => [String(s.sensorCatalogId), s]),
          );
          setSensorRows(
            cat.map((c) => {
              const saved = savedMap.get(c.id);
              return {
                sensorCatalogId: c.id,
                sensorCode: c.code,
                sensorName: c.name,
                active: saved ? Boolean(saved.active) : false,
                connectionType: (saved?.connectionType as SensorCatalogOpt["connectionType"]) ?? c.connectionType,
                connectedSensorId: String(saved?.connectedSensorId ?? ""),
                readingType: (saved?.readingType as SensorCatalogOpt["readingType"]) ?? c.readingType,
                workHourCalculation: saved ? Boolean(saved.workHourCalculation) : false,
                calibrationText: saved?.calibrationJson ? JSON.stringify(saved.calibrationJson) : "",
                unit: String(saved?.unit ?? c.defaultUnit ?? ""),
              };
            }),
          );
        } else {
          form.reset({
            resellerId: "",
            companyId: cList.companies?.[0]?.id ?? "",
            branchId: "",
            name: "",
            plateNumber: "",
            vehicleCategory: "MOVABLE",
            vehicleType: "CAR",
            color: "",
            make: "",
            model: "",
            year: "",
            vehicleGroup: "",
            deviceModelId: "",
            imei: "",
            serialNumber: "",
            simNumber: "",
            secondarySimNumber: "",
            apn: "telstra.iot",
            apnUsername: "",
            apnPassword: "",
            deviceStatus: "ACTIVE",
            installationDate: "",
            expiryDate: "",
            speedDetectionSource: "FROM_DEVICE",
            manufactureDate: "",
            purchaseDate: "",
            weightCapacityKg: "",
            fuelType: "DIESEL",
            companyAverageL100Km: "",
            distanceBasedFuelConsumptionKm: "",
            durationBasedFuelConsumptionMin: "",
            fuelIdlingConsumptionLph: "1.89",
            engineNumber: "",
            vin: "",
            odometerKm: "0",
            passengerSeats: "",
            rfidTimeoutSec: "120",
            sleepModeDurationMin: "",
          });
          setSensorRows(
            cat.map((c) => ({
              sensorCatalogId: c.id,
              sensorCode: c.code,
              sensorName: c.name,
              active: false,
              connectionType: c.connectionType,
              connectedSensorId: "",
              readingType: c.readingType,
              workHourCalculation: false,
              calibrationText: "",
              unit: c.defaultUnit ?? "",
            })),
          );
        }
      } catch (err) {
        if (active) setSubmitErr(err instanceof Error ? err.message : "Failed to load editor data.");
      } finally {
        if (active) setLoadingInit(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [open, vehicleId, form]);

  // Auto-fill Server Host, Port, SMS commands & supported sensors from GET /api/device-models/:id/config
  useEffect(() => {
    if (!open || !watchedModelId) return;
    let active = true;
    void (async () => {
      try {
        const cfg = await adminFetchJson<DeviceConfigResponse>(
          `/api/device-models/${encodeURIComponent(watchedModelId)}/config`,
        );
        if (!active) return;
        setDeviceConfig(cfg);
      } catch {
        if (active) setDeviceConfig(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, watchedModelId]);

  const activeDeviceConfig = watchedModelId && deviceConfig?.id === watchedModelId ? deviceConfig : null;

  const filteredCompanies = useMemo(() => {
    if (!watchedReseller) return companies;
    return companies.filter((c) => c.resellerId === watchedReseller);
  }, [companies, watchedReseller]);

  const filteredBranches = useMemo(() => {
    if (!watchedCompany) return [];
    return branches.filter((b) => b.tenantId === watchedCompany);
  }, [branches, watchedCompany]);

  const displayedSensors = useMemo(() => {
    if (!activeDeviceConfig || !activeDeviceConfig.supportedSensors || activeDeviceConfig.supportedSensors.length === 0) {
      return sensorRows;
    }
    const allowed = new Set(activeDeviceConfig.supportedSensors.map((s) => s.toLowerCase()));
    const matched = sensorRows.filter((r) => allowed.has(r.sensorCode.toLowerCase()) || r.active);
    return matched.length > 0 ? matched : sensorRows;
  }, [sensorRows, activeDeviceConfig]);

  const renderCommand = (cmd: string) =>
    cmd
      .replaceAll("[APN]", watchedApn?.trim() || "telstra.iot")
      .replaceAll("[HOST]", activeDeviceConfig?.defaultServerHost || "gps.fleetpulse.com.au")
      .replaceAll("[PORT]", String(activeDeviceConfig?.defaultServerPort ?? 6027))
      .replaceAll("[USER]", watchedApnUser?.trim() || "")
      .replaceAll("[PASS]", watchedApnPass || "");

  const copyCommand = async (raw: string) => {
    const text = renderCommand(raw);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(raw);
      window.setTimeout(() => setCopiedCmd(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const updateSensorRow = (catalogId: string, patch: Partial<SensorRowState>) => {
    setSensorRows((prev) => prev.map((r) => (r.sensorCatalogId === catalogId ? { ...r, ...patch } : r)));
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setSaving(true);
    setSubmitErr(null);
    try {
      const sensorsPayload = sensorRows
        .filter((r) => r.active || r.connectedSensorId || r.calibrationText.trim())
        .map((r) => {
          let cal: unknown = null;
          if (r.calibrationText.trim()) {
            try {
              cal = JSON.parse(r.calibrationText);
            } catch {
              throw new Error(`Invalid JSON in calibration for sensor "${r.sensorName}".`);
            }
          }
          return {
            sensorCatalogId: r.sensorCatalogId,
            active: r.active,
            connectionType: r.connectionType,
            connectedSensorId: r.connectedSensorId.trim() || null,
            readingType: r.readingType,
            workHourCalculation: r.workHourCalculation,
            calibrationJson: cal,
            unit: r.unit.trim() || null,
          };
        });

      const payload = {
        companyId: values.companyId,
        branchId: values.branchId || null,
        name: values.name.trim(),
        plateNumber: values.plateNumber.trim().toUpperCase(),
        vehicleCategory: values.vehicleCategory,
        vehicleType: values.vehicleType,
        color: values.color?.trim() || null,
        make: values.make?.trim() || null,
        model: values.model?.trim() || null,
        year: values.year?.trim() ? Number(values.year) : null,
        vehicleGroup: values.vehicleGroup?.trim() || null,
        manufactureDate: values.manufactureDate || null,
        purchaseDate: values.purchaseDate || null,
        installationDate: values.installationDate || null,
        weightCapacityKg: values.weightCapacityKg?.trim() ? Number(values.weightCapacityKg) : null,
        fuelType: values.fuelType || "DIESEL",
        companyAverageL100Km: values.companyAverageL100Km?.trim() ? Number(values.companyAverageL100Km) : null,
        distanceBasedFuelConsumptionKm: values.distanceBasedFuelConsumptionKm?.trim() ? Number(values.distanceBasedFuelConsumptionKm) : null,
        durationBasedFuelConsumptionMin: values.durationBasedFuelConsumptionMin?.trim() ? Number(values.durationBasedFuelConsumptionMin) : null,
        fuelIdlingConsumptionLph: values.fuelIdlingConsumptionLph?.trim() ? Number(values.fuelIdlingConsumptionLph) : undefined,
        engineNumber: values.engineNumber?.trim() || null,
        vin: values.vin?.trim() || null,
        odometerKm: values.odometerKm?.trim() ? Number(values.odometerKm) : 0,
        passengerSeats: values.passengerSeats?.trim() ? Number(values.passengerSeats) : null,
        rfidTimeoutSec: values.rfidTimeoutSec?.trim() ? Number(values.rfidTimeoutSec) : 120,
        sleepModeDurationMin: values.sleepModeDurationMin?.trim() ? Number(values.sleepModeDurationMin) : null,
        deviceTimezone: "Australia/Sydney",
        device: values.imei?.trim()
          ? {
              imei: values.imei.trim(),
              deviceModelId: values.deviceModelId || undefined,
              serialNumber: values.serialNumber?.trim() || null,
              simNumber: values.simNumber?.trim() || null,
              secondarySimNumber: values.secondarySimNumber?.trim() || null,
              apn: values.apn?.trim() || "telstra.iot",
              apnUsername: values.apnUsername?.trim() || null,
              apnPassword: values.apnPassword || null,
              status: values.deviceStatus,
              installationDate: values.installationDate || null,
              expiryDate: values.expiryDate || null,
              speedDetectionSource: values.speedDetectionSource,
            }
          : undefined,
        sensors: sensorsPayload,
      };

      const url = vehicleId
        ? `/api/admin/enterprise-vehicles/${encodeURIComponent(vehicleId)}`
        : "/api/admin/enterprise-vehicles";
      const res = await fetchWithAuthRetry(url, DEFAULT_TENANT_ID, {
        method: vehicleId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { message?: string | string[] };
        const msg = Array.isArray(errBody.message) ? errBody.message.join(", ") : errBody.message;
        throw new Error(msg || `Save failed (HTTP ${res.status}).`);
      }
      onSaved(vehicleId ? `Updated ${payload.plateNumber} successfully.` : `Created ${payload.plateNumber} successfully.`);
      onClose();
    } catch (err) {
      setSubmitErr(err instanceof Error ? err.message : "Failed to save vehicle.");
    } finally {
      setSaving(false);
    }
  });

  if (!open) return null;

  const tabs: Array<{ id: ModalTab; label: string; icon: typeof Truck }> = [
    { id: "general", label: "1. General", icon: Truck },
    { id: "device", label: "2. Device & Telemetry", icon: Radio },
    { id: "profile", label: "3. Profile", icon: Settings2 },
    { id: "sensors", label: `4. Sensors (${sensorRows.filter((r) => r.active).length})`, icon: Sliders },
  ];

  const inputCls = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#1E3354] dark:bg-[#0B1E3B] dark:text-slate-100";
  const labelCls = "block text-[11px] font-semibold text-slate-700 dark:text-slate-300";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs" role="dialog" aria-modal="true" aria-label={vehicleId ? "Edit Vehicle & Device" : "Add Vehicle & Device"}>
      <div className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1E3354] dark:bg-[#071222]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0B1E3B] px-5 py-3 text-white dark:border-[#1E3354]">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-blue-300" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold">{vehicleId ? "Edit Vehicle & GPS Device" : "Add Vehicle & GPS Device"}</h2>
              <p className="text-[11px] text-blue-200/90">Hierarchy · Telemetry Auto-Fill · Deep Metadata · Sensor Matrix (Australia/Sydney)</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="rounded-lg p-1.5 hover:bg-white/10 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2 dark:border-[#1E3354] dark:bg-[#0C1B33]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-t-lg border-b-2 px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-blue-600 bg-white text-blue-700 dark:bg-[#071222] dark:text-blue-300"
                    : "border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <form onSubmit={(e) => void onSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {loadingInit ? (
              <div className="py-12 text-center text-xs text-slate-500">Loading hierarchy, device catalog, and sensor matrix...</div>
            ) : (
              <>
                {submitErr && (
                  <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    {submitErr}
                  </div>
                )}

                {/* TAB 1: GENERAL */}
                {tab === "general" && (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <label className={labelCls}>
                      Reseller
                      <select
                        {...form.register("resellerId")}
                        onChange={(e) => {
                          form.setValue("resellerId", e.target.value);
                          const nextComp = companies.find((c) => !e.target.value || c.resellerId === e.target.value);
                          form.setValue("companyId", nextComp?.id ?? "");
                          form.setValue("branchId", "");
                        }}
                        className={inputCls}
                      >
                        <option value="">All Resellers / Direct</option>
                        {resellers.map((r) => (
                          <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
                        ))}
                      </select>
                    </label>
                    <label className={labelCls}>
                      Company (Tenant) *
                      <select
                        {...form.register("companyId")}
                        onChange={(e) => {
                          form.setValue("companyId", e.target.value);
                          form.setValue("branchId", "");
                        }}
                        className={inputCls}
                      >
                        <option value="">Select company...</option>
                        {filteredCompanies.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                      {form.formState.errors.companyId && <span className="mt-0.5 block text-[10px] text-red-600">{form.formState.errors.companyId.message}</span>}
                    </label>
                    <label className={labelCls}>
                      Branch
                      <select {...form.register("branchId")} className={inputCls}>
                        <option value="">Unassigned / Default Hub</option>
                        {filteredBranches.map((b) => (
                          <option key={b.id} value={b.id}>{b.name} ({b.timezone})</option>
                        ))}
                      </select>
                    </label>

                    <label className={labelCls}>
                      Vehicle Name *
                      <input {...form.register("name")} placeholder="e.g. Sydney Prime Mover 04" className={inputCls} />
                      {form.formState.errors.name && <span className="mt-0.5 block text-[10px] text-red-600">{form.formState.errors.name.message}</span>}
                    </label>
                    <label className={labelCls}>
                      Plate Number *
                      <input {...form.register("plateNumber")} placeholder="e.g. NSW-484" className={`${inputCls} font-mono uppercase`} />
                      {form.formState.errors.plateNumber && <span className="mt-0.5 block text-[10px] text-red-600">{form.formState.errors.plateNumber.message}</span>}
                    </label>
                    <div className={labelCls}>
                      Vehicle Type
                      <div className="mt-2 flex items-center gap-4">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                          <input type="radio" value="MOVABLE" {...form.register("vehicleCategory")} /> Movable
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                          <input type="radio" value="IMMOVABLE" {...form.register("vehicleCategory")} /> Immovable
                        </label>
                      </div>
                    </div>

                    <div className={labelCls}>
                      Category / Map Icon
                      <div className="mt-1">
                        <VehicleTypeSearchSelect value={watchedVehicleType} onChange={(v) => form.setValue("vehicleType", v)} />
                      </div>
                    </div>
                    <label className={labelCls}>
                      Color
                      <input {...form.register("color")} placeholder="e.g. White / Fleet Blue" className={inputCls} />
                    </label>
                    <label className={labelCls}>
                      Group
                      <input {...form.register("vehicleGroup")} placeholder="e.g. Linehaul NSW" className={inputCls} />
                    </label>
                    <label className={labelCls}>
                      Make
                      <input {...form.register("make")} placeholder="e.g. Toyota / Kenworth" className={inputCls} />
                    </label>
                    <label className={labelCls}>
                      Model
                      <input {...form.register("model")} placeholder="e.g. HiLux / T610" className={inputCls} />
                    </label>
                    <label className={labelCls}>
                      Year
                      <input {...form.register("year")} type="number" min={1950} max={2035} placeholder="2026" className={inputCls} />
                    </label>
                  </div>
                )}

                {/* TAB 2: DEVICE & TELEMETRY + SMS SIDE PANEL */}
                {tab === "device" && (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-2">
                      <label className={`${labelCls} sm:col-span-2`}>
                        Device Type (auto-fills Server Host, Port &amp; SMS commands)
                        <select {...form.register("deviceModelId")} className={inputCls}>
                          <option value="">Select GPS tracker model...</option>
                          {models.map((m) => (
                            <option key={m.id} value={m.id}>{m.brand} {m.model} ({m.protocol})</option>
                          ))}
                        </select>
                      </label>

                      <label className={labelCls}>
                        Server Address (Auto-Filled · Read-Only)
                        <input
                          readOnly
                          value={activeDeviceConfig?.defaultServerHost ?? (watchedModelId ? "Loading..." : "Select Device Type")}
                          className={`${inputCls} bg-slate-100 font-mono text-slate-600 dark:bg-[#10213A] dark:text-slate-300`}
                        />
                      </label>
                      <label className={labelCls}>
                        Server Port (Auto-Filled · Read-Only)
                        <input
                          readOnly
                          value={activeDeviceConfig ? `${activeDeviceConfig.defaultServerPort} (${activeDeviceConfig.transport})` : watchedModelId ? "Loading..." : "—"}
                          className={`${inputCls} bg-slate-100 font-mono text-slate-600 dark:bg-[#10213A] dark:text-slate-300`}
                        />
                      </label>

                      <label className={labelCls}>
                        IMEI (15 digits)
                        <input {...form.register("imei")} maxLength={15} placeholder="865124076154113" className={`${inputCls} font-mono`} />
                        {form.formState.errors.imei && <span className="mt-0.5 block text-[10px] text-red-600">{form.formState.errors.imei.message}</span>}
                      </label>
                      <label className={labelCls}>
                        Serial Number
                        <input {...form.register("serialNumber")} placeholder="Optional manufacturer S/N" className={inputCls} />
                      </label>

                      <label className={labelCls}>
                        SIM Number / ICCID
                        <input {...form.register("simNumber")} placeholder="89610..." className={`${inputCls} font-mono`} />
                      </label>
                      <label className={labelCls}>
                        Secondary SIM Number
                        <input {...form.register("secondarySimNumber")} placeholder="Optional backup SIM" className={`${inputCls} font-mono`} />
                      </label>

                      <label className={labelCls}>
                        APN
                        <input {...form.register("apn")} placeholder="telstra.iot" className={`${inputCls} font-mono`} />
                      </label>
                      <label className={labelCls}>
                        Speed Detection
                        <select {...form.register("speedDetectionSource")} className={inputCls}>
                          <option value="FROM_DEVICE">From Device (GPS)</option>
                          <option value="FROM_SERVER">From Server (Calculated)</option>
                        </select>
                      </label>

                      <label className={labelCls}>
                        APN Username
                        <input {...form.register("apnUsername")} autoComplete="off" className={inputCls} />
                      </label>
                      <label className={labelCls}>
                        APN Password
                        <input {...form.register("apnPassword")} type="password" autoComplete="new-password" className={inputCls} />
                      </label>

                      <label className={labelCls}>
                        Device Status
                        <select {...form.register("deviceStatus")} className={inputCls}>
                          <option value="ACTIVE">Active</option>
                          <option value="INACTIVE">Inactive</option>
                        </select>
                      </label>
                      <label className={labelCls}>
                        Installation Date
                        <input {...form.register("installationDate")} type="date" className={inputCls} />
                      </label>
                      <label className={labelCls}>
                        Expiry Date
                        <input {...form.register("expiryDate")} type="date" className={inputCls} />
                      </label>
                    </div>

                    {/* Floating SMS Command Side Panel */}
                    <aside className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-900/60 dark:bg-blue-950/30">
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-blue-950 dark:text-blue-100">SMS Commands Panel</h3>
                        {activeDeviceConfig && (
                          <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            {activeDeviceConfig.protocolType.toUpperCase()}
                          </span>
                        )}
                      </div>
                      {!activeDeviceConfig ? (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          Select a <strong>Device Type</strong> on the left to auto-fill host/port and preview ready-to-copy SMS configuration commands.
                        </p>
                      ) : activeDeviceConfig.smsCommands.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-[10.5px] text-slate-600 dark:text-slate-300">
                            Host: <code className="font-mono font-bold">{activeDeviceConfig.defaultServerHost}</code> · Port: <code className="font-mono font-bold">{activeDeviceConfig.defaultServerPort}</code>
                          </p>
                          {activeDeviceConfig.smsCommands.map((c) => {
                            const rendered = renderCommand(c.command);
                            return (
                              <div key={c.label + c.command} className="rounded-lg border border-blue-200 bg-white p-2 dark:border-[#1E3354] dark:bg-[#0B1E3B]">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">{c.label}</span>
                                  <button
                                    type="button"
                                    onClick={() => void copyCommand(c.command)}
                                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]"
                                  >
                                    {copiedCmd === c.command ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                                    {copiedCmd === c.command ? "Copied" : "Copy"}
                                  </button>
                                </div>
                                <code className="mt-1 block break-all rounded bg-slate-100 px-1.5 py-1 font-mono text-[10.5px] text-slate-900 dark:bg-[#071222] dark:text-blue-200">
                                  {rendered}
                                </code>
                                {c.description && <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{c.description}</p>}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          {activeDeviceConfig.smsNote ?? "No verified SMS command templates for this model."}
                        </div>
                      )}
                    </aside>
                  </div>
                )}

                {/* TAB 3: PROFILE */}
                {tab === "profile" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    <label className={labelCls}>Manufacture Date<input {...form.register("manufactureDate")} type="date" className={inputCls} /></label>
                    <label className={labelCls}>Purchase Date<input {...form.register("purchaseDate")} type="date" className={inputCls} /></label>
                    <label className={labelCls}>Weight Capacity (kg)<input {...form.register("weightCapacityKg")} type="number" step="any" className={inputCls} /></label>
                    <label className={labelCls}>
                      Fuel Type
                      <select {...form.register("fuelType")} className={inputCls}>
                        <option value="DIESEL">Diesel</option>
                        <option value="PETROL">Petrol</option>
                        <option value="EV">Electric (EV)</option>
                        <option value="HYBRID">Hybrid</option>
                        <option value="LPG">LPG</option>
                        <option value="LNG">LNG</option>
                      </select>
                    </label>
                    <label className={labelCls}>Company Avg Fuel (L/100km)<input {...form.register("companyAverageL100Km")} type="number" step="0.01" className={inputCls} /></label>
                    <label className={labelCls}>Fuel Idling Rate (L/h)<input {...form.register("fuelIdlingConsumptionLph")} type="number" step="0.01" className={inputCls} /></label>
                    <label className={labelCls}>Distance-Based Fuel (km/L)<input {...form.register("distanceBasedFuelConsumptionKm")} type="number" step="0.01" className={inputCls} /></label>
                    <label className={labelCls}>Duration-Based Fuel (min)<input {...form.register("durationBasedFuelConsumptionMin")} type="number" step="0.1" className={inputCls} /></label>
                    <label className={labelCls}>Engine Number<input {...form.register("engineNumber")} className={`${inputCls} font-mono`} /></label>
                    <label className={labelCls}>VIN Number<input {...form.register("vin")} maxLength={32} className={`${inputCls} font-mono uppercase`} /></label>
                    <label className={labelCls}>Odometer (km)<input {...form.register("odometerKm")} type="number" step="0.1" className={inputCls} /></label>
                    <label className={labelCls}>Passenger Seats<input {...form.register("passengerSeats")} type="number" min={0} max={150} className={inputCls} /></label>
                    <label className={labelCls}>RFID Timeout (sec)<input {...form.register("rfidTimeoutSec")} type="number" min={0} className={inputCls} /></label>
                    <label className={labelCls}>Sleep Mode Duration (min)<input {...form.register("sleepModeDurationMin")} type="number" min={0} className={inputCls} /></label>
                  </div>
                )}

                {/* TAB 4: SENSOR MATRIX */}
                {tab === "sensors" && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Showing <strong>{displayedSensors.length}</strong> sensor rows{" "}
                      {activeDeviceConfig ? `supported by ${activeDeviceConfig.manufacturer} ${activeDeviceConfig.modelName}` : "(full FleetPulse sensor catalog)"}.
                      Enable rows to persist in <code>vehicle_sensor_bindings</code>.
                    </p>
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-[#1E3354]">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-100 text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:bg-[#10213A] dark:text-slate-300">
                          <tr>
                            <th className="px-2.5 py-2">Active</th>
                            <th className="px-2.5 py-2">Sensor Name</th>
                            <th className="px-2.5 py-2">Connection Type</th>
                            <th className="px-2.5 py-2">Connected Sensor</th>
                            <th className="px-2.5 py-2">Reading Type</th>
                            <th className="px-2.5 py-2">Work Hour Calc</th>
                            <th className="px-2.5 py-2">Calibration (JSON)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-[#1E3354]">
                          {displayedSensors.map((row) => (
                            <tr key={row.sensorCatalogId} className={row.active ? "bg-blue-50/40 dark:bg-blue-950/20" : ""}>
                              <td className="px-2.5 py-1.5">
                                <input
                                  type="checkbox"
                                  aria-label={`Enable ${row.sensorName}`}
                                  checked={row.active}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { active: e.target.checked })}
                                />
                              </td>
                              <td className="px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-100">
                                {row.sensorName}
                                {row.unit && <span className="ml-1 text-[10px] font-normal text-slate-400">({row.unit})</span>}
                              </td>
                              <td className="px-2.5 py-1.5">
                                <select
                                  value={row.connectionType}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { connectionType: e.target.value as SensorCatalogOpt["connectionType"] })}
                                  className="rounded border px-1.5 py-1 text-[11px] dark:border-[#1E3354] dark:bg-[#0B1E3B]"
                                >
                                  {["ANALOG", "DIGITAL", "CAN", "IBUTTON", "RFID", "BLE", "WIRELESS"].map((ct) => (
                                    <option key={ct} value={ct}>{ct}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2.5 py-1.5">
                                <input
                                  value={row.connectedSensorId}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { connectedSensorId: e.target.value })}
                                  placeholder="e.g. io_270 / ain1"
                                  className="w-28 rounded border px-1.5 py-1 font-mono text-[10.5px] dark:border-[#1E3354] dark:bg-[#0B1E3B]"
                                />
                              </td>
                              <td className="px-2.5 py-1.5">
                                <select
                                  value={row.readingType}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { readingType: e.target.value as SensorCatalogOpt["readingType"] })}
                                  className="rounded border px-1.5 py-1 text-[11px] dark:border-[#1E3354] dark:bg-[#0B1E3B]"
                                >
                                  <option value="DIRECT">Direct</option>
                                  <option value="DERIVED">Calculated</option>
                                  <option value="ACCUMULATED">Accumulated</option>
                                </select>
                              </td>
                              <td className="px-2.5 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Work hour calculation for ${row.sensorName}`}
                                  checked={row.workHourCalculation}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { workHourCalculation: e.target.checked })}
                                />
                              </td>
                              <td className="px-2.5 py-1.5">
                                <input
                                  value={row.calibrationText}
                                  onChange={(e) => updateSensorRow(row.sensorCatalogId, { calibrationText: e.target.value })}
                                  placeholder='{"offset":0,"scale":1}'
                                  className="w-44 rounded border px-1.5 py-1 font-mono text-[10.5px] dark:border-[#1E3354] dark:bg-[#0B1E3B]"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-5 py-3 dark:border-[#1E3354] dark:bg-[#0C1B33]">
            <span className="text-[11px] text-slate-500">All timestamps stored in UTC · displayed in Australia/Sydney (AEST/AEDT).</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-semibold hover:bg-slate-100 cursor-pointer dark:border-[#1E3354] dark:hover:bg-[#10213A]">
                Cancel
              </button>
              <button type="submit" disabled={saving || loadingInit} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer">
                {saving ? "Saving..." : vehicleId ? "Save Changes" : "Create Vehicle & Device"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
