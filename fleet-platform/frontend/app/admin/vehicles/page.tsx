"use client";

import { useState } from "react";
import useSWR from "swr";
import { Building2, Pencil, Plus, QrCode, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HierarchyManagerModal } from "@/components/admin/HierarchyManagerModal";
import { VehicleEditorModal } from "@/components/admin/VehicleEditorModal";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { adminFetchJson } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { formatAuDate } from "@/lib/au-locale";

interface EnterpriseVehicleRow {
  id: string;
  companyId: string;
  companyName: string;
  resellerId: string | null;
  resellerName: string | null;
  branchId: string | null;
  branchName: string;
  vehicleName: string;
  plateNumber: string;
  vehicleCategory: string | null;
  vehicleType: string | null;
  status: string;
  imeiMasked: string | null;
  simNumber: string | null;
  deviceType: string | null;
  protocol: string | null;
  serverHost: string | null;
  serverPort: number | null;
  distanceCounterKm: number;
  speedDetectionSource: string;
  deviceTimezone: string;
  createdAt: string;
  installationDate: string | null;
  expiryDate: string | null;
  sensorCount: number;
  isOnline: boolean;
}

interface ResellerOpt { id: string; name: string }
interface CompanyOpt { id: string; name: string; resellerId: string | null }
interface BranchOpt { id: string; tenantId: string; name: string }

