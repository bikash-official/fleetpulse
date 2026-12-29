"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import {
  ArrowUpDown,
  Columns3,
  Download,
  ExternalLink,
  FolderKanban,
  Link2,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { VehicleTypeSearchSelect } from "@/components/VehicleTypeSearchSelect";
import { getVehicleTypeEntry } from "@/lib/vehicle-type-registry";
import { TableRowSkeleton } from "@/components/Skeleton";
import { API_BASE_URL, DEFAULT_TENANT_ID, fetchWithAuthRetry, getAuthHeaders } from "@/lib/api";
import { useIsOffline } from "@/lib/connectivity";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  isResellerOrAboveRole,
  subscribeViewAs,
} from "@/lib/roles";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  getViewModeServerSnapshot,
  getViewModeSnapshot,
  subscribeStoredUserRole,
  subscribeViewMode,
} from "@/lib/navigation";

interface GridRow {
  id: string;
  status: string;
  isOnline: boolean;
  isEv: boolean;
  Company: string;
  Branch: string;
  VehicleName: string;
  PlateNumber: string;
  VehicleType?: string | null;
  IMEI: string;
  SIM: string;
  DeviceType: string;
  DistanceCounter: number;
  SpeedDetection: string;
  Timezone: string;
  CreatedDate: string;
  InstallationDate: string | null;
  SensorCount: number;
  ExpiryDate: string | null;
  DocumentStatus: string;
  QRCodeUrl: string;
  TrackerId: string | null;
  TrackerSerial: string | null;
}

interface GridResponse {
  total: number;
  page: number;
  size: number;
  summary: { total: number; online: number; offline: number; expiringDocs: number };
  filters: { companies: string[]; branches: string[]; groups: Array<{ id: string; name: string; color: string }> };
  columns: string[];
  rows: GridRow[];
}

const ALL_COLUMNS: Array<{ key: keyof GridRow; label: string; deviceOnly?: boolean }> = [
  { key: "Company", label: "Company" },
  { key: "Branch", label: "Branch" },
  { key: "VehicleName", label: "Vehicle Name" },
  { key: "PlateNumber", label: "Plate No." },
  { key: "IMEI", label: "IMEI", deviceOnly: true },
  { key: "SIM", label: "SIM", deviceOnly: true },
  { key: "DeviceType", label: "Device Type", deviceOnly: true },
  { key: "DistanceCounter", label: "Distance (km)" },
  { key: "SpeedDetection", label: "Speed Detection", deviceOnly: true },
  { key: "Timezone", label: "Timezone" },
  { key: "CreatedDate", label: "Created Date" },
  { key: "InstallationDate", label: "Install Date", deviceOnly: true },
  { key: "SensorCount", label: "Sensors", deviceOnly: true },
  { key: "ExpiryDate", label: "Doc Expiry" },
  { key: "DocumentStatus", label: "Doc Status" },
  { key: "QRCodeUrl", label: "QR", deviceOnly: true },
  { key: "TrackerId", label: "Tracker ID", deviceOnly: true },
  { key: "TrackerSerial", label: "Tracker Serial", deviceOnly: true },
];

const STATUS_DOT: Record<string, string> = {
  RUNNING: "bg-emerald-500 animate-pulse",
  IDLE: "bg-amber-500",
  STOPPED: "bg-red-500",
  INACTIVE: "bg-slate-400",
  NO_DATA: "bg-slate-300",
};

