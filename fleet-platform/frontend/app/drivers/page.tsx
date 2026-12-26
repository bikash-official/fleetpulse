"use client";

import useSWR from "swr";
import { useState } from "react";
import { AlertCircle, ShieldCheck, Star, UserCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface DriverItem {
  id: string;
  name: string;
  phone: string;
  licenseNumber: string;
  licenseClass: string;
  rfidId?: string | null;
  rating?: number;
  safetyScore: number;
  consentCapturedAt?: string | null;
  assignedVehicle?: { id: string; registrationNumber: string } | null;
}

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Request failed (HTTP ${res.status})`);
  }
  return res.json();
};

export default function DriversPage() {
  const { data: rawDrivers, error: driversError, isLoading, mutate } = useSWR<DriverItem[]>("/api/settings/drivers", fetcher);
  const { data: rawVehicles } = useSWR<Array<{ id: string; registrationNumber: string }>>("/api/settings/objects", fetcher);
  const drivers = Array.isArray(rawDrivers) ? rawDrivers : [];
  const vehicles = Array.isArray(rawVehicles) ? rawVehicles : [];
  const [assigning, setAssigning] = useState<DriverItem | null>(null);
  const [vehicleId, setVehicleId] = useState("");
  const [consentChecked, setConsentChecked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const submitAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigning || !vehicleId || !consentChecked) return;
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/settings/drivers/${assigning.id}/assign`, {
        method: "POST",
        headers,
        body: JSON.stringify({ vehicleId, consentAccepted: true }),
      });
      if (!res.ok) throw new Error(`Assignment failed (HTTP ${res.status})`);
      setNotice(`Assigned ${assigning.name} with AU Privacy Act consent recorded.`);
      setAssigning(null);
      setConsentChecked(false);
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Unable to assign driver right now.");
    }
  };

  return (
    <AppShell title="Drivers & Privacy Consent" subtitle="Australian licensed operators, RFID badges, safety scores, and Privacy Act consent capture">
      <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
        <ShieldCheck className="h-4 w-4 shrink-0 text-[#22c55e]" />
        <span>
          <strong>Australian Privacy Act 1988 &amp; NSW Workplace Surveillance Notice:</strong> Driver assignment requires explicit consent acknowledgement before GPS tracking begins.
        </span>
      </div>

      {notice && <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs text-blue-900">{notice}</div>}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="fp-card h-48 animate-pulse bg-slate-100 dark:bg-[#10213A]" />
          ))}
        </div>
      ) : driversError ? (
        <div className="fp-card flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
          <AlertCircle className="h-7 w-7 text-red-600" aria-hidden="true" />
          <p className="text-xs font-semibold text-slate-900 dark:text-white">Unable to load drivers</p>
          <p className="text-xs text-slate-600 dark:text-slate-300">{driversError.message}</p>
          <button type="button" onClick={() => void mutate()} className="mt-2 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
            Retry
          </button>
        </div>
      ) : drivers.length === 0 ? (
        <div className="fp-card p-4">
          <EmptyState title="No drivers registered" description="Add drivers in Settings to manage assignments, RFID tags, and privacy consent." />
        </div>
      ) : (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {drivers.map((d) => (
          <div key={d.id} className="fp-card flex flex-col justify-between p-5">
            <div>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">{d.name}</h3>
                  <p className="font-mono text-xs text-slate-500">{d.licenseNumber} · Class {d.licenseClass}</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700 tabular-nums">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" /> {(d.rating ?? 4.6).toFixed(1)}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#10213A]">
                  <div className="text-[10px] text-slate-400">Safety Score</div>
                  <div className="text-lg font-bold text-[#22c55e] tabular-nums">{d.safetyScore}/100</div>
                </div>
                <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#10213A]">
                  <div className="text-[10px] text-slate-400">Vehicle</div>
                  <div className="font-mono text-sm font-bold">{d.assignedVehicle?.registrationNumber ?? "Unassigned"}</div>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                <span>RFID: <strong className="font-mono">{d.rfidId ?? "—"}</strong></span>
                <span className={d.consentCapturedAt ? "font-semibold text-emerald-600" : "text-amber-600"}>
                  {d.consentCapturedAt ? "Consent captured" : "Pending consent"}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAssigning(d);
                setVehicleId(d.assignedVehicle?.id ?? vehicles[0]?.id ?? "");
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] py-2 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" /> Assign Vehicle &amp; Capture Consent
            </button>
          </div>
        ))}
      </div>
      )}

      {assigning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form onSubmit={submitAssign} className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Assign {assigning.name}</h2>
            <select required value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
            </select>
            <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <input type="checkbox" checked={consentChecked} onChange={(e) => setConsentChecked(e.target.checked)} className="mt-0.5 accent-[#22c55e]" />
              <span>I confirm the driver has been notified and consents to continuous GPS location, speed, and NHVR fatigue monitoring under the Australian Privacy Act 1988.</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssigning(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs cursor-pointer">Cancel</button>
              <button type="submit" disabled={!consentChecked} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-45 cursor-pointer">Confirm Assignment</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
