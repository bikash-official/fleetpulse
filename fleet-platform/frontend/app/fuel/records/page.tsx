"use client";

import { useState } from "react";
import useSWR from "swr";
import { Ban, Download, Eye, Pencil, Plus, RefreshCw, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/ui/DataTable";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import {
  downloadFuelExport,
  fuelFetchJson,
  type FuelOptionsRes,
  type FuelRecordItem,
} from "@/lib/fuel-api";

interface RecordsRes {
  page: number;
  pageSize: number;
  total: number;
  summary: { count: number; totalLiters: number; totalCostAud: number; avgUnitPrice: number | null };
  records: FuelRecordItem[];
}

interface RecordDetailRes {
  record: FuelRecordItem & {
    adjustments: Array<{ id: string; code: string; delta: number; status: string; reason: string; createdAt: string }>;
  };
  auditHistory: Array<{ id: string; action: string; userEmail: string | null; at: string; meta: unknown }>;
}

export default function FuelRecordsPage() {
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [includeVoided, setIncludeVoided] = useState("false");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FuelRecordItem | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<FuelRecordItem | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fVehicle, setFVehicle] = useState("");
  const [fDriver, setFDriver] = useState("");
  const [fType, setFType] = useState("REFILL");
  const [fFuelType, setFFuelType] = useState("DIESEL");
  const [fLiters, setFLiters] = useState("");
  const [fUnitPrice, setFUnitPrice] = useState("");
  const [fCost, setFCost] = useState("");
  const [fOdo, setFOdo] = useState("");
  const [fStation, setFStation] = useState("");
  const [fPayment, setFPayment] = useState("FUEL_CARD");
  const [fNotes, setFNotes] = useState("");

  const qs = new URLSearchParams({ page: String(page), pageSize: "20", includeVoided });
  if (search) qs.set("search", search);
  if (from) qs.set("from", from);
  if (to) qs.set("to", to);
  if (vehicleId) qs.set("vehicleId", vehicleId);
  if (driverId) qs.set("driverId", driverId);
  if (fuelType) qs.set("fuelType", fuelType);

  const { data, isLoading, error, mutate } = useSWR<RecordsRes>(
    `/api/fuel/records?${qs.toString()}`,
    (p: string) => fuelFetchJson<RecordsRes>(p),
  );
  const { data: options } = useSWR<FuelOptionsRes>(
    "/api/fuel/options",
    (p: string) => fuelFetchJson<FuelOptionsRes>(p),
  );
  const { data: detail } = useSWR<RecordDetailRes>(
    detailId ? `/api/fuel/records/${detailId}` : null,
    (p: string) => fuelFetchJson<RecordDetailRes>(p),
  );

  const openAdd = () => {
    setEditing(null);
    setFVehicle(options?.nonEvVehicles[0]?.id ?? "");
    setFDriver("");
    setFType("REFILL");
    setFFuelType("DIESEL");
    setFLiters("");
    setFUnitPrice("1.95");
    setFCost("");
    setFOdo("");
    setFStation("");
    setFPayment("FUEL_CARD");
    setFNotes("");
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (r: FuelRecordItem) => {
    setEditing(r);
    setFVehicle(r.vehicleId);
    setFDriver(r.driverId ?? "");
    setFType(r.type);
    setFFuelType(r.fuelType);
    setFLiters(String(r.liters));
    setFUnitPrice(r.unitPrice != null ? String(r.unitPrice) : "");
    setFCost(String(r.costAud));
    setFOdo(r.odometerKm != null ? String(r.odometerKm) : "");
    setFStation(r.stationName ?? "");
    setFPayment(r.paymentMethod ?? "FUEL_CARD");
    setFNotes(r.notes ?? "");
    setFormError(null);
    setFormOpen(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setNotice(null);
    try {
      const payload = {
        ...(editing ? {} : { vehicleId: fVehicle }),
        driverId: fDriver || null,
        type: fType,
        fuelType: fFuelType,
        liters: Number(fLiters),
        unitPrice: fUnitPrice ? Number(fUnitPrice) : undefined,
        costAud: fCost ? Number(fCost) : undefined,
        odometerKm: fOdo ? Number(fOdo) : null,
        stationName: fStation || null,
        paymentMethod: fPayment || null,
        notes: fNotes || null,
        source: "MANUAL",
      };
      const path = editing ? `/api/fuel/records/${editing.id}` : "/api/fuel/records";
      const res = await fuelFetchJson<{ duplicateDetected?: boolean; warning?: string }>(path, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.duplicateDetected) {
        setFormError(res.warning ?? "Duplicate record detected.");
        return;
      }
      setNotice(editing ? `Updated ${editing.code} (logged to AuditLog).` : "Fuel record created and logged to AuditLog.");
      setFormOpen(false);
      await mutate();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save fuel record.");
    } finally {
      setSaving(false);
    }
  };

  const handleVoid = async (reason?: string) => {
    if (!voidTarget || !reason) return;
    setSaving(true);
    try {
      await fuelFetchJson(`/api/fuel/records/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      setNotice(`Voided ${voidTarget.code} — preserved with audit history.`);
      setVoidTarget(null);
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to void record.");
    } finally {
      setSaving(false);
    }
  };

  const columns: DataTableColumn<FuelRecordItem>[] = [
    { key: "code", header: "Record ID", render: (r) => <span className="font-mono text-[11px]">{r.code}</span> },
    { key: "vehicle", header: "Vehicle", render: (r) => <span className="font-semibold">{r.vehicle.registrationNumber}</span> },
    { key: "driver", header: "Driver", render: (r) => r.driver?.name ?? "—" },
    { key: "at", header: "Date", render: (r) => <span className="font-mono text-[11px] text-slate-500">{r.at.slice(0, 16).replace("T", " ")}</span> },
    { key: "fuelType", header: "Fuel Type", render: (r) => r.fuelType },
    { key: "liters", header: "Qty (L)", align: "right", render: (r) => <span className="tabular-nums">{r.liters}</span> },
    { key: "unitPrice", header: "Unit (A$)", align: "right", render: (r) => <span className="tabular-nums">{r.unitPrice != null ? `A$${r.unitPrice.toFixed(3)}` : "—"}</span> },
    { key: "costAud", header: "Total (A$)", align: "right", render: (r) => <span className="font-semibold tabular-nums">A${r.costAud.toFixed(2)}</span> },
    { key: "odo", header: "Odometer", align: "right", render: (r) => <span className="tabular-nums">{r.odometerKm != null ? `${r.odometerKm.toLocaleString()} km` : "—"}</span> },
    { key: "source", header: "Source", render: (r) => r.source },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <span
          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            r.voidedAt ? "bg-slate-200 text-slate-700" : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {r.voidedAt ? "VOIDED" : "ACTIVE"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button type="button" title="View details & audit" aria-label={`View ${r.code}`} onClick={() => setDetailId(r.id)} className="rounded p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"><Eye className="h-3.5 w-3.5" /></button>
          {!r.voidedAt && (
            <>
              <button type="button" title="Edit record" aria-label={`Edit ${r.code}`} onClick={() => openEdit(r)} className="rounded p-1 text-[#1D4ED8] hover:bg-blue-50 cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
              <button type="button" title="Void record" aria-label={`Void ${r.code}`} onClick={() => setVoidTarget(r)} className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer"><Ban className="h-3.5 w-3.5" /></button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <AppShell title="Fuel Records" subtitle="Full auditable ledger — create, edit, void, inspect audit trail & export">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Records" },
        ]}
        title="Fuel Records"
        description="Search, filter, create, edit, void, and export tenant fuel transactions with immutable audit history."
        actions={
          <>
            <button type="button" onClick={() => downloadFuelExport("transactions", "csv", { from, to, vehicleId })} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button type="button" onClick={() => downloadFuelExport("transactions", "xlsx", { from, to, vehicleId })} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer">
              XLSX
            </button>
            <button type="button" onClick={() => downloadFuelExport("transactions", "pdf", { from, to, vehicleId })} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer">
              PDF
            </button>
            <button type="button" onClick={() => mutate()} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A] cursor-pointer" aria-label="Refresh">
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={openAdd} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
              <Plus className="h-3.5 w-3.5" /> Add Fuel Record
            </button>
          </>
        }
      />

      <SubmoduleTabs items={FUEL_SUBMODULES} />

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Records", value: data?.summary.count ?? 0, accent: "#0B1E3B" },
          { label: "Total Quantity", value: `${(data?.summary.totalLiters ?? 0).toLocaleString()} L`, accent: "#1D4ED8" },
          { label: "Total Expenditure", value: `A$${(data?.summary.totalCostAud ?? 0).toLocaleString()}`, accent: "#10B981" },
          { label: "Average Unit Cost", value: data?.summary.avgUnitPrice != null ? `A$${data.summary.avgUnitPrice.toFixed(3)}/L` : "—", accent: "#f59e0b" },
        ]}
      />

      <FilterToolbar
        search={search}
        onSearchChange={(v) => { setSearch(v); setPage(1); }}
        searchPlaceholder="Code, plate, driver, station..."
        fromDate={from}
        toDate={to}
        onFromDateChange={(v) => { setFrom(v); setPage(1); }}
        onToDateChange={(v) => { setTo(v); setPage(1); }}
        selects={[
          {
            id: "vehicle",
            label: "Vehicle",
            value: vehicleId,
            onChange: (v) => { setVehicleId(v); setPage(1); },
            options: [{ value: "", label: "All vehicles" }, ...(options?.nonEvVehicles.slice(0, 60).map((v) => ({ value: v.id, label: v.registrationNumber })) ?? [])],
          },
          {
            id: "driver",
            label: "Driver",
            value: driverId,
            onChange: (v) => { setDriverId(v); setPage(1); },
            options: [{ value: "", label: "All drivers" }, ...(options?.drivers.map((d) => ({ value: d.id, label: d.name })) ?? [])],
          },
          {
            id: "fuelType",
            label: "Fuel Type",
            value: fuelType,
            onChange: (v) => { setFuelType(v); setPage(1); },
            options: [{ value: "", label: "All types" }, ...(options?.fuelTypes.map((ft) => ({ value: ft, label: ft })) ?? [])],
          },
          {
            id: "voided",
            label: "Status",
            value: includeVoided,
            onChange: (v) => { setIncludeVoided(v); setPage(1); },
            options: [{ value: "false", label: "Active only" }, { value: "true", label: "Include voided" }],
          },
        ]}
        onReset={() => {
          setSearch(""); setFrom(""); setTo(""); setVehicleId(""); setDriverId(""); setFuelType(""); setIncludeVoided("false"); setPage(1);
        }}
      />

      <DataTable
        title="Fuel Ledger"
        columns={columns}
        rows={data?.records ?? []}
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        page={page}
        pageSize={20}
        total={data?.total}
        onPageChange={setPage}
        emptyActionLabel="Add Fuel Record"
        onEmptyAction={openAdd}
      />

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" onClick={() => setFormOpen(false)}>
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">{editing ? `Edit ${editing.code}` : "Add Fuel Record"}</h2>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            {formError && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{formError}</p>}
            <form onSubmit={submitForm} className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              {!editing && (
                <label className="block">Vehicle *
                  <select required value={fVehicle} onChange={(e) => setFVehicle(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                    {(options?.nonEvVehicles.slice(0, 80) ?? []).map((v) => <option key={v.id} value={v.id}>{v.registrationNumber} — {v.name}</option>)}
                  </select>
                </label>
              )}
              <label className="block">Driver
                <select value={fDriver} onChange={(e) => setFDriver(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="">Unassigned</option>
                  {(options?.drivers ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
              </label>
              <label className="block">Record Type *
                <select value={fType} onChange={(e) => setFType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <option value="REFILL">REFILL</option>
                  <option value="CONSUMPTION">CONSUMPTION</option>
                </select>
              </label>
              <label className="block">Fuel Type *
                <select value={fFuelType} onChange={(e) => setFFuelType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  {(options?.fuelTypes ?? ["DIESEL", "PETROL_95"]).map((ft) => <option key={ft} value={ft}>{ft}</option>)}
                </select>
              </label>
              <label className="block">Quantity (L) *
                <input required type="number" step="0.01" min="0.01" value={fLiters} onChange={(e) => setFLiters(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block">Unit Price (A$/L)
                <input type="number" step="0.001" min="0" value={fUnitPrice} onChange={(e) => setFUnitPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block">Total Amount (A$)
                <input type="number" step="0.01" min="0" value={fCost} onChange={(e) => setFCost(e.target.value)} placeholder="Auto from qty × unit" className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block">Odometer (km)
                <input type="number" min="0" value={fOdo} onChange={(e) => setFOdo(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block">Fuel Station
                <input value={fStation} onChange={(e) => setFStation(e.target.value)} placeholder="BP Botany Road" className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <label className="block">Payment Method
                <select value={fPayment} onChange={(e) => setFPayment(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  {(options?.paymentMethods ?? ["FUEL_CARD", "CASH"]).map((pm) => <option key={pm} value={pm}>{pm}</option>)}
                </select>
              </label>
              <label className="block sm:col-span-2">Notes
                <textarea rows={2} value={fNotes} onChange={(e) => setFNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <div className="flex justify-end gap-2 sm:col-span-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border px-3.5 py-1.5 cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">{saving ? "Saving..." : "Save Record"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <DetailDrawer
        open={Boolean(detailId)}
        onClose={() => setDetailId(null)}
        title={detail?.record.code ?? "Fuel Record Detail"}
        subtitle={detail ? `${detail.record.vehicle.registrationNumber} · ${detail.record.at.slice(0, 16).replace("T", " ")}` : "Loading..."}
      >
        {detail && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-3 dark:border-[#1E3354]">
              <div><dt className="text-slate-500">Quantity</dt><dd className="font-semibold tabular-nums">{detail.record.liters} {detail.record.unit}</dd></div>
              <div><dt className="text-slate-500">Total Cost</dt><dd className="font-semibold tabular-nums">A${detail.record.costAud.toFixed(2)}</dd></div>
              <div><dt className="text-slate-500">Fuel Type</dt><dd>{detail.record.fuelType}</dd></div>
              <div><dt className="text-slate-500">Payment</dt><dd>{detail.record.paymentMethod ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Created By</dt><dd>{detail.record.createdBy ?? "—"}</dd></div>
              <div><dt className="text-slate-500">Updated By</dt><dd>{detail.record.updatedBy ?? "—"}</dd></div>
              <div className="col-span-2"><dt className="text-slate-500">Notes</dt><dd>{detail.record.notes ?? "—"}</dd></div>
              {detail.record.voidedAt && (
                <div className="col-span-2 rounded bg-red-50 p-2 text-red-700">
                  Voided at {detail.record.voidedAt.slice(0, 16)} by {detail.record.voidedBy}: {detail.record.voidReason}
                </div>
              )}
            </dl>

            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">Audit History ({detail.auditHistory.length})</h3>
              <ul className="mt-2 space-y-2">
                {detail.auditHistory.map((a) => (
                  <li key={a.id} className="rounded-lg border border-slate-200 p-2.5 text-[11px] dark:border-[#1E3354]">
                    <div className="font-semibold">{a.action}</div>
                    <div className="text-slate-500">{a.userEmail ?? "system"} · {a.at.slice(0, 19).replace("T", " ")}</div>
                  </li>
                ))}
                {detail.auditHistory.length === 0 && <li className="text-slate-400">No audit entries logged yet.</li>}
              </ul>
            </div>
          </div>
        )}
      </DetailDrawer>

      <ConfirmDialog
        open={Boolean(voidTarget)}
        title={`Void Fuel Record ${voidTarget?.code ?? ""}`}
        description="Voiding preserves the original transaction in the database for compliance and removes it from active expenditure totals."
        confirmLabel="Void Record"
        destructive
        requireReason
        busy={saving}
        onConfirm={handleVoid}
        onClose={() => setVoidTarget(null)}
      />
    </AppShell>
  );
}