function csvSafe(v: unknown): string {
  const s = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function VehiclesPage() {
  const role = useSyncExternalStore(subscribeStoredUserRole, getStoredUserRoleSnapshot, getStoredUserRoleServerSnapshot);
  const viewAsCustomer = useSyncExternalStore(subscribeViewAs, getViewAsSnapshot, getViewAsServerSnapshot);
  const viewMode = useSyncExternalStore(subscribeViewMode, getViewModeSnapshot, getViewModeServerSnapshot);
  const effectiveRole = getEffectiveRole(role, viewAsCustomer);
  const isPlatformStaff = Boolean(role) && isResellerOrAboveRole(effectiveRole);
  const isSimple =
    viewMode === "CUSTOMER_SIMPLE" ||
    (!viewMode && Boolean(role) && ["DISPATCHER", "CUSTOMER", "DRIVER"].includes((role ?? "").toUpperCase()));

  const [company, setCompany] = useState("");
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState("");
  const [status, setStatus] = useState("");
  const [deviceType, setDeviceType] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("PlateNumber");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(new Set());
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [qrPreview, setQrPreview] = useState<{ plate: string; url: string } | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [reg, setReg] = useState("");
  const [vName, setVName] = useState("");
  const [newDriverId, setNewDriverId] = useState("");
  const isOffline = useIsOffline();
  const [newGroup, setNewGroup] = useState("");
  const [newVehicleType, setNewVehicleType] = useState<string>("CAR");
  const [notice, setNotice] = useState<string | null>(null);

  const qs = new URLSearchParams({ page: String(page), size: "25", sortBy, sortDir });
  if (company) qs.set("company", company);
  if (branch) qs.set("branch", branch);
  if (group) qs.set("group", group);
  if (status) qs.set("status", status);
  if (deviceType) qs.set("deviceType", deviceType);
  if (search) qs.set("search", search);

  const { data, isLoading, error, mutate } = useSWR<GridResponse>(
    `/api/vehicles/grid?${qs.toString()}`,
    async (p: string) => {
      const res = await fetchWithAuthRetry(p, DEFAULT_TENANT_ID);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const { data: driversList } = useSWR<Array<{ id: string; name: string }>>(
    addOpen ? "/api/drivers-v2" : null,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) return [];
      return res.json();
    },
  );

  const visibleCols = ALL_COLUMNS.filter(
    (c) => (isPlatformStaff || !c.deviceOnly) && (!isSimple || !c.deviceOnly) && !hiddenCols.has(c.key),
  );
  const rows = data?.rows ?? [];
  const startIdx = data && data.total > 0 ? (page - 1) * data.size + 1 : 0;
  const endIdx = data ? Math.min(page * data.size, data.total) : 0;

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortBy(col);
      setSortDir("asc");
    }
  };

  const exportCsv = () => {
    const headers = visibleCols.map((c) => c.label);
    const lines = [headers, ...rows.map((r) => visibleCols.map((c) => r[c.key]))];
    const csv = lines.map((l) => l.map(csvSafe).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-vehicles-grid.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const createVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/vehicles`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        registrationNumber: reg,
        name: vName,
        vehicleType: newVehicleType || "UNKNOWN",
        ...(newGroup ? { vehicleGroup: newGroup } : {}),
        ...(newDriverId ? { driverId: newDriverId } : {}),
      }),
    });
    if (!res.ok) {
      setNotice(`Create failed (HTTP ${res.status})`);
      return;
    }
    setNotice(`Vehicle ${reg.toUpperCase()} (${getVehicleTypeEntry(newVehicleType).label}) created.`);
    setReg("");
    setVName("");
    setNewDriverId("");
    setNewGroup("");
    setNewVehicleType("CAR");
    setAddOpen(false);
    await mutate();
  };

  const bulkArchive = async () => {
    for (const id of selected) {
      await fetch(`${API_BASE_URL}/api/vehicles/${id}/archive`, { method: "POST", headers: getAuthHeaders() });
    }
    setNotice(`Archived ${selected.size} vehicle(s).`);
    setSelected(new Set());
    setBulkDeleteOpen(false);
    await mutate();
  };

  const openQr = async (row: GridRow) => {
    const res = await fetch(`${API_BASE_URL}/api/vehicles/${row.id}/qr`, { method: "POST", headers: getAuthHeaders() });
    if (!res.ok) return;
    const body = (await res.json()) as { qrDataUrl: string };
    setQrPreview({ plate: row.PlateNumber, url: body.qrDataUrl });
  };

  return (
    <AppShell
      title="Vehicle Workspace Grid"
      subtitle={isSimple ? "Read-only fleet directory" : "18-column fleet registry, device links, sensor counts, documents & QR"}
    >
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vehicles" }]}
        title="Vehicles"
        description={isSimple ? "View active vehicles and compliance dates." : "Click any plate to open the 4-tab Vehicle Workspace (General, Profile, Sensors, Document)."}
        actions={
          !isSimple && (
            <div className="flex flex-wrap gap-2">
              <Link href="/vehicle-groups" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100">
                <FolderKanban className="h-3.5 w-3.5" /> Groups
              </Link>
              {isPlatformStaff && (
                <Link href="/pair-device" className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#1D4ED8] bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] hover:bg-blue-100">
                  <Link2 className="h-3.5 w-3.5" /> Add Tracker
                </Link>
              )}
              <button type="button" onClick={() => setAddOpen(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Add Vehicle
              </button>
            </div>
          )
        }
      />

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-900">{notice}</div>}
      {error && !isOffline && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">Unable to load vehicle grid: {error.message}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Vehicles", value: data?.summary.total ?? 0, accent: "#0B1E3B" },
          { label: "Online Trackers", value: data?.summary.online ?? 0, accent: "#22c55e" },
          { label: "Offline Trackers", value: data?.summary.offline ?? 0, accent: "#64748b" },
          { label: "Expiring Docs (30d)", value: data?.summary.expiringDocs ?? 0, accent: "#f59e0b" },
        ]}
      />

      {/* Filter Toolbar */}
      <div className="fp-card flex flex-wrap items-center gap-2 p-3 text-xs">
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          placeholder={isPlatformStaff ? "Search Plate, IMEI, SIM, VIN, Model..." : "Search Plate, Name, Branch..."}
          aria-label="Search vehicle grid"
          className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"
        />
        <select aria-label="Filter by company" value={company} onChange={(e) => { setCompany(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Companies</option>
          {(data?.filters.companies ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Filter by branch" value={branch} onChange={(e) => { setBranch(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Branches</option>
          {(data?.filters.branches ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select aria-label="Filter by group" value={group} onChange={(e) => { setGroup(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Groups</option>
          {(data?.filters.groups ?? []).map((g) => <option key={g.id} value={g.name}>{g.name}</option>)}
        </select>
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Status</option>
          <option value="RUNNING">Running</option>
          <option value="IDLE">Idle</option>
          <option value="STOPPED">Stopped</option>
          <option value="INACTIVE">Inactive</option>
          <option value="NO_DATA">No Data</option>
        </select>
        {!isSimple && (
          <input value={deviceType} onChange={(e) => { setDeviceType(e.target.value); setPage(1); }} placeholder="Device type..." aria-label="Filter by device type" className="w-32 rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        )}
        <div className="relative">
          <button type="button" onClick={() => setColMenuOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold hover:bg-slate-50 cursor-pointer dark:border-[#1E3354]">
            <Columns3 className="h-3.5 w-3.5" /> Columns ({visibleCols.length})
          </button>
          {colMenuOpen && (
            <div className="absolute right-0 top-9 z-30 w-52 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-[#1E3354] dark:bg-[#0B182C]">
              {ALL_COLUMNS.filter((c) => !isSimple || !c.deviceOnly).map((c) => (
                <label key={c.key} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-slate-50 dark:hover:bg-[#10213A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!hiddenCols.has(c.key)}
                    onChange={() =>
                      setHiddenCols((prev) => {
                        const n = new Set(prev);
                        if (n.has(c.key)) n.delete(c.key);
                        else n.add(c.key);
                        return n;
                      })
                    }
                  />
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 18-Column Data Table */}
      <section className="fp-card overflow-hidden">
        <div className="max-h-[580px] min-h-[420px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
              <tr>
                {!isSimple && (
                  <th className="w-9 px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all visible vehicles"
                      checked={rows.length > 0 && rows.every((r) => selected.has(r.id))}
                      onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                    />
                  </th>
                )}
                {visibleCols.map((c) => (
                  <th key={c.key} className="whitespace-nowrap px-3 py-2.5">
                    <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 cursor-pointer hover:text-[#1D4ED8]">
                      {c.label} <ArrowUpDown className="h-3 w-3 opacity-50" />
                    </button>
                  </th>
                ))}
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {isLoading && !data ? (
                <TableRowSkeleton columns={visibleCols.length + 2} rows={8} />
              ) : rows.length === 0 ? (
                <tr><td colSpan={visibleCols.length + 2} className="px-6 py-12 text-center text-slate-500">No vehicles match your current filters.</td></tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.id} className="transition-all hover:bg-blue-50/40 dark:hover:bg-[#10213A]/60">
                    {!isSimple && (
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.PlateNumber}`}
                          checked={selected.has(row.id)}
                          onChange={() =>
                            setSelected((prev) => {
                              const n = new Set(prev);
                              if (n.has(row.id)) n.delete(row.id);
                              else n.add(row.id);
                              return n;
                            })
                          }
                        />
                      </td>
                    )}
                    {visibleCols.map((c) => {
                      const val = row[c.key];
                      if (c.key === "PlateNumber") {
                        return (
                          <td key={c.key} className="whitespace-nowrap px-3 py-2 font-mono font-bold">
                            <Link href={`/vehicles/${row.id}`} className="inline-flex items-center gap-1.5 text-[#0B1E3B] hover:text-[#1D4ED8] dark:text-sky-200">
                              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[row.status] ?? "bg-slate-400"}`} />
                              {row.PlateNumber}
                            </Link>
                          </td>
                        );
                      }
                      if (c.key === "VehicleName") {
                        const entry = getVehicleTypeEntry(row.VehicleType);
                        return (
                          <td key={c.key} className="whitespace-nowrap px-3 py-2">
                            <span className="inline-flex items-center gap-1.5" title={entry.label}>
                              <span className="text-base leading-none" aria-hidden="true">{entry.emoji}</span>
                              <span>{row.VehicleName}</span>
                            </span>
                          </td>
                        );
                      }
                      if (c.key === "DocumentStatus") {
                        const cls =
                          val === "EXPIRED"
                            ? "bg-red-100 text-red-800"
                            : val === "EXPIRING_30D"
                              ? "bg-amber-100 text-amber-800"
                              : val === "VALID"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-slate-100 text-slate-500";
                        return <td key={c.key} className="whitespace-nowrap px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${cls}`}>{String(val)}</span></td>;
                      }
                      if (c.key === "QRCodeUrl") {
                        return (
                          <td key={c.key} className="whitespace-nowrap px-3 py-2">
                            <button type="button" onClick={() => void openQr(row)} aria-label={`QR code for ${row.PlateNumber}`} className="rounded p-1 text-[#0B1E3B] hover:bg-slate-100 dark:text-sky-300 cursor-pointer">
                              <QrCode className="h-4 w-4" />
                            </button>
                          </td>
                        );
                      }
                      if (c.key === "CreatedDate" || c.key === "InstallationDate" || c.key === "ExpiryDate") {
                        return <td key={c.key} className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-500">{val ? String(val).slice(0, 10) : "—"}</td>;
                      }
                      if (c.key === "IMEI" || c.key === "SIM" || c.key === "TrackerId" || c.key === "TrackerSerial") {
                        return <td key={c.key} className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">{val ? String(val).slice(0, 14) : "—"}</td>;
                      }
                      return <td key={c.key} className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-200">{val !== null && val !== undefined && val !== "" ? String(val) : "—"}</td>;
                    })}
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <Link href={`/vehicles/${row.id}`} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-[#0B1E3B] hover:bg-[#0B1E3B] hover:text-white dark:bg-[#10213A] dark:text-sky-200">
                        Open <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Action Toolbar + Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
          <div className="flex flex-wrap items-center gap-2">
            {!isSimple && (
              <>
                <button type="button" onClick={() => setAddOpen(true)} className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-2.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3 w-3" /> Add</button>
                <button type="button" disabled={selected.size === 0} onClick={() => setBulkDeleteOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold text-red-700 disabled:opacity-40 cursor-pointer"><Trash2 className="h-3 w-3" /> Archive ({selected.size})</button>
                {isPlatformStaff && (
                  <Link href="/pair-device" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold dark:border-[#1E3354] dark:bg-[#0B182C]"><Link2 className="h-3 w-3" /> Add Tracker</Link>
                )}
                <Link href="/vehicle-groups" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold dark:border-[#1E3354] dark:bg-[#0B182C]"><FolderKanban className="h-3 w-3" /> Bulk Group</Link>
              </>
            )}
            <button type="button" onClick={() => void mutate()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C]"><RefreshCw className="h-3 w-3" /> Refresh</button>
            <button type="button" onClick={exportCsv} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C]"><Download className="h-3 w-3" /> Export CSV</button>
          </div>
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span>{startIdx}–{endIdx} ({data?.total ?? 0})</span>
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded border px-2 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
            <button type="button" disabled={!data || page * data.size >= data.total} onClick={() => setPage((p) => p + 1)} className="rounded border px-2 py-1 disabled:opacity-40 cursor-pointer">Next</button>
          </div>
        </div>
      </section>

      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" onClick={() => setAddOpen(false)}>
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Add Vehicle</h2><button type="button" aria-label="Close" onClick={() => setAddOpen(false)} className="cursor-pointer"><X className="h-4 w-4" /></button></div>
            <form onSubmit={(e) => void createVehicle(e)} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block font-semibold">Plate <span className="text-red-600">*</span><input required value={reg} onChange={(e) => setReg(e.target.value)} placeholder="e.g. NSW-990" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                <label className="block font-semibold">Name <span className="text-red-600">*</span><input required value={vName} onChange={(e) => setVName(e.target.value)} placeholder="e.g. Delivery Van #12" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
                <label className="block font-semibold">Driver
                  <select value={newDriverId} onChange={(e) => setNewDriverId(e.target.value)} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                    <option value="">Unassigned</option>
                    {(Array.isArray(driversList) ? driversList : []).map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </label>
                <label className="block font-semibold">Group
                  <select value={newGroup} onChange={(e) => setNewGroup(e.target.value)} className="mt-1 w-full rounded-lg border bg-white px-2.5 py-1.5 font-normal dark:border-[#1E3354] dark:bg-[#10213A]">
                    <option value="">No group</option>
                    {(data?.filters.groups ?? []).map((g) => (
                      <option key={g.id} value={g.name}>{g.name}</option>
                    ))}
                  </select>
                </label>
              </div>
              <VehicleTypeSearchSelect value={newVehicleType} onChange={setNewVehicleType} />
              <p className="text-[11px] text-slate-500">GPS hardware is assigned separately by platform administrators.</p>
              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button><button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Create</button></div>
            </form>
          </div>
        </div>
      )}

      {qrPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4" role="dialog" aria-modal="true" onClick={() => setQrPreview(null)}>
          <div className="w-full max-w-xs space-y-3 rounded-2xl border bg-white p-5 text-center shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-mono text-sm font-bold">{qrPreview.plate} · Pairing QR</h2>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrPreview.url} alt={`QR code for ${qrPreview.plate}`} width={192} height={192} className="mx-auto h-48 w-48 rounded-lg border p-2 bg-white" />
            <a href={qrPreview.url} download={`fleetpulse-qr-${qrPreview.plate}.png`} className="block w-full rounded-lg bg-[#0B1E3B] py-2 text-xs font-semibold text-white">Download PNG</a>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Archive ${selected.size} selected vehicle(s)?`}
        description="Vehicles are archived softly (preserving all trips, alerts, and tracking history) and hidden from the active list."
        confirmLabel="Archive Selected"
        destructive
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={() => void bulkArchive()}
      />
    </AppShell>
  );
}
