"use client";

import { useState } from "react";
import { AlertTriangle, Droplets, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { fuelFetchJson, type FuelOptionsRes, type FuelRecordItem } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

export default function RefuellingPage() {
  const optionsRes = useApiResource<FuelOptionsRes>("/api/fuel/options");
  const listRes = useApiResource<{ total: number; records: FuelRecordItem[] }>("/api/fuel/refuelling?page=1&pageSize=25");
  const options = optionsRes.data;
  const { data, isLoading, mutate } = listRes;

  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [fuelType, setFuelType] = useState("DIESEL");
  const [isFullTank, setIsFullTank] = useState(true);
  const [liters, setLiters] = useState("");
  const [unitPrice, setUnitPrice] = useState("1.92");
  const [odometerKm, setOdometerKm] = useState("");
  const [stationName, setStationName] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [dupWarning, setDupWarning] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (allowDuplicate = false) => {
    setBusy(true);
    setStatusMsg(null);
    if (!allowDuplicate) setDupWarning(null);
    try {
      const fd = new FormData();
      fd.set("vehicleId", vehicleId || options?.nonEvVehicles[0]?.id || "");
      if (driverId) fd.set("driverId", driverId);
      fd.set("fuelType", fuelType);
      fd.set("isFullTank", String(isFullTank));
      fd.set("liters", liters);
      fd.set("unitPrice", unitPrice);
      fd.set("costAud", (Number(liters) * Number(unitPrice)).toFixed(2));
      if (odometerKm) fd.set("odometerKm", odometerKm);
      if (stationName) fd.set("stationName", stationName);
      if (allowDuplicate) fd.set("allowDuplicate", "true");
      if (receipt) fd.set("receipt", receipt);

      const res = await fuelFetchJson<{ duplicateDetected?: boolean; warning?: string; record?: FuelRecordItem }>(
        "/api/fuel/refuelling",
        { method: "POST", body: fd },
      );
      if (res.duplicateDetected) {
        setDupWarning(res.warning ?? "Potential duplicate refuelling detected.");
        return;
      }
      setStatusMsg(`Refuelling recorded (${res.record?.code ?? "saved"})!`);
      setDupWarning(null);
      setLiters("");
      setReceipt(null);
      await mutate();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save refuelling.");
    } finally {
      setBusy(false);
    }
  };

  const totalPreview = Number(liters || 0) * Number(unitPrice || 0);

  return (
    <AppShell title="Refuelling" subtitle="Record full or partial tank fills with receipt upload & duplicate detection">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Refuelling" },
        ]}
        title="Refuelling"
        description="Log full/partial tank refuelling events, upload station receipts (JPG/PNG/WebP/PDF), and automatically flag potential duplicates within 10 minutes."
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />
      <ResourceStatusBanner resources={[optionsRes, listRes]} />

      <section className="fp-card p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Droplets className="h-4 w-4 text-[#1D4ED8]" /> New Refuelling Entry
        </div>

        {dupWarning && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" /> {dupWarning}
            </span>
            <button
              type="button"
              onClick={() => submit(true)}
              className="rounded-lg bg-amber-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
            >
              Save Anyway
            </button>
          </div>
        )}

        {statusMsg && (
          <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            {statusMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
          className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4"
        >
          <label className="block">Vehicle *
            <select required value={vehicleId || options?.nonEvVehicles[0]?.id || ""} onChange={(e) => setVehicleId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
              {(options?.nonEvVehicles.slice(0, 80) ?? []).map((v) => <option key={v.id} value={v.id}>{v.registrationNumber} — {v.name}</option>)}
            </select>
          </label>
          <label className="block">Driver
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="">Unassigned</option>
              {(options?.drivers ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label className="block">Fuel Type
            <select value={fuelType} onChange={(e) => setFuelType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
              {(options?.fuelTypes ?? ["DIESEL", "PETROL_95"]).map((ft) => <option key={ft} value={ft}>{ft}</option>)}
            </select>
          </label>
          <label className="block">Tank Fill Mode
            <select value={isFullTank ? "full" : "partial"} onChange={(e) => setIsFullTank(e.target.value === "full")} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
              <option value="full">Full Tank</option>
              <option value="partial">Partial Tank</option>
            </select>
          </label>
          <label className="block">Quantity (L) *
            <input required type="number" step="0.01" min="0.1" value={liters} onChange={(e) => setLiters(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <label className="block">Unit Price (A$/L) *
            <input required type="number" step="0.001" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <label className="block">Odometer (km)
            <input type="number" min="0" value={odometerKm} onChange={(e) => setOdometerKm(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <label className="block">Station
            <input value={stationName} onChange={(e) => setStationName(e.target.value)} placeholder="Ampol Eastern Creek" className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
          </label>
          <label className="block sm:col-span-2">Receipt Attachment (max 5 MB)
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 dark:border-[#1E3354]">
              <Upload className="h-4 w-4 text-slate-400" />
              <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} className="text-[11px]" />
            </div>
          </label>
          <div className="flex items-end justify-between sm:col-span-2">
            <div>
              <span className="text-slate-500">Computed Total</span>
              <div className="text-xl font-bold tabular-nums">A${totalPreview.toFixed(2)}</div>
            </div>
            <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer">
              {busy ? "Recording..." : "Save Refuelling"}
            </button>
          </div>
        </form>
      </section>

      <DataTable
        title="Refuelling History"
        loading={isLoading}
        error={listRes.errorMessage}
        onRetry={() => void listRes.retry()}
        total={data?.total}
        rows={data?.records ?? []}
        columns={[
          { key: "code", header: "Code", render: (r) => <span className="font-mono text-[11px]">{r.code}</span> },
          { key: "at", header: "Date", render: (r) => r.at.slice(0, 16).replace("T", " ") },
          { key: "vehicle", header: "Vehicle", render: (r) => <span className="font-semibold">{r.vehicle.registrationNumber}</span> },
          { key: "tank", header: "Mode", render: (r) => (r.isFullTank ? "FULL" : "PARTIAL") },
          { key: "liters", header: "Litres", align: "right", render: (r) => r.liters },
          { key: "costAud", header: "Total (A$)", align: "right", render: (r) => `A$${r.costAud.toFixed(2)}` },
          { key: "station", header: "Station", render: (r) => r.stationName ?? "—" },
          { key: "receipt", header: "Receipt", render: (r) => (r.receiptUrl ? <span className="text-emerald-700 font-semibold">Attached</span> : "—") },
        ]}
      />
    </AppShell>
  );
}
