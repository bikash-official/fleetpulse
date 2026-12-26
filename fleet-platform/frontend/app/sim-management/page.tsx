"use client";

import { useState } from "react";
import useSWR from "swr";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  Download,
  PauseCircle,
  PlayCircle,
  Plus,
  Radio,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { fuelFetchJson } from "@/lib/fuel-api";

interface SimCardRow {
  id: string;
  iccid: string;
  imsi: string | null;
  phoneNumber: string | null;
  carrier: string;
  apn: string;
  dataLimitMb: number;
  dataPlanMb: number;
  dataUsedMb: number;
  usagePct: number;
  over80Alert: boolean;
  expiresAt: string | null;
  expiresInDays: number | null;
  expiryAlert30d: boolean;
  status: string;
  notes: string | null;
  assignedToDevice: { id: string; imei: string; model: string | null; isOnline: boolean } | null;
  assignedToVehicle: { id: string; registrationNumber: string; name: string } | null;
}

interface SimListResponse {
  total: number;
  summary: { active: number; suspended: number; over80Alerts: number; expiring30d: number };
  items: SimCardRow[];
}

interface CarrierRow {
  id: string;
  code: string;
  name: string;
  country: string;
  apiMode: string;
  supportedTechnologies: string[] | null;
  apnDefaults: { apn?: string; username?: string; password?: string } | null;
  contactEmail: string | null;
  website: string | null;
}

interface SimUsageResponse {
  sim: SimCardRow;
  usage: Array<{ id: string; timestamp: string; mbUsed: number; mbRemaining: number }>;
  history: Array<{ id: string; action: string; userEmail: string; createdAt: string }>;
}

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  SUSPENDED: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  EXPIRED: "bg-red-100 text-red-900 dark:bg-red-950/60 dark:text-red-200",
  LOST: "bg-slate-200 text-slate-900 dark:bg-slate-800 dark:text-slate-200",
};

