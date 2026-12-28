"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Crosshair,
  Lock,
  Radio,
  Send,
  Timer,
  Unlock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface CommandLogRow {
  id: string;
  commandType: string;
  notes: string | null;
  status: string;
  engineDispatched: boolean;
  sentBy: string | null;
  sentAt: string;
  vehicle: { registrationNumber: string; name: string; isImmobilized: boolean };
  gpsDevice?: { imei: string; protocol: string; model: string | null } | null;
}

export default function CommandsPage() {
  const vehiclesRes = useApiResource<Array<{ id: string; registrationNumber: string; name: string; isImmobilized: boolean }>>("/api/settings/objects");
  const logsRes = useApiResource<CommandLogRow[]>("/api/telemetry/commands", { refreshInterval: 5000 });
  const vehicles = Array.isArray(vehiclesRes.data) ? vehiclesRes.data : [];
  const logs = Array.isArray(logsRes.data) ? logsRes.data : [];
  const { mutate } = logsRes;
  const [vehicleId, setVehicleId] = useState("");
  const [intervalSec, setIntervalSec] = useState("30");
  const [notes, setNotes] = useState("");
  const [confirmImmobOpen, setConfirmImmobOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeVehicleId = vehicleId || vehicles[0]?.id || "";
  const activeVehicle = vehicles.find((v) => v.id === activeVehicleId);

  const dispatchCommand = async (commandType: string, customNotes?: string) => {
    if (!activeVehicleId) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetchWithAuthRetry("/api/telemetry/commands", DEFAULT_TENANT_ID, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicleId: activeVehicleId, commandType, notes: customNotes ?? notes }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setFeedback((body as { message?: string }).message ?? `Command failed (HTTP ${res.status}).`);
        return;
      }
      const data = await res.json();
      setFeedback(`Command "${data.commandType}" → ${data.registrationNumber} (${data.status})${data.teltonikaPayload ? ` · Payload: ${data.teltonikaPayload}` : ""}`);
      await mutate();
    } catch {
      setFeedback("Failed to dispatch command to FleetPulse gateway.");
    } finally {
      setSending(false);
      setConfirmImmobOpen(false);
    }
  };

  return (
    <AppShell title="Remote Command Console" subtitle="Dispatch immobilizer, door unlock, reporting interval, and locate commands with immutable audit logging">
      <ResourceStatusBanner resources={[vehiclesRes, logsRes]} />
      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      <section className="fp-card p-6 space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Target Vehicle</label>
            <select
              value={activeVehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]"
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNumber} — {v.name} {v.isImmobilized ? "(IMMOBILIZED)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Reporting Interval (seconds)</label>
            <input
              type="number"
              min={5}
              max={600}
              value={intervalSec}
              onChange={(e) => setIntervalSec(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 tabular-nums dark:border-[#1E3354] dark:bg-[#10213A]"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">Operator Audit Note</label>
            <input
              placeholder="Reason for remote command..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6 pt-2">
          <button
            type="button"
            disabled={sending}
            onClick={() => setConfirmImmobOpen(true)}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-[#dc2626] p-3.5 text-xs font-bold text-white hover:bg-[#b91c1c] cursor-pointer"
          >
            <Lock className="h-4 w-4" />
            Immobilize ON (D002)
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void dispatchCommand("engineResume")}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-[#22c55e] p-3.5 text-xs font-bold text-white hover:bg-emerald-600 cursor-pointer"
          >
            <Unlock className="h-4 w-4" />
            Resume Engine
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void dispatchCommand("DOOR_LOCK")}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-[#0B1E3B] p-3.5 text-xs font-bold text-white hover:bg-[#16335F] cursor-pointer"
          >
            <Lock className="h-4 w-4" />
            E-Lock LOCK
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void dispatchCommand("DOOR_UNLOCK")}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-[#1D4ED8] p-3.5 text-xs font-bold text-white hover:bg-blue-700 cursor-pointer"
          >
            <Radio className="h-4 w-4" />
            E-Lock UNLOCK
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void dispatchCommand("setInterval", intervalSec)}
            className="flex flex-col items-center gap-1.5 rounded-xl bg-[#0B1E3B] p-3.5 text-xs font-bold text-white hover:bg-[#16335F] cursor-pointer"
          >
            <Timer className="h-4 w-4" />
            Set Interval ({intervalSec}s)
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => void dispatchCommand("positionSingle")}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-300 bg-white p-3.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white cursor-pointer"
          >
            <Crosshair className="h-4 w-4" />
            Locate Ping
          </button>
        </div>
      </section>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
          <Send className="h-4 w-4 text-[#1D4ED8]" /> Command Audit Log ({logs.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
              <tr>
                <th className="px-4 py-2.5">Sent At</th>
                <th className="px-4 py-2.5">Vehicle</th>
                <th className="px-4 py-2.5">IMEI</th>
                <th className="px-4 py-2.5">Command</th>
                <th className="px-4 py-2.5">Payload / Note</th>
                <th className="px-4 py-2.5">Delivery</th>
                <th className="px-4 py-2.5">Operator</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2 font-mono text-slate-500">{l.sentAt.slice(0, 19).replace("T", " ")}</td>
                  <td className="px-4 py-2 font-mono font-semibold">{l.vehicle.registrationNumber}</td>
                  <td className="px-4 py-2 font-mono text-slate-500">{l.gpsDevice?.imei ?? "—"}</td>
                  <td className="px-4 py-2 font-semibold">{l.commandType}</td>
                  <td className="px-4 py-2 text-slate-500">{l.notes ?? "—"}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      l.status === "DISPATCHED" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                    }`}>{l.status}</span>
                  </td>
                  <td className="px-4 py-2 text-slate-500">{l.sentBy ?? "system"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {confirmImmobOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-red-200 bg-white p-6 shadow-2xl dark:border-red-900 dark:bg-[#0F1E35]">
            <div className="flex items-center gap-2.5 text-base font-bold text-[#dc2626]">
              <AlertTriangle className="h-5 w-5" />
              Confirm Remote Engine Immobilization
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              You are about to send <strong>setdigout 1 (D002)</strong> to <strong>{activeVehicle?.registrationNumber}</strong>. Confirm the vehicle is safely stationary and off active carriageways before engaging the starter relay. This action is logged permanently.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmImmobOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium cursor-pointer">Cancel</button>
              <button type="button" onClick={() => void dispatchCommand("engineStop")} className="rounded-lg bg-[#dc2626] px-4 py-1.5 text-xs font-bold text-white cursor-pointer">
                Confirm Immobilize ON
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
