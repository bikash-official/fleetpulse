"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, Plus, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface InstRow {
  id: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "FAILED";
  scheduledAt: string | null;
  installedAt: string | null;
  notes: string | null;
  beforePhotoUrl: string | null;
  afterPhotoUrl: string | null;
  device: { imei: string; model: string | null; isOnline: boolean };
  vehicle: { registrationNumber: string; branchName: string } | null;
  technician: { name: string } | null;
}

const COLS: Array<{ id: InstRow["status"]; label: string; color: string }> = [
  { id: "SCHEDULED", label: "Scheduled", color: "#1D4ED8" },
  { id: "IN_PROGRESS", label: "In Progress", color: "#f59e0b" },
  { id: "COMPLETED", label: "Completed", color: "#22c55e" },
  { id: "FAILED", label: "Failed", color: "#ef4444" },
];

export default function InstallationsPage() {
  const instRes = useApiResource<InstRow[]>("/api/onboarding/installations");
  const data = instRes.data ?? [];
  const { mutate } = instRes;
  const [completing, setCompleting] = useState<InstRow | null>(null);
  const [beforePhotoUrl, setBeforePhotoUrl] = useState("");
  const [afterPhotoUrl, setAfterPhotoUrl] = useState("");
  const [signOffUrl, setSignOffUrl] = useState("");

  const move = async (id: string, status: InstRow["status"]) => {
    await fuelFetchJson(`/api/onboarding/installations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await mutate();
  };

  const complete = async () => {
    if (!completing) return;
    await fuelFetchJson(`/api/onboarding/installations/${completing.id}/complete`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ beforePhotoUrl, afterPhotoUrl, signOffUrl, verifyOnline: true }),
    });
    setCompleting(null);
    setBeforePhotoUrl(""); setAfterPhotoUrl(""); setSignOffUrl("");
    await mutate();
  };

  return (
    <AppShell title="Installation Workflow" subtitle="Field technician Kanban: Scheduled → In Progress → Completed → Failed">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices", href: "/devices" }, { label: "Installations" }]}
        title="Device Installations Kanban"
        badge="Phase 1"
        description="Track hardware installs, upload before/after wiring photos, and complete technician sign-off."
        actions={
          <Link href="/onboarding" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white">
            <Plus className="h-3.5 w-3.5" /> New Onboarding
          </Link>
        }
      />
      <ResourceStatusBanner resources={[instRes]} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {COLS.map((col) => {
          const items = data.filter((d) => d.status === col.id);
          return (
            <section key={col.id} className="fp-card flex flex-col gap-3 p-3.5" style={{ borderTopWidth: "3px", borderTopColor: col.color }}>
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{col.label}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-[#10213A]">{items.length}</span>
              </div>
              {items.length === 0 && <p className="py-6 text-center text-[11px] text-slate-400">No jobs</p>}
              {items.map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-2 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold">{item.device.imei}</span>
                    <Wrench className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    {item.device.model ?? "GPS Tracker"} · <strong>{item.vehicle?.registrationNumber ?? "Unassigned"}</strong>
                  </div>
                  <div className="text-[11px] text-slate-500">Tech: {item.technician?.name ?? "Unassigned"}</div>
                  {item.notes && <p className="text-[10px] text-slate-500">{item.notes}</p>}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {col.id === "SCHEDULED" && (
                      <button type="button" onClick={() => void move(item.id, "IN_PROGRESS")} className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Start</button>
                    )}
                    {col.id === "IN_PROGRESS" && (
                      <>
                        <button type="button" onClick={() => setCompleting(item)} className="inline-flex items-center gap-0.5 rounded bg-[#22c55e] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"><CheckCircle2 className="h-3 w-3" /> Complete</button>
                        <button type="button" onClick={() => void move(item.id, "FAILED")} className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Flag Failed</button>
                      </>
                    )}
                    {col.id === "FAILED" && (
                      <button type="button" onClick={() => void move(item.id, "SCHEDULED")} className="rounded bg-[#1D4ED8] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Reschedule</button>
                    )}
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>

      {completing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-[#0F1E35] text-xs">
            <h2 className="text-sm font-bold">Complete Installation — {completing.device.imei}</h2>
            <input value={beforePhotoUrl} onChange={(e) => setBeforePhotoUrl(e.target.value)} placeholder="Before wiring photo URL (optional)" className="w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <input value={afterPhotoUrl} onChange={(e) => setAfterPhotoUrl(e.target.value)} placeholder="After wiring photo URL (optional)" className="w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <input value={signOffUrl} onChange={(e) => setSignOffUrl(e.target.value)} placeholder="Customer sign-off URL / name" className="w-full rounded-lg border px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCompleting(null)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => void complete()} className="rounded-lg bg-[#22c55e] px-4 py-1.5 font-bold text-white cursor-pointer">Sign Off &amp; Complete</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
