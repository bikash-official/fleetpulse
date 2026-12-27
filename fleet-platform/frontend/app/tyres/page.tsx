"use client";

import { useState } from "react";
import useSWR from "swr";
import { Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface TyreItem {
  id: string;
  name: string;
  serialNumber: string;
  brand: string;
  size: string;
  position: string;
  status: string;
  pressurePsi: number | null;
  temperatureC: number | null;
  treadDepthMm: number | null;
  vehicle: { id: string; registrationNumber: string } | null;
  history: Array<{ id: string; fromLocation: string; toLocation: string; movedAt: string; movedBy: string | null }>;
}

interface TyresResponse {
  total: number;
  summary: { inStock: number; mounted: number; lowPressure: number; highTemp: number };
  items: TyreItem[];
}

export default function TyresPage() {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<TyreItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<TyreItem | null>(null);
  const [form, setForm] = useState({ serialNumber: "", brand: "Michelin", size: "295/80R22.5", position: "WAREHOUSE", pressurePsi: "", temperatureC: "", treadDepthMm: "" });
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error, mutate } = useSWR<TyresResponse>(
    `/api/tyres${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ""}`,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const createTyre = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/tyres`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        serialNumber: form.serialNumber,
        brand: form.brand,
        size: form.size,
        position: form.position,
        pressurePsi: form.pressurePsi ? Number(form.pressurePsi) : null,
        temperatureC: form.temperatureC ? Number(form.temperatureC) : null,
        treadDepthMm: form.treadDepthMm ? Number(form.treadDepthMm) : null,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setErr((body as { message?: string }).message ?? `Failed (HTTP ${res.status})`);
      return;
    }
    setCreateOpen(false);
    setForm({ serialNumber: "", brand: "Michelin", size: "295/80R22.5", position: "WAREHOUSE", pressurePsi: "", temperatureC: "", treadDepthMm: "" });
    await mutate();
  };

  const deleteTyre = async () => {
    if (!deleteTarget) return;
    await fetch(`${API_BASE_URL}/api/tyres/${deleteTarget.id}`, { method: "DELETE", headers: getAuthHeaders() });
    setDeleteTarget(null);
    await mutate();
  };

  return (
    <AppShell title="Tyre Management" subtitle="Inventory, axle positions, TPMS pressure, temperature & lifecycle history">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Tyre Management" }]}
        title="Tyre Management"
        description="Track tyres, assignments, pressure (PSI), temperature (°C), tread depth, and rotation history persisted via FleetPulse asset records."
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Add Tyre
          </button>
        }
      />

      {err && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">{err}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Tyres", value: data?.total ?? 0, accent: "#0B1E3B" },
          { label: "Mounted / Stock", value: `${data?.summary.mounted ?? 0} / ${data?.summary.inStock ?? 0}`, accent: "#1D4ED8" },
          { label: "Low Pressure (<90 PSI)", value: data?.summary.lowPressure ?? 0, accent: "#f59e0b" },
          { label: "High Temp (>70°C)", value: data?.summary.highTemp ?? 0, accent: "#ef4444" },
        ]}
      />

      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search serial number or brand..." className="w-72 rounded-lg border px-3 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />

      <DataTable
        title="Tyre Inventory"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.items ?? []}
        columns={[
          { key: "sn", header: "Serial", render: (t) => <button type="button" onClick={() => setSelected(t)} className="font-mono text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer">{t.serialNumber}</button> },
          { key: "brand", header: "Brand / Size", render: (t) => `${t.brand} · ${t.size}` },
          { key: "veh", header: "Vehicle", render: (t) => t.vehicle?.registrationNumber ?? "Warehouse" },
          { key: "pos", header: "Position", render: (t) => t.position },
          { key: "psi", header: "Pressure", align: "right", render: (t) => t.pressurePsi !== null ? <span className={t.pressurePsi < 90 ? "font-bold text-amber-600" : ""}>{t.pressurePsi} PSI</span> : "N/A" },
          { key: "tmp", header: "Temp", align: "right", render: (t) => t.temperatureC !== null ? <span className={t.temperatureC > 70 ? "font-bold text-red-600" : ""}>{t.temperatureC}°C</span> : "N/A" },
          { key: "tread", header: "Tread", align: "right", render: (t) => t.treadDepthMm !== null ? `${t.treadDepthMm} mm` : "N/A" },
          { key: "act", header: "Actions", align: "right", render: (t) => <button type="button" aria-label={`Delete ${t.serialNumber}`} onClick={() => setDeleteTarget(t)} className="text-red-600 hover:text-red-800 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button> },
        ]}
      />

      <DetailDrawer open={createOpen} onClose={() => setCreateOpen(false)} title="Add Tyre to Inventory">
        <form onSubmit={(e) => void createTyre(e)} className="space-y-3">
          <input required placeholder="Serial Number (e.g. TYR-2026-001)" value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} className="w-full rounded-lg border px-3 py-2" />
          <input placeholder="Brand" value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="w-full rounded-lg border px-3 py-2" />
          <input placeholder="Size (e.g. 295/80R22.5)" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className="w-full rounded-lg border px-3 py-2" />
          <input placeholder="Position (WAREHOUSE / STEER_LEFT / DRIVE_REAR)" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} className="w-full rounded-lg border px-3 py-2" />
          <div className="grid grid-cols-3 gap-2">
            <input type="number" step="0.1" placeholder="PSI" value={form.pressurePsi} onChange={(e) => setForm({ ...form, pressurePsi: e.target.value })} className="rounded-lg border px-2 py-2" />
            <input type="number" step="0.1" placeholder="°C" value={form.temperatureC} onChange={(e) => setForm({ ...form, temperatureC: e.target.value })} className="rounded-lg border px-2 py-2" />
            <input type="number" step="0.1" placeholder="Tread mm" value={form.treadDepthMm} onChange={(e) => setForm({ ...form, treadDepthMm: e.target.value })} className="rounded-lg border px-2 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-[#0B1E3B] py-2 font-semibold text-white cursor-pointer">Save Tyre</button>
        </form>
      </DetailDrawer>

      <DetailDrawer open={Boolean(selected)} onClose={() => setSelected(null)} title={selected?.serialNumber ?? "Tyre Details"} subtitle={selected ? `${selected.brand} · ${selected.size}` : undefined}>
        {selected && (
          <div className="space-y-3">
            <div className="text-xs"><strong>Status:</strong> {selected.status} · <strong>Position:</strong> {selected.position}</div>
            <div className="font-bold">History</div>
            {selected.history.length === 0 ? (
              <p className="text-slate-500">No history entries yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {selected.history.map((h) => (
                  <li key={h.id} className="rounded border p-2 dark:border-[#1E3354]">
                    <div>{h.fromLocation} → {h.toLocation}</div>
                    <div className="font-mono text-[10px] text-slate-500">{h.movedAt.slice(0, 19).replace("T", " ")} UTC · {h.movedBy ?? "system"}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DetailDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Remove tyre ${deleteTarget?.serialNumber}?`}
        description="This permanently deletes the tyre record and its history."
        confirmLabel="Delete"
        destructive
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void deleteTyre()}
      />
    </AppShell>
  );
}
