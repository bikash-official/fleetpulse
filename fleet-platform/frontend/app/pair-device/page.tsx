"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Check, Copy, Radio, Wifi } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface PairResult {
  deviceId: string;
  imeiMasked: string;
  vehicleId: string;
  registrationNumber: string;
  serverAddress: { host: string; tcpPort: number; displayUrl: string; protocol: string };
  qrDataUrl: string;
  message: string;
}

export default function PairDevicePage() {
  const [step, setStep] = useState(1);
  const [imei, setImei] = useState("");
  const [protocol, setProtocol] = useState("teltonika");
  const [port, setPort] = useState(5027);
  const [model, setModel] = useState("FMC130-ME3");
  const [simIccid, setSimIccid] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [result, setResult] = useState<PairResult | null>(null);
  const [onlineState, setOnlineState] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: grid } = useSWR<{ rows: Array<{ id: string; PlateNumber: string; VehicleName: string }> }>(
    "/api/vehicles/grid?size=100",
    async (p: string) => {
      const r = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      return r.ok ? r.json() : { rows: [] };
    },
  );

  // Live first-packet radar polling after pairing completes
  useEffect(() => {
    if (!result?.deviceId) return;
    const timer = window.setInterval(async () => {
      try {
        const headers = getAuthHeaders();
        headers.set("Content-Type", "application/json");
        const r = await fetch(`${API_BASE_URL}/api/onboarding/verify`, {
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
      const res = await fetch(`${API_BASE_URL}/api/vehicles/${vehicleId}/pair-device`, {
        method: "POST",
        headers,
        body: JSON.stringify({ imei: imei.replace(/\D/g, ""), protocol, port, model, simIccid: simIccid.trim() || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { message?: string }).message ?? `HTTP ${res.status}`);
      setResult(body as PairResult);
      setStep(5);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Pairing failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Pair GPS Device" subtitle="5-step atomic pairing wizard binding IMEI, protocol/port, SIM ICCID & vehicle">
      <PageHeader breadcrumbs={[{ label: "Vehicles", href: "/vehicles" }, { label: "Pair Device" }]} title="Pair Device Wizard" />

      <div className="flex flex-wrap gap-2 text-xs">
        {["1. IMEI", "2. Protocol & Port", "3. SIM ICCID", "4. Vehicle", "5. Confirm & Radar"].map((lbl, idx) => (
          <button
            key={lbl}
            type="button"
            disabled={idx + 1 > step && !result}
            onClick={() => idx + 1 <= step && setStep(idx + 1)}
            className={`rounded-full px-3.5 py-1.5 font-semibold ${step === idx + 1 ? "bg-[#0B1E3B] text-white" : idx + 1 < step ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-400"}`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">{err}</div>}

      <div className="fp-card max-w-2xl space-y-5 p-6 text-xs">
        {step === 1 && (
          <div className="space-y-3">
            <label className="block font-bold">Scan or Enter 15-Digit IMEI <span className="text-red-600">*</span>
              <input value={imei} onChange={(e) => setImei(e.target.value.replace(/\D/g, "").slice(0, 15))} placeholder="352093080001234" className="mt-1.5 w-full rounded-lg border px-3 py-2.5 font-mono text-sm dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <p className="text-slate-500">Digits entered: {imei.length} / 15</p>
            <button type="button" disabled={imei.length !== 15} onClick={() => setStep(2)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white disabled:opacity-40 cursor-pointer">Next →</button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <label className="block font-bold">Protocol
                <select value={protocol} onChange={(e) => { const p = e.target.value; setProtocol(p); setPort(p === "concox" ? 5023 : p === "osmand" ? 5055 : p === "queclink" ? 5004 : p === "ruptela" ? 5046 : 5027); }} className="mt-1 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="teltonika">Teltonika Codec 8/8E (Native)</option>
                  <option value="concox">Concox GT06 (Native)</option>
                  <option value="osmand">HTTP Location Protocol</option>
                  <option value="queclink">Queclink (Bridge)</option>
                  <option value="ruptela">Ruptela (Bridge)</option>
                </select>
              </label>
              <label className="block font-bold">TCP Port
                <input type="number" value={port} onChange={(e) => setPort(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-3 py-2 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
            </div>
            <label className="block font-bold">Hardware Model
              <input value={model} onChange={(e) => setModel(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => setStep(1)} className="rounded-lg border px-4 py-2 font-semibold cursor-pointer">← Back</button>
              <button type="button" onClick={() => setStep(3)} className="rounded-lg bg-[#0B1E3B] px-5 py-2 font-semibold text-white cursor-pointer">Next →</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <label className="block font-bold">SIM ICCID (optional — leave blank to bind later)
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
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-200">Configure Tracker Endpoint</div>
                  <div className="mt-1 font-mono text-lg font-bold">{result.serverAddress.displayUrl}</div>
                  <div className="mt-1 text-[11px] text-sky-100">{result.registrationNumber} · IMEI {result.imeiMasked}</div>
                </div>
                <button
                  type="button"
                  onClick={() => { void navigator.clipboard?.writeText(result.serverAddress.displayUrl); setCopied(true); setTimeout(() => setCopied(false), 1800); }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/25 cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 rounded-xl border border-slate-200 p-4 dark:border-[#1E3354]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.qrDataUrl} alt="Device pairing QR" className="h-36 w-36 rounded-lg border bg-white p-1.5" />
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  {onlineState ? (
                    <><Wifi className="h-4 w-4 text-emerald-600" /> Device is ONLINE!</>
                  ) : (
                    <><Radio className="h-4 w-4 animate-ping text-[#1D4ED8]" /> Waiting for first packet (checks every 5s)...</>
                  )}
                </div>
                <p className="max-w-xs text-slate-600 dark:text-slate-300">{result.message}</p>
                <div className="flex gap-2">
                  <Link href={`/vehicles/${result.vehicleId}`} className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white">Open Workspace</Link>
                  <Link href="/tracking" className="rounded-lg border px-3 py-1.5 font-semibold">Live Tracking</Link>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