export default function SimManagementPage() {
  const [carrierFilter, setCarrierFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [assignedFilter, setAssignedFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("ICCID,IMSI,Carrier,APN,DataPlanMB,PhoneNumber\n");
  const [newPlanMb, setNewPlanMb] = useState("1000");

  // Add form state
  const [iccid, setIccid] = useState("");
  const [imsi, setImsi] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [carrier, setCarrier] = useState("Telstra IoT");
  const [apn, setApn] = useState("telstra.m2m");
  const [dataPlanMb, setDataPlanMb] = useState("500");

  const qs = new URLSearchParams({
    ...(carrierFilter ? { carrier: carrierFilter } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(assignedFilter ? { assigned: assignedFilter } : {}),
    ...(search ? { search } : {}),
    pageSize: "50",
  }).toString();

  const { data, isLoading, error, mutate } = useSWR<SimListResponse>(`/api/sim/cards?${qs}`, fuelFetchJson);
  const { data: carriers = [] } = useSWR<CarrierRow[]>("/api/sim/carriers", fuelFetchJson);
  const { data: detail, mutate: mutateDetail } = useSWR<SimUsageResponse>(
    selectedId ? `/api/sim/cards/${selectedId}/usage` : null,
    fuelFetchJson,
  );
  const { data: liveCarrier } = useSWR<{
    status: { mode: string; message: string; data: { status: string; networkRegistered: boolean } };
    usage: { mode: string; data: { usedMb: number; limitMb: number } };
  }>(selectedId ? `/api/sim/cards/${selectedId}/live-status` : null, fuelFetchJson);

  const handleCarrierChange = (name: string) => {
    setCarrier(name);
    const match = carriers.find((c) => c.name === name);
    if (match?.apnDefaults?.apn) setApn(match.apnDefaults.apn);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    try {
      await fuelFetchJson("/api/sim/cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          iccid,
          imsi: imsi || undefined,
          phoneNumber: phoneNumber || undefined,
          carrier,
          apn,
          dataPlanMb: Number(dataPlanMb),
        }),
      });
      setIccid("");
      setImsi("");
      setPhoneNumber("");
      setShowAdd(false);
      setFeedback("SIM card added and audited.");
      await mutate();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : "Failed to add SIM card.");
    }
  };

  const handleAction = async (id: string, action: "suspend" | "activate") => {
    setFeedback(null);
    const res = await fuelFetchJson<{ carrierResult: { message: string } }>(`/api/sim/cards/${id}/${action}`, {
      method: "POST",
    });
    setFeedback(res.carrierResult.message);
    await Promise.all([mutate(), mutateDetail()]);
  };

  const handlePlanChange = async (id: string) => {
    const res = await fuelFetchJson<{ carrierResult: { message: string } }>(`/api/sim/cards/${id}/plan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newLimitMb: Number(newPlanMb) }),
    });
    setFeedback(res.carrierResult.message);
    await Promise.all([mutate(), mutateDetail()]);
  };

  const handleDelete = async (id: string) => {
    setFeedback(null);
    try {
      await fuelFetchJson(`/api/sim/cards/${id}`, { method: "DELETE" });
      if (selectedId === id) setSelectedId(null);
      setFeedback("SIM card soft-deleted.");
      await mutate();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleBulkImport = async () => {
    const res = await fuelFetchJson<{ total: number; created: number; skipped: number; errors: Array<{ row: number; error: string }> }>(
      "/api/sim/bulk-import",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: csvText }),
      },
    );
    setFeedback(`Bulk import complete: ${res.created} created, ${res.skipped} skipped, ${res.errors.length} error(s).`);
    setShowImport(false);
    await mutate();
  };

  const handleExport = async () => {
    const res = await fetch(`${API_BASE_URL}/api/sim/export`, { headers: getAuthHeaders() });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fleetpulse-sim-inventory.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="SIM Management" subtitle="Full ICCID/IMSI lifecycle, AU carrier APN defaults, usage history, and mock carrier controls">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vehicles & Assets", href: "/devices" }, { label: "SIM Management" }]}
        title="SIM Management"
        badge="MOCK Carrier Mode"
        description="Manage SIM inventory, monitor >80% data alerts and 30-day expiries, suspend/activate cards, and configure carrier APNs."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setShowImport((v) => !v)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B1E3B] hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white cursor-pointer">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Bulk CSV
            </button>
            <button type="button" onClick={() => void handleExport()} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B1E3B] hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white cursor-pointer">
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </button>
            <button type="button" onClick={() => setShowAdd((v) => !v)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add SIM
            </button>
          </div>
        }
      />

      {feedback && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 px-4 py-2.5 text-xs text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
          {feedback}
        </div>
      )}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total SIMs", value: data?.total ?? 0, accent: "#0B1E3B" },
          { label: "Active", value: data?.summary.active ?? 0, accent: "#22c55e" },
          { label: ">80% Data Alerts", value: data?.summary.over80Alerts ?? 0, accent: "#ef4444" },
          { label: "Expiring ≤ 30d", value: data?.summary.expiring30d ?? 0, accent: "#f59e0b" },
        ]}
      />

      {/* Carrier Defaults Strip */}
      <section aria-label="Supported AU Carriers" className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {carriers.map((c) => (
          <div key={c.id} className="fp-card p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B1E3B] dark:text-white">{c.name}</span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">{c.apiMode}</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
              APN: {c.apnDefaults?.apn ?? "—"}
            </p>
            <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
              {(c.supportedTechnologies ?? ["LTE-M", "4G"]).join(" · ")}
            </p>
          </div>
        ))}
      </section>

      {showAdd && (
        <form onSubmit={(e) => void handleAdd(e)} className="fp-card grid grid-cols-1 gap-3 p-4 text-xs md:grid-cols-3 lg:grid-cols-6">
          <label>ICCID (15–22 digits)*<input required value={iccid} onChange={(e) => setIccid(e.target.value)} placeholder="8961011234567890123" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
          <label>IMSI (14–16 digits)<input value={imsi} onChange={(e) => setImsi(e.target.value)} placeholder="505011234567890" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
          <label>MSISDN / Phone<input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} placeholder="+61499100999" className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
          <label>Carrier<select value={carrier} onChange={(e) => handleCarrierChange(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]"><option>Telstra IoT</option><option>Optus IoT</option><option>Vodafone IoT</option><option>1NCE</option></select></label>
          <label>APN<input value={apn} onChange={(e) => setApn(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
          <label>Plan (MB)<input type="number" min={10} value={dataPlanMb} onChange={(e) => setDataPlanMb(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" /></label>
          {formErr && <p className="col-span-full text-red-700">{formErr}</p>}
          <div className="col-span-full flex gap-2">
            <button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Save SIM</button>
            <button type="button" onClick={() => setShowAdd(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
          </div>
        </form>
      )}

      {showImport && (
        <div className="fp-card space-y-3 p-4 text-xs">
          <p className="font-semibold text-[#0B1E3B] dark:text-white">Bulk CSV SIM Import</p>
          <textarea value={csvText} onChange={(e) => setCsvText(e.target.value)} rows={4} className="w-full rounded-lg border p-2.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
          <div className="flex gap-2">
            <button type="button" onClick={() => void handleBulkImport()} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Validate &amp; Import</button>
            <button type="button" onClick={() => setShowImport(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="fp-card flex flex-wrap gap-3 p-3 text-xs">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ICCID, IMSI, phone..." className="min-w-[200px] flex-1 rounded-lg border px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <select aria-label="Filter by carrier" value={carrierFilter} onChange={(e) => setCarrierFilter(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Carriers</option>
          <option value="Telstra IoT">Telstra IoT</option>
          <option value="Optus IoT">Optus IoT</option>
          <option value="Vodafone IoT">Vodafone IoT</option>
          <option value="1NCE">1NCE</option>
        </select>
        <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="SUSPENDED">SUSPENDED</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="LOST">LOST</option>
        </select>
        <select aria-label="Filter by assignment" value={assignedFilter} onChange={(e) => setAssignedFilter(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="">Assigned &amp; Unassigned</option>
          <option value="true">Assigned</option>
          <option value="false">Unassigned</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <section className={`fp-card overflow-hidden ${selectedId ? "xl:col-span-8" : "xl:col-span-12"}`}>
          {isLoading ? (
            <SkeletonTableRows rows={6} />
          ) : error ? (
            <div className="p-8 text-center text-xs text-red-700">{error.message}</div>
          ) : !data || data.items.length === 0 ? (
            <div className="p-4"><EmptyState title="No SIM cards match" description="Add a SIM card or adjust filters above." /></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">ICCID / IMSI</th>
                    <th className="px-4 py-2.5 font-semibold">Carrier / APN</th>
                    <th className="px-4 py-2.5 font-semibold">Data Used / Plan</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Assigned</th>
                    <th className="px-4 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                  {data.items.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-[#10213A]/50">
                      <td className="px-4 py-2.5">
                        <button type="button" onClick={() => setSelectedId(row.id)} className="font-mono text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer">
                          {row.iccid}
                        </button>
                        <div className="font-mono text-[10px] text-slate-500">{row.imsi ?? "No IMSI"}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-[#0B1E3B] dark:text-white">{row.carrier}</div>
                        <div className="font-mono text-[10px] text-slate-600 dark:text-slate-400">{row.apn}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex w-36 justify-between text-[10px] tabular-nums">
                          <span>{row.dataUsedMb} / {row.dataPlanMb} MB</span>
                          <span className={row.over80Alert ? "font-bold text-red-700" : ""}>{row.usagePct}%</span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-36 rounded-full bg-slate-200 dark:bg-[#162C4D]">
                          <div className={`h-full rounded-full ${row.over80Alert ? "bg-red-600" : "bg-[#1D4ED8]"}`} style={{ width: `${Math.min(100, row.usagePct)}%` }} />
                        </div>
                        {row.expiryAlert30d && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Expires in {row.expiresInDays}d
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[row.status] ?? STATUS_BADGE.LOST}`}>{row.status}</span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {row.assignedToDevice ? (
                          <div>
                            <div className="font-mono">{row.assignedToDevice.imei}</div>
                            <div className="text-slate-500">{row.assignedToVehicle?.registrationNumber ?? "No vehicle"}</div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Unassigned</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex gap-1.5">
                          {row.status === "ACTIVE" ? (
                            <button type="button" onClick={() => void handleAction(row.id, "suspend")} aria-label={`Suspend ${row.iccid}`} className="rounded border px-2 py-1 text-[10px] font-semibold text-amber-900 hover:bg-amber-50 cursor-pointer"><PauseCircle className="h-3.5 w-3.5" /></button>
                          ) : (
                            <button type="button" onClick={() => void handleAction(row.id, "activate")} aria-label={`Activate ${row.iccid}`} className="rounded border px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-50 cursor-pointer"><PlayCircle className="h-3.5 w-3.5" /></button>
                          )}
                          <button type="button" onClick={() => void handleDelete(row.id)} aria-label={`Delete ${row.iccid}`} className="rounded border px-2 py-1 text-[10px] text-red-700 hover:bg-red-50 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedId && detail && (
          <aside className="fp-card space-y-4 p-4 text-xs xl:col-span-4" aria-label="SIM Details Drawer">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-mono text-sm font-bold text-[#0B1E3B] dark:text-white">{detail.sim.iccid}</h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">{detail.sim.carrier} · {detail.sim.apn}</p>
              </div>
              <button type="button" aria-label="Close drawer" onClick={() => setSelectedId(null)} className="rounded p-1 hover:bg-slate-100 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>

            {liveCarrier && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/30">
                <div className="flex items-center gap-1.5 font-semibold text-amber-950 dark:text-amber-200">
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" /> Carrier Adapter ({liveCarrier.status.mode})
                </div>
                <p className="mt-1 text-[11px] text-amber-900 dark:text-amber-100">{liveCarrier.status.message}</p>
              </div>
            )}

            <div className="h-40">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={detail.usage.map((u) => ({ day: u.timestamp.slice(5, 10), mb: u.mbUsed }))}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                  <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                  <YAxis unit="MB" tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip unit=" MB" />} />
                  <Area type="monotone" dataKey="mb" stroke="#1D4ED8" fill="#1D4ED8" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="flex items-end gap-2">
              <label className="flex-1">Upgrade Plan (MB)
                <input type="number" min={10} value={newPlanMb} onChange={(e) => setNewPlanMb(e.target.value)} className="mt-1 w-full rounded-lg border px-2 py-1 dark:border-[#1E3354] dark:bg-[#10213A]" />
              </label>
              <button type="button" onClick={() => void handlePlanChange(selectedId)} className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer">Update Plan</button>
            </div>

            <div>
              <h3 className="font-semibold text-[#0B1E3B] dark:text-white">Audit &amp; Assignment History</h3>
              <ul className="mt-2 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                {detail.history.length === 0 ? (
                  <li>No audit entries recorded yet.</li>
                ) : (
                  detail.history.slice(0, 8).map((h) => (
                    <li key={h.id} className="flex justify-between gap-2 border-b pb-1 dark:border-[#1E3354]">
                      <span className="font-semibold">{h.action}</span>
                      <span className="tabular-nums text-slate-500">{h.createdAt.slice(0, 10)}</span>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </AppShell>
  );
}