export default function AdminVehiclesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [resellerId, setResellerId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [page, setPage] = useState(1);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [hierarchyOpen, setHierarchyOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
  if (search.trim()) qs.set("search", search.trim());
  if (status) qs.set("status", status);
  if (resellerId) qs.set("resellerId", resellerId);
  if (companyId) qs.set("companyId", companyId);
  if (branchId) qs.set("branchId", branchId);

  const { data, isLoading, error, mutate } = useSWR<{ total: number; vehicles: EnterpriseVehicleRow[] }>(
    `/api/admin/enterprise-vehicles?${qs.toString()}`,
    (p: string) => adminFetchJson<{ total: number; vehicles: EnterpriseVehicleRow[] }>(p),
  );
  const { data: resellers = [] } = useSWR<ResellerOpt[]>(
    "/api/admin/resellers",
    (p: string) => adminFetchJson<ResellerOpt[]>(p),
  );
  const { data: compData } = useSWR<{ companies: CompanyOpt[] }>(
    `/api/admin/companies${resellerId ? `?resellerId=${encodeURIComponent(resellerId)}` : ""}`,
    (p: string) => adminFetchJson<{ companies: CompanyOpt[] }>(p),
  );
  const { data: branchData } = useSWR<{ branches: BranchOpt[] }>(
    companyId ? `/api/admin/branches?companyId=${encodeURIComponent(companyId)}` : null,
    (p: string) => adminFetchJson<{ branches: BranchOpt[] }>(p),
  );

  const downloadQr = async (row: EnterpriseVehicleRow) => {
    try {
      const res = await fetchWithAuthRetry(
        `/api/admin/vehicles/${encodeURIComponent(row.id)}/qr`,
        DEFAULT_TENANT_ID,
      );
      if (!res.ok) throw new Error(`QR download failed (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fleetpulse-${row.plateNumber.replace(/[^A-Za-z0-9-_]/g, "_")}-qr.png`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (e) {
      setFeedback({ kind: "err", text: e instanceof Error ? e.message : "Failed to download QR code." });
    }
  };

  return (
    <AppShell title="Back Office · Vehicle & Device Management" subtitle="Enterprise hierarchy, telemetry auto-fill, sensor matrix & QR provisioning (Australia/Sydney)">
      <PageHeader
        breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Vehicles" }]}
        title="Vehicle & Device Management"
        badge={`${data?.total ?? 0} Vehicles`}
        description="Reseller → Company → Branch hierarchy with auto-filled GPS server configs and persistent sensor matrices."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHierarchyOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
            >
              <Building2 className="h-3.5 w-3.5" /> Hierarchy
            </button>
            <button
              type="button"
              onClick={() => { setEditingVehicleId(null); setEditorOpen(true); }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Add Vehicle &amp; Device
            </button>
            <button
              type="button"
              onClick={() => void mutate()}
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer dark:border-[#1E3354]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {feedback && (
        <div
          role={feedback.kind === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-2 text-xs font-medium ${
            feedback.kind === "err"
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"
              : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Cascading hierarchy filters */}
      <div className="flex flex-wrap gap-2 text-xs">
        <input
          aria-label="Search vehicles"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search plate, name, company, IMEI..."
          className="w-60 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        />
        <select
          aria-label="Filter by reseller"
          value={resellerId}
          onChange={(e) => { setResellerId(e.target.value); setCompanyId(""); setBranchId(""); setPage(1); }}
          className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        >
          <option value="">All Resellers</option>
          {resellers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select
          aria-label="Filter by company"
          value={companyId}
          onChange={(e) => { setCompanyId(e.target.value); setBranchId(""); setPage(1); }}
          className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        >
          <option value="">All Companies</option>
          {(compData?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select
          aria-label="Filter by branch"
          value={branchId}
          onChange={(e) => { setBranchId(e.target.value); setPage(1); }}
          disabled={!companyId}
          className="rounded-lg border px-2.5 py-1.5 disabled:opacity-50 dark:border-[#1E3354] dark:bg-[#10213A]"
        >
          <option value="">All Branches</option>
          {(branchData?.branches ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select
          aria-label="Filter vehicles by status"
          value={status}
          onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        >
          <option value="">All Status</option>
          <option value="RUNNING">Running</option>
          <option value="IDLE">Idle</option>
          <option value="STOPPED">Stopped</option>
          <option value="INACTIVE">Inactive</option>
          <option value="NO_DATA">No Data</option>
        </select>
      </div>

      <DataTable
        title="Enterprise Vehicle & Device Registry"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => void mutate()}
        rows={data?.vehicles ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          { key: "company", header: "Company", render: (v) => <span className="font-medium">{v.companyName}</span> },
          { key: "branch", header: "Branch", render: (v) => v.branchName },
          { key: "name", header: "Vehicle Name", render: (v) => <span className="font-semibold">{v.vehicleName}</span> },
          { key: "plate", header: "Plate", render: (v) => <span className="font-mono font-bold">{v.plateNumber}</span> },
          { key: "imei", header: "IMEI", render: (v) => <span className="font-mono text-[10.5px]">{v.imeiMasked ?? "—"}</span> },
          { key: "sim", header: "SIM", render: (v) => <span className="font-mono text-[10.5px]">{v.simNumber ?? "—"}</span> },
          { key: "dev", header: "Device Type", render: (v) => v.deviceType ? <div><div className="text-[11px] font-semibold">{v.deviceType}</div><div className="font-mono text-[10px] text-slate-500">{v.protocol}{v.serverPort ? `:${v.serverPort}` : ""}</div></div> : "Unassigned" },
          { key: "dist", header: "Distance Counter", align: "right", render: (v) => `${v.distanceCounterKm.toFixed(1)} km` },
          { key: "spd", header: "Speed Detection", render: (v) => <span className="text-[10.5px]">{v.speedDetectionSource === "FROM_SERVER" ? "Server" : "Device"}</span> },
          { key: "tz", header: "Timezone", render: (v) => <span className="text-[10.5px]">{v.deviceTimezone}</span> },
          { key: "created", header: "Created Date", render: (v) => <span className="whitespace-nowrap text-[10.5px]">{formatAuDate(v.createdAt)}</span> },
          { key: "inst", header: "Install Date", render: (v) => <span className="whitespace-nowrap text-[10.5px]">{formatAuDate(v.installationDate)}</span> },
          { key: "sensors", header: "Sensors", align: "right", render: (v) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold dark:bg-[#10213A]">{v.sensorCount}</span> },
          { key: "exp", header: "Expiry Date", render: (v) => <span className="whitespace-nowrap text-[10.5px]">{formatAuDate(v.expiryDate)}</span> },
          {
            key: "act",
            header: "Actions",
            align: "right",
            render: (v) => (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  title="Edit Vehicle & Sensors"
                  onClick={() => { setEditingVehicleId(v.id); setEditorOpen(true); }}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[10px] font-semibold cursor-pointer hover:bg-slate-50 dark:border-[#1E3354]"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  title="Download QR Code PNG"
                  aria-label={`Download QR for ${v.plateNumber}`}
                  onClick={() => void downloadQr(v)}
                  className="inline-flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-900 cursor-pointer hover:bg-blue-100"
                >
                  <QrCode className="h-3 w-3" /> QR
                </button>
              </div>
            ),
          },
        ]}
      />

      <VehicleEditorModal
        open={editorOpen}
        vehicleId={editingVehicleId}
        onClose={() => setEditorOpen(false)}
        onSaved={(msg) => {
          setFeedback({ kind: "ok", text: msg });
          void mutate();
        }}
      />
      <HierarchyManagerModal
        open={hierarchyOpen}
        onClose={() => setHierarchyOpen(false)}
        onUpdated={(msg) => {
          setFeedback({ kind: "ok", text: msg });
          void mutate();
        }}
      />
    </AppShell>
  );
}
