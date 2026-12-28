"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import {
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Radio,
  ShieldCheck,
  Truck,
  Wrench,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { API_BASE_URL, DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface DeviceModelItem {
  id: string;
  brand: string;
  model: string;
  protocol: string;
  defaultPort: number;
  features: Record<string, unknown>;
}

interface SimCardItem {
  id: string;
  iccid: string;
  carrier: string;
  apn: string;
  status: string;
  assignedToDeviceId: string | null;
}

interface VehicleItem {
  id: string;
  registrationNumber: string;
  name: string;
  branchName: string;
}

interface TechItem {
  id: string;
  name: string;
  region: string;
}

const STEPS = [
  "Device Model",
  "IMEI & Serial",
  "SIM Card",
  "APN Config",
  "Vehicle",
  "Review",
  "Install Card",
  "Verify Online",
];

export default function OnboardingWizardPage() {
  const [step, setStep] = useState(0);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [imei, setImei] = useState("");
  const [serialNumber, setSerialNumber] = useState("");
  const [simCardId, setSimCardId] = useState("");
  const [apn, setApn] = useState("iot.1nce.net");
  const [apnUser, setApnUser] = useState("");
  const [apnPassword, setApnPassword] = useState("");
  const [reportingIntervalSec, setReportingIntervalSec] = useState(30);
  const [vehicleId, setVehicleId] = useState("");
  const [technicianId, setTechnicianId] = useState("");
  const [scheduledDate, setScheduledDate] = useState("");
  const [notes, setNotes] = useState("");
  const [createdDevice, setCreatedDevice] = useState<{ id: string; imei: string; model: string } | null>(null);
  const [installationDone, setInstallationDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const modelsRes = useApiResource<DeviceModelItem[]>("/api/onboarding/device-models");
  const simsRes = useApiResource<SimCardItem[]>("/api/onboarding/sim-cards");
  const vehiclesRes = useApiResource<VehicleItem[]>("/api/settings/objects");
  const techsRes = useApiResource<TechItem[]>("/api/settings/technicians");
  const models = modelsRes.data ?? [];
  const sims = simsRes.data ?? [];
  const vehicles = vehiclesRes.data ?? [];
  const techs = techsRes.data ?? [];
  const { data: verifyRes, mutate: reverify } = useSWR<{ online: boolean; heartbeatStatus: string; message: string; lastCommunicationAt: string | null }>(
    step === 7 && createdDevice ? ["/api/onboarding/verify-device", createdDevice.id] : null,
    async () =>
      fuelFetchJson("/api/onboarding/verify-device", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: createdDevice?.id }),
      }),
    { refreshInterval: 5000 },
  );

  const selectedModel = models.find((m) => m.id === selectedModelId);
  const selectedSim = sims.find((s) => s.id === simCardId);
  const selectedVehicle = vehicles.find((v) => v.id === vehicleId);
  const imeiValid = /^\d{14,16}$/.test(imei.replace(/\D/g, ""));

  const submitCreateDevice = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await fuelFetchJson<{ id: string; imei: string; model: string }>("/api/onboarding/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imei: imei.replace(/\D/g, ""),
          serialNumber: serialNumber.trim() || undefined,
          modelId: selectedModelId || undefined,
          simCardId: simCardId || undefined,
          vehicleId: vehicleId || undefined,
        }),
      });
      setCreatedDevice(res);
      setStep(6);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to register GPS device.");
    } finally {
      setBusy(false);
    }
  };

  const downloadPdf = async () => {
    if (!createdDevice) return;
    const res = await fetchWithAuthRetry("/api/onboarding/generate-installation-card", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: createdDevice.id,
        apn,
        apnUser: apnUser || undefined,
        apnPassword: apnPassword || undefined,
        reportingIntervalSec,
      }),
    });
    if (!res.ok) {
      setErr(`PDF download failed (HTTP ${res.status}).`);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleetpulse-install-card-${createdDevice.imei}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const scheduleInstall = async () => {
    if (!createdDevice) return;
    setBusy(true);
    setErr(null);
    try {
      await fuelFetchJson("/api/onboarding/installations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: createdDevice.id,
          vehicleId: vehicleId || undefined,
          technicianId: technicianId || undefined,
          scheduledAt: scheduledDate || undefined,
          notes,
        }),
      });
      setInstallationDone(true);
      setStep(7);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to schedule installation.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Device Onboarding Wizard" subtitle="Guided 8-step hardware provisioning from box to live map">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices", href: "/devices" }, { label: "Onboarding Wizard" }]}
        title="Add a GPS Device"
        badge="Phase 1"
        description="Select a supported tracker, bind an IoT SIM and vehicle, download the QR installation card PDF, and verify live telemetry."
        actions={
          <div className="flex gap-2">
            <Link href="/devices" className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-[#1E3354]">Inventory</Link>
            <Link href="/installations" className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-[#1E3354]">Kanban</Link>
          </div>
        }
      />

      {/* Stepper */}
      <ol className="grid grid-cols-4 gap-2 lg:grid-cols-8">
        {STEPS.map((label, idx) => (
          <li
            key={label}
            className={`rounded-xl border px-2.5 py-2 text-[11px] font-semibold transition ${
              idx === step
                ? "border-[#1D4ED8] bg-[#0B1E3B] text-white"
                : idx < step
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                  : "border-slate-200 bg-white text-slate-500 dark:border-[#1E3354] dark:bg-[#0F1E35]"
            }`}
          >
            <span className="mr-1 font-mono">{idx + 1}.</span>
            {label}
          </li>
        ))}
      </ol>

      <ResourceStatusBanner resources={[modelsRes, simsRes, vehiclesRes, techsRes]} />
      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{err}</div>}

      <section className="fp-card p-6 space-y-5">
        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-base font-bold">Step 1: Select Device Model</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {models.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedModelId(m.id)}
                  className={`flex flex-col items-start rounded-xl border p-4 text-left transition cursor-pointer ${
                    selectedModelId === m.id ? "border-[#1D4ED8] bg-blue-50/70 ring-2 ring-[#1D4ED8] dark:bg-blue-950/30" : "border-slate-200 hover:border-slate-300 dark:border-[#1E3354]"
                  }`}
                >
                  <Cpu className="h-5 w-5 text-[#1D4ED8]" />
                  <div className="mt-2 text-sm font-bold">{m.brand} {m.model}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {m.protocol.toUpperCase()} · TCP {m.defaultPort}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {Object.keys(m.features ?? {}).slice(0, 3).map((f) => (
                      <span key={f} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-[#10213A] dark:text-slate-300">{f}</span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button type="button" disabled={!selectedModelId} onClick={() => setStep(1)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer">
                Next: IMEI &amp; Serial →
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="max-w-lg space-y-4">
            <h2 className="text-base font-bold">Step 2: Enter IMEI &amp; Serial Number</h2>
            <label className="block text-xs font-semibold">
              IMEI (15 digits) *
              <input value={imei} onChange={(e) => setImei(e.target.value)} placeholder="352093081234567" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm dark:border-[#1E3354] dark:bg-[#10213A]" />
              {imei.length > 0 && !imeiValid && <span className="mt-1 block text-[11px] text-red-600">Enter 14–16 numeric digits.</span>}
            </label>
            <label className="block text-xs font-semibold">
              Serial Number (optional)
              <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder="SN-FP-202699" className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(0)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">← Back</button>
              <button type="button" disabled={!imeiValid} onClick={() => setStep(2)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer">Next: SIM Card →</button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="max-w-xl space-y-4">
            <h2 className="text-base font-bold">Step 3: Select SIM Card (Carrier Auto-Detect)</h2>
            <select
              value={simCardId}
              onChange={(e) => {
                setSimCardId(e.target.value);
                const s = sims.find((x) => x.id === e.target.value);
                if (s?.apn) setApn(s.apn);
              }}
              className="w-full rounded-lg border px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
            >
              <option value="">— Skip / Configure APN manually —</option>
              {sims.filter((s) => s.status === "ACTIVE").map((s) => (
                <option key={s.id} value={s.id}>{s.iccid} · {s.carrier} ({s.apn})</option>
              ))}
            </select>
            <Link href="/sim-management" className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline">
              <Radio className="h-3.5 w-3.5" aria-hidden="true" /> Open SIM Management →
            </Link>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(1)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(3)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Next: APN Config →</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="max-w-xl space-y-4">
            <h2 className="text-base font-bold">Step 4: Configure APN &amp; Reporting Interval</h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Auto-filled from the selected carrier&apos;s defaults. Adjust if using a private corporate APN.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <label className="font-semibold">APN *<input value={apn} onChange={(e) => setApn(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="font-semibold">Interval (seconds)<select value={reportingIntervalSec} onChange={(e) => setReportingIntervalSec(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]"><option value={10}>10s</option><option value={30}>30s (Recommended)</option><option value={60}>60s</option><option value={120}>120s</option></select></label>
              <label className="font-semibold">APN Username (optional)<input value={apnUser} onChange={(e) => setApnUser(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
              <label className="font-semibold">APN Password (optional)<input type="password" value={apnPassword} onChange={(e) => setApnPassword(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
            </div>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(2)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(4)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Next: Vehicle →</button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="max-w-xl space-y-4">
            <h2 className="text-base font-bold">Step 5: Assign to Vehicle</h2>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">— Assign later —</option>
              {vehicles.slice(0, 120).map((v) => (
                <option key={v.id} value={v.id}>{v.registrationNumber} — {v.name} ({v.branchName})</option>
              ))}
            </select>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(3)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(5)} className="rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Next: Review →</button>
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="max-w-xl space-y-4">
            <h2 className="text-base font-bold">Step 6: Review &amp; Confirm</h2>
            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs dark:bg-[#10213A]">
              <div><dt className="text-slate-500">Model</dt><dd className="font-bold">{selectedModel ? `${selectedModel.brand} ${selectedModel.model}` : "—"}</dd></div>
              <div><dt className="text-slate-500">Port / Protocol</dt><dd className="font-mono font-bold">{selectedModel?.protocol.toUpperCase()} / {selectedModel?.defaultPort}</dd></div>
              <div><dt className="text-slate-500">IMEI</dt><dd className="font-mono font-bold">{imei}</dd></div>
              <div><dt className="text-slate-500">Serial</dt><dd className="font-mono">{serialNumber || "—"}</dd></div>
              <div><dt className="text-slate-500">SIM / APN</dt><dd className="font-mono">{selectedSim ? `${selectedSim.iccid}` : "Unassigned"} · {apn}</dd></div>
              <div><dt className="text-slate-500">Vehicle / Interval</dt><dd className="font-bold">{selectedVehicle?.registrationNumber ?? "Unassigned"} · {reportingIntervalSec}s</dd></div>
            </dl>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(4)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">← Back</button>
              <button type="button" disabled={busy} onClick={() => void submitCreateDevice()} className="inline-flex items-center gap-1.5 rounded-lg bg-[#22c55e] px-5 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer">
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Register Device
              </button>
            </div>
          </div>
        )}

        {step === 6 && createdDevice && (
          <div className="max-w-2xl space-y-4">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
              <h2 className="text-base font-bold">Step 7: Download Installation Card &amp; Wiring Diagram</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Printable PDF with scannable QR code, APN credentials, server port, reporting interval, and support contact for <strong>{createdDevice.imei}</strong>.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void downloadPdf()} className="inline-flex items-center gap-2 rounded-lg bg-[#0B1E3B] px-5 py-2.5 text-xs font-semibold text-white cursor-pointer">
                <Download className="h-4 w-4" /> Download Installation Card (PDF + QR)
              </button>
              {selectedModelId && (
                <a href={`${API_BASE_URL}/api/onboarding/device-models/${selectedModelId}/wiring-diagram`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold">
                  View Wiring Diagram (SVG)
                </a>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs dark:border-[#1E3354]">
              <div className="font-bold flex items-center gap-2"><Wrench className="h-4 w-4 text-[#1D4ED8]" /> Optional: Schedule Technician</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select value={technicianId} onChange={(e) => setTechnicianId(e.target.value)} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="">— Auto-assign later —</option>
                  {techs.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.region})</option>)}
                </select>
                <input type="datetime-local" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </div>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Depot gate code, ignition wire location notes..." className="w-full rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </div>
            <div className="flex justify-between">
              <button type="button" onClick={() => setStep(7)} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">Skip to Verify →</button>
              <button type="button" disabled={busy} onClick={() => void scheduleInstall()} className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {busy ? "Scheduling..." : "Schedule & Verify Online →"}
              </button>
            </div>
          </div>
        )}

        {step === 7 && createdDevice && (
          <div className="max-w-xl space-y-4">
            <h2 className="text-base font-bold flex items-center gap-2"><Truck className="h-4 w-4 text-[#22c55e]" /> Step 8: Verify Device Online</h2>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
              <div className="flex items-center justify-between">
                <span>IMEI: <strong className="font-mono">{createdDevice.imei}</strong></span>
                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${verifyRes?.online ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                  {verifyRes?.online ? "ONLINE" : (verifyRes?.heartbeatStatus ?? "WAITING FOR PACKET")}
                </span>
              </div>
              <p className="mt-2 text-slate-600 dark:text-slate-300">
                {verifyRes?.message ?? "Polling /api/onboarding/verify-device every 5 seconds."}
                {installationDone && " Installation job is now live on the Kanban board."}
              </p>
              <button type="button" onClick={() => void reverify()} className="mt-3 rounded-lg border px-3 py-1 text-[11px] font-semibold cursor-pointer">Check Now</button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/installations" className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-4 py-2 text-xs font-semibold text-white">
                <ShieldCheck className="h-3.5 w-3.5" /> View Installations Kanban
              </Link>
              <Link href="/tracking" className="rounded-lg border px-4 py-2 text-xs font-semibold">Open Live Map</Link>
              <button type="button" onClick={() => { setStep(0); setCreatedDevice(null); setImei(""); setSerialNumber(""); }} className="rounded-lg border px-4 py-2 text-xs cursor-pointer">
                Add Another Device
              </button>
            </div>
          </div>
        )}
      </section>
    </AppShell>
  );
}
