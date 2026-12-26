"use client";

import { useState } from "react";
import useSWR from "swr";
import { Archive, Eye, Plus, RotateCcw, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface VehicleRow {
  id: string;
  registrationNumber: string;
  name: string;
  branchName: string;
  vehicleGroup: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  vehicleType: string | null;
  vin: string | null;
  fuelType: string;
  isEv: boolean;
  status: string;
  archivedAt: string | null;
  gpsDevice: { imei: string; protocol: string; model: string | null; isOnline: boolean } | null;
  simResources: Array<{ iccid: string; trackingMode: string; consentStatus: string }>;
  drivers: Array<{ id: string; name: string }>;
}

interface VehicleDetailRes {
  vehicle: VehicleRow & {
    odometerKm: number;
    alerts: Array<{ id: string; code: string; type: string; severity: string; message: string }>;
    fuelRecords: Array<{ id: string; code: string; liters: number; costAud: number; at: string }>;
  };
  documents: Array<{ id: string; name: string; docType: string; expiryDate: string | null }>;
  auditLogs: Array<{ id: string; action: string; userEmail: string | null; at: string }>;
}

export default function VehiclesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [archived, setArchived] = useState("false");
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<VehicleRow | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [reg, setReg] = useState("");
  const [vName, setVName] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [branch, setBranch] = useState("Sydney Metro Hub");
  const [notice, setNotice] = useState<string | null>(null);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25", archived });
  if (search) qs.set("search", search);
  if (status) qs.set("status", status);

  const { data, isLoading, error, mutate } = useSWR(`/api/vehicles?${qs.toString()}`, (p: string) =>
    fuelFetchJson<{ total: number; statusCounts: Array<{ status: string; _count: { _all: number } }>; vehicles: VehicleRow[] }>(p),
  );
  const { data: detail } = useSWR<VehicleDetailRes>(detailId ? `/api/vehicles/${detailId}` : null, (p: string) =>
    fuelFetchJson<VehicleDetailRes>(p),
  );

  const countOf = (st: string) => data?.statusCounts.find((s) => s.status === st)?._count._all ?? 0;

  const createVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fuelFetchJson("/api/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ registrationNumber: reg, name: vName, make, model, branchName: branch }),
      });
      setNotice(`Created vehicle ${reg.toUpperCase()}.`);
      setAddOpen(false); setReg(""); setVName(""); setMake(""); setModel("");
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed.");
    }
  };

  const toggleArchive = async () => {
    if (!archiveTarget) return;
    const action = archiveTarget.archivedAt ? "restore" : "archive";
    await fuelFetchJson(`/api/vehicles/${archiveTarget.id}/${action}`, { method: "POST" });
    setNotice(`${archiveTarget.registrationNumber} ${action}d.`);
    setArchiveTarget(null);
    await mutate();
  };

  return (
    <AppShell title="Vehicles & Objects" subtitle="Dedicated vehicle registry, device/SIM links, documents & archiving">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vehicles" }]}
        title="All Vehicles"
        description="Manage fleet assets, assigned GPS trackers, SIM resources, drivers, compliance documents, and archive state."
        actions={
          <button type="button" onClick={() => setAddOpen(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Add Vehicle
          </button>
        }
      />

      {notice && <div className="rounded-lg bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{notice}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Active Vehicles", value: data?.total ?? 0, accent: "#0B1E3B" },
          { label: "Running", value: countOf("RUNNING"), accent: "#22c55e" },
          { label: "Idle", value: countOf("IDLE"), accent: "#f59e0b" },
          { label: "Stopped / Inactive", value: countOf("STOPPED") + countOf("INACTIVE"), accent: "#64748b" },
        ]}
      />

      <FilterToolbar
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Registration, name, make, model, VIN..."
        selects={[
          {
            id: "status", label: "Status", value: status, onChange: (v) => { setStatus(v); setPage(1); },
            options: [{ value: "", label: "All" }, { value: "RUNNING", label: "Running" }, { value: "IDLE", label: "Idle" }, { value: "STOPPED", label: "Stopped" }, { value: "INACTIVE", label: "Inactive" }, { value: "NO_DATA", label: "No Data" }],
          },
          {
            id: "archived", label: "View", value: archived, onChange: (v) => { setArchived(v); setPage(1); },
            options: [{ value: "false", label: "Active fleet" }, { value: "true", label: "Archived" }],
          },
        ]}
        onReset={() => { setSearch(""); setStatus(""); setArchived("false"); setPage(1); }}
      />

      <DataTable
        title="Vehicle Registry"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.vehicles ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          { key: "reg", header: "Registration", render: (v) => <span className="font-mono font-semibold">{v.registrationNumber}</span> },
          { key: "name", header: "Asset", render: (v) => v.name },
          { key: "branch", header: "Branch", render: (v) => v.branchName },
          { key: "make", header: "Make / Model", render: (v) => `${v.make ?? "—"} ${v.model ?? ""}`.trim() },
          { key: "src", header: "Tracking Source", render: (v) => v.gpsDevice ? <span className="font-mono text-[11px]">GPS ({v.gpsDevice.protocol})</span> : v.simResources[0] ? "SIM (Approx)" : "None" },
          { key: "drv", header: "Driver", render: (v) => v.drivers[0]?.name ?? "Unassigned" },
          { key: "st", header: "Status", render: (v) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">{v.status}</span> },
          {
            key: "act", header: "Actions", align: "right",
            render: (v) => (
              <div className="inline-flex gap-1">
                <button type="button" aria-label={`Inspect ${v.registrationNumber}`} onClick={() => setDetailId(v.id)} className="rounded p-1 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"><Eye className="h-3.5 w-3.5" /></button>
                <button type="button" aria-label={v.archivedAt ? "Restore" : "Archive"} onClick={() => setArchiveTarget(v)} className="rounded p-1 text-slate-600 hover:bg-slate-100 cursor-pointer">{v.archivedAt ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}</button>
              </div>
            ),
          },
        ]}
      />

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" onClick={() => setAddOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Add Vehicle</h2><button type="button" onClick={() => setAddOpen(false)} aria-label="Close"><X className="h-4 w-4" /></button></div>
            <form onSubmit={createVehicle} className="mt-4 space-y-3 text-xs">
              <label className="block">Registration *<input required value={reg} onChange={(e) => setReg(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
              <label className="block">Asset Name *<input required value={vName} onChange={(e) => setVName(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">Make<input value={make} onChange={(e) => setMake(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
                <label className="block">Model<input value={model} onChange={(e) => setModel(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
              </div>
              <label className="block">Branch<input value={branch} onChange={(e) => setBranch(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" /></label>
              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border px-3 py-1.5">Cancel</button><button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Save</button></div>
            </form>
          </div>
        </div>
      )}

      <DetailDrawer open={Boolean(detailId)} onClose={() => setDetailId(null)} title={detail?.vehicle.registrationNumber ?? "Vehicle Detail"} subtitle={detail?.vehicle.name}>
        {detail && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-2 rounded-xl border p-3">
              <div><dt className="text-slate-500">Branch</dt><dd className="font-semibold">{detail.vehicle.branchName}</dd></div>
              <div><dt className="text-slate-500">Fuel / EV</dt><dd>{detail.vehicle.isEv ? "Electric (EV)" : detail.vehicle.fuelType}</dd></div>
              <div><dt className="text-slate-500">IMEI</dt><dd className="font-mono">{detail.vehicle.gpsDevice?.imei ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Odometer</dt><dd>{detail.vehicle.odometerKm.toLocaleString()} km</dd></div>
              <div><dt className="text-slate-500">SIM</dt><dd className="font-mono">{detail.vehicle.simResources[0]?.iccid ?? "None"}</dd></div>
              <div><dt className="text-slate-500">Documents</dt><dd>{detail.documents.length}</dd></div>
            </dl>
            <div>
              <h3 className="font-bold">Recent Fuel ({detail.vehicle.fuelRecords.length})</h3>
              <ul className="mt-1 space-y-1 text-[11px]">{detail.vehicle.fuelRecords.map((f) => <li key={f.id}>{f.code} · {f.liters}L · A${f.costAud.toFixed(2)}</li>)}</ul>
            </div>
            <div>
              <h3 className="font-bold">Audit History ({detail.auditLogs.length})</h3>
              <ul className="mt-1 space-y-1 text-[11px]">{detail.auditLogs.map((a) => <li key={a.id}>{a.action} · {a.at.slice(0, 16)}</li>)}</ul>
            </div>
          </div>
        )}
      </DetailDrawer>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={`${archiveTarget?.archivedAt ? "Restore" : "Archive"} ${archiveTarget?.registrationNumber ?? ""}`}
        description="Archived vehicles are preserved with all history and excluded from active dispatch lists."
        confirmLabel={archiveTarget?.archivedAt ? "Restore" : "Archive"}
        onConfirm={toggleArchive}
        onClose={() => setArchiveTarget(null)}
      />
    </AppShell>
  );
}
