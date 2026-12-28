"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Download, FileDown, Plus, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";

interface DeviceRow {
  id: string;
  imei: string;
  serialNumber: string | null;
  protocol: string;
  model: string;
  defaultPort: number;
  status: string;
  lastCommunicationAt: string | null;
  vehicle: { id: string; registrationNumber: string; name: string } | null;
  sim: { id: string; iccid: string; carrier: string } | null;
}

export default function DevicesInventoryPage() {
  const [status, setStatus] = useState("");
  const [carrier, setCarrier] = useState("");
  const [search, setSearch] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("imei,model,serialNumber\n352093089999001,FMB920,SN-BULK-01");
  const [msg, setMsg] = useState<string | null>(null);

  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  if (carrier) qs.set("carrier", carrier);
  if (search) qs.set("search", search);

  const { data = [], isLoading, error, mutate } = useSWR<DeviceRow[]>(
    `/api/onboarding/devices?${qs.toString()}`,
    fuelFetchJson,
  );

  const downloadCard = async (id: string, imei: string) => {
    const res = await fetch(`${API_BASE_URL}/api/onboarding/devices/${id}/config-card`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleetpulse-install-card-${imei}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportCsv = async () => {
    const res = await fetch(`${API_BASE_URL}/api/onboarding/devices/export`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-devices.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitBulk = async () => {
    const lines = bulkText.trim().split(/\r?\n/).slice(1).filter(Boolean);
    const rows = lines.map((l) => {
      const [imei, model, serialNumber] = l.split(",").map((s) => s?.trim());
      return { imei, model, serialNumber };
    });
    const res = await fuelFetchJson<{ created: number; skipped: number }>("/api/onboarding/devices/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rows }),
    });
    setMsg(`Imported ${res.created} devices (${res.skipped} skipped duplicates).`);
    setBulkOpen(false);
    await mutate();
  };

  const online = data.filter((d) => d.status === "ONLINE").length;
  const offline = data.filter((d) => d.status === "OFFLINE").length;
  const inactive = data.filter((d) => d.status === "INACTIVE").length;

  return (
    <AppShell title="GPS Device Inventory" subtitle="Hardware registry, SIM bindings, QR install cards & bulk import">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Devices" }]}
        title="GPS Device Inventory"
        description="Filter hardware across model, carrier, and status; export CSV or launch the guided onboarding wizard."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setBulkOpen(true)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"><Upload className="h-3.5 w-3.5" /> Bulk CSV</button>
            <button type="button" onClick={() => void exportCsv()} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer"><Download className="h-3.5 w-3.5" /> Export CSV</button>
            <Link href="/onboarding" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5" /> Add Device</Link>
          </div>
        }
      />

      {msg && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900">{msg}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Devices Shown", value: data.length, accent: "#0B1E3B" },
          { label: "Online", value: online, accent: "#22c55e" },
          { label: "Offline", value: offline, accent: "#64748b" },
          { label: "Inactive", value: inactive, accent: "#f59e0b" },
        ]}
      />

      <div className="flex flex-wrap gap-2 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search IMEI, serial, model..." className="w-60 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Status</option>
          <option value="ONLINE">Online</option>
          <option value="OFFLINE">Offline</option>
          <option value="INACTIVE">Inactive</option>
          <option value="FAULTY">Faulty</option>
        </select>
        <select value={carrier} onChange={(e) => setCarrier(e.target.value)} className="rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Carriers</option>
          <option value="Telstra IoT">Telstra IoT</option>
          <option value="Optus IoT">Optus IoT</option>
          <option value="Vodafone IoT">Vodafone IoT</option>
          <option value="1NCE">1NCE</option>
        </select>
      </div>

      <DataTable
        title="GPS Devices"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data}
        columns={[
          { key: "imei", header: "IMEI", render: (r) => <span className="inline-flex items-center gap-1.5 font-mono font-semibold">{r.imei}<PrivacyLockBadge /></span> },
          { key: "model", header: "Model", render: (r) => r.model },
          { key: "sim", header: "SIM ICCID", render: (r) => <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">{r.sim ? <>{r.sim.iccid} ({r.sim.carrier})<PrivacyLockBadge /></> : "—"}</span> },
          { key: "veh", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "Unassigned" },
          {
            key: "st",
            header: "Status",
            render: (r) => (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                r.status === "ONLINE" ? "bg-emerald-50 text-emerald-700" : r.status === "FAULTY" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"
              }`}>{r.status}</span>
            ),
          },
          { key: "last", header: "Last Seen", render: (r) => <span className="font-mono text-[11px] text-slate-500">{r.lastCommunicationAt ? r.lastCommunicationAt.slice(0, 16).replace("T", " ") : "Never"}</span> },
          {
            key: "act",
            header: "Actions",
            align: "right",
            render: (r) => (
              <button type="button" onClick={() => void downloadCard(r.id, r.imei)} className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2 py-1 text-[10px] font-bold text-white cursor-pointer">
                <FileDown className="h-3 w-3" /> QR PDF
              </button>
            ),
          },
        ]}
      />

      {bulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-xl dark:bg-[#0F1E35]">
            <h2 className="text-sm font-bold">Bulk CSV Device Import</h2>
            <textarea rows={6} value={bulkText} onChange={(e) => setBulkText(e.target.value)} className="w-full rounded-lg border p-2 font-mono text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBulkOpen(false)} className="rounded-lg border px-3 py-1.5 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={() => void submitBulk()} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-xs font-semibold text-white cursor-pointer">Import Rows</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
