"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import {
  fetchReportData,
  fetchReportFilterOptions,
  type ReportFilterOptions,
  type ReportResult,
} from "@/lib/fleet-api";
import {
  REPORT_CATEGORIES,
  type ReportCatalogItem,
  type ReportCategoryDef,
} from "@/lib/reports-catalog";

interface SavedFilterRow {
  id: string;
  name: string;
  category: string;
  reportType: string;
  filtersJson: { company?: string; branch?: string; vehicleId?: string; driverId?: string; from?: string; to?: string };
}

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function ReportsPage() {
  const [expandedCatId, setExpandedCatId] = useState("activity");
  const [selectedCategory, setSelectedCategory] = useState<ReportCategoryDef>(REPORT_CATEGORIES[0]);
  const [selectedReport, setSelectedReport] = useState<ReportCatalogItem>(REPORT_CATEGORIES[0].items[0]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [filterOptions, setFilterOptions] = useState<ReportFilterOptions | null>(null);
  const [company, setCompany] = useState("");
  const [branch, setBranch] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [preset, setPreset] = useState<"today" | "yesterday" | "7d" | "30d" | "custom">("7d");
  const [savedFilters, setSavedFilters] = useState<SavedFilterRow[]>([]);
  const [activeFilterId, setActiveFilterId] = useState("");
  const [reportData, setReportData] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSavedFilters = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/reports/saved-filters`, { headers: getAuthHeaders() });
      if (res.ok) setSavedFilters(await res.json());
    } catch {
      // Ignore offline
    }
  }, []);

  useEffect(() => {
    const now = new Date();
    const defFrom = toDateInput(new Date(now.getTime() - 7 * 86400000));
    const defTo = toDateInput(now);
    void Promise.resolve().then(() => {
      setFromDate(defFrom);
      setToDate(defTo);
    });
    fetchReportFilterOptions().then(setFilterOptions).catch(() => undefined);
    fetch(`${API_BASE_URL}/api/reports/saved-filters`, { headers: getAuthHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d)) setSavedFilters(d);
      })
      .catch(() => undefined);
    fetchReportData(REPORT_CATEGORIES[0].id, REPORT_CATEGORIES[0].items[0].slug, { from: defFrom, to: defTo })
      .then(setReportData)
      .catch(() => setNotice("Start the FleetPulse backend to execute live reports."));
  }, []);

  const runReport = useCallback(
    async (cat: ReportCategoryDef, item: ReportCatalogItem, overrides?: Partial<{ company: string; branch: string; vehicleId: string; driverId: string; from: string; to: string }>) => {
      setLoading(true);
      setNotice(null);
      try {
        const res = await fetchReportData(cat.id, item.slug, {
          from: overrides?.from ?? fromDate,
          to: overrides?.to ?? toDate,
          company: overrides?.company ?? company,
          branch: overrides?.branch ?? branch,
          vehicleIds: (overrides?.vehicleId ?? vehicleId) ? [overrides?.vehicleId ?? vehicleId] : undefined,
          driverId: overrides?.driverId ?? driverId,
        });
        setReportData(res);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Failed to run report.");
      } finally {
        setLoading(false);
      }
    },
    [branch, company, driverId, fromDate, toDate, vehicleId],
  );

  const applyPreset = (p: "today" | "yesterday" | "7d" | "30d") => {
    setPreset(p);
    const now = new Date();
    let f = now;
    let t = now;
    if (p === "yesterday") {
      f = new Date(now.getTime() - 86400000);
      t = f;
    } else if (p === "7d") {
      f = new Date(now.getTime() - 7 * 86400000);
    } else if (p === "30d") {
      f = new Date(now.getTime() - 30 * 86400000);
    }
    const fs = toDateInput(f);
    const ts = toDateInput(t);
    setFromDate(fs);
    setToDate(ts);
    void runReport(selectedCategory, selectedReport, { from: fs, to: ts });
  };

  const handleServerExport = async (format: "pdf" | "xlsx" | "csv") => {
    setExporting(format);
    try {
      const qs = new URLSearchParams({ format });
      if (fromDate) qs.set("from", fromDate);
      if (toDate) qs.set("to", toDate);
      if (company) qs.set("company", company);
      if (branch) qs.set("branch", branch);
      if (vehicleId) qs.set("vehicleIds", vehicleId);
      if (driverId) qs.set("driverId", driverId);
      const res = await fetch(
        `${API_BASE_URL}/api/reports/${selectedCategory.id}/${selectedReport.slug}/export?${qs.toString()}`,
        { headers: getAuthHeaders() },
      );
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fleetpulse-${selectedReport.slug}-${toDate || "report"}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${selectedReport.name} as ${format.toUpperCase()}.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(null);
    }
  };

  const handleSaveFilter = async () => {
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const name = `${selectedReport.name} (${company || "All"} · ${preset})`;
    const res = await fetch(`${API_BASE_URL}/api/reports/save-filter`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        name,
        category: selectedCategory.id,
        reportType: selectedReport.slug,
        filtersJson: { company, branch, vehicleId, driverId, from: fromDate, to: toDate },
      }),
    });
    if (res.ok) {
      const saved = (await res.json()) as SavedFilterRow;
      setActiveFilterId(saved.id);
      await loadSavedFilters();
      setNotice(`Saved filter "${name}" to PostgreSQL.`);
    }
  };

  const handleDeleteFilter = async () => {
    if (!activeFilterId) return;
    await fetch(`${API_BASE_URL}/api/reports/saved-filters/${activeFilterId}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    setActiveFilterId("");
    await loadSavedFilters();
    setNotice("Deleted saved filter.");
  };

  const filteredCategories = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    if (!q) return REPORT_CATEGORIES;
    return REPORT_CATEGORIES.map((c) => ({
      ...c,
      items: c.items.filter((i) => i.name.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)),
    })).filter((c) => c.items.length > 0);
  }, [catalogSearch]);

  const totalLive = REPORT_CATEGORIES.reduce((s, c) => s + c.items.filter((i) => i.live).length, 0);
  const totalCount = REPORT_CATEGORIES.reduce((s, c) => s + c.items.length, 0);

  return (
    <AppShell
      title="Fleet Reports Center"
      subtitle={`17 categories · ${totalCount} templates · ${totalLive} live PostgreSQL reports · PDF / XLSX / CSV exports`}
      fullBleed
      actions={
        <div className="flex flex-wrap gap-1.5">
          {(["csv", "xlsx", "pdf"] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              disabled={exporting !== null || !reportData?.implemented}
              onClick={() => void handleServerExport(fmt)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
            >
              {fmt === "pdf" ? <Printer className="h-3.5 w-3.5 text-[#ef4444]" /> : fmt === "xlsx" ? <FileSpreadsheet className="h-3.5 w-3.5 text-[#22c55e]" /> : <Download className="h-3.5 w-3.5 text-[#1D4ED8]" />}
              {exporting === fmt ? "..." : fmt.toUpperCase()}
            </button>
          ))}
        </div>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left Accordion: 17 Categories */}
        <aside className="flex h-[36vh] w-full flex-col border-b border-slate-200 bg-white dark:border-[#1E3354] dark:bg-[#0B182C] lg:h-full lg:w-[300px] lg:shrink-0 lg:border-r lg:border-b-0">
          <div className="border-b border-slate-200 p-3 dark:border-[#1E3354]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder={`Search ${totalCount} reports...`}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
              />
            </div>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {filteredCategories.map((cat) => {
              const open = catalogSearch.trim().length > 0 || expandedCatId === cat.id;
              return (
                <div key={cat.id} className="rounded-lg border border-slate-200/80 bg-slate-50/40 dark:border-[#1E3354] dark:bg-[#0F1E35]">
                  <button
                    type="button"
                    onClick={() => setExpandedCatId(expandedCatId === cat.id ? "" : cat.id)}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      {open ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold tabular-nums dark:bg-[#1A3356]">{cat.items.length}</span>
                  </button>
                  {open && (
                    <ul className="space-y-0.5 px-2 pb-2">
                      {cat.items.map((item) => {
                        const active = selectedCategory.id === cat.id && selectedReport.slug === item.slug;
                        return (
                          <li key={item.slug}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedCategory(cat);
                                setSelectedReport(item);
                                void runReport(cat, item);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                                active ? "bg-[#0B1E3B] text-white font-semibold" : "text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-[#162C4D]"
                              }`}
                            >
                              <span className="truncate">{item.name}</span>
                              {item.live && (
                                <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${active ? "bg-[#22c55e]/25 text-[#4ade80]" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"}`}>
                                  Live
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Right Panel */}
        <main className="flex-1 space-y-4 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[#1D4ED8]">{selectedCategory.name}</span>
                <span className="text-slate-300">/</span>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selectedReport.name}</h2>
                {selectedReport.live && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> Live Data
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">{selectedReport.description}</p>
            </div>
          </div>

          {notice && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-xs font-medium text-blue-900">
              {notice}
            </div>
          )}

          {/* Filter Workflow Bar */}
          <section className="fp-card space-y-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Filter className="h-3.5 w-3.5 text-[#1D4ED8]" />
                Filters
                <div className="ml-2 flex gap-1">
                  {(["today", "yesterday", "7d", "30d"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => applyPreset(p)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                        preset === p ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-600 dark:bg-[#10213A] dark:text-slate-300"
                      }`}
                    >
                      {p === "today" ? "Today" : p === "yesterday" ? "Yesterday" : p.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {savedFilters.length > 0 && (
                  <select
                    value={activeFilterId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setActiveFilterId(id);
                      const found = savedFilters.find((f) => f.id === id);
                      if (found) {
                        setCompany(found.filtersJson.company ?? "");
                        setBranch(found.filtersJson.branch ?? "");
                        setVehicleId(found.filtersJson.vehicleId ?? "");
                        setDriverId(found.filtersJson.driverId ?? "");
                        void runReport(selectedCategory, selectedReport, found.filtersJson);
                      }
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-[#1E3354] dark:bg-[#10213A]"
                  >
                    <option value="">Saved ({savedFilters.length})</option>
                    {savedFilters.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                )}
                <button type="button" onClick={() => void handleSaveFilter()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium cursor-pointer">
                  <BookmarkPlus className="h-3.5 w-3.5" /> Save Filter
                </button>
                <button type="button" disabled={!activeFilterId} onClick={() => void handleDeleteFilter()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-rose-600 disabled:opacity-40 cursor-pointer">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <select value={company} onChange={(e) => setCompany(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">All Companies</option>
                {(filterOptions?.companies ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={branch} onChange={(e) => setBranch(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">All Branches</option>
                {(filterOptions?.branches ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
              <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">All Vehicles ({filterOptions?.totalVehicleCount ?? 957})</option>
                {(filterOptions?.vehicles ?? []).map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
              </select>
              <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
                <option value="">All Drivers</option>
                {(filterOptions?.drivers ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input type="date" value={fromDate} onChange={(e) => { setPreset("custom"); setFromDate(e.target.value); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
              <input type="date" value={toDate} onChange={(e) => { setPreset("custom"); setToDate(e.target.value); }} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]" />
              <button
                type="button"
                disabled={loading}
                onClick={() => void runReport(selectedCategory, selectedReport)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] sm:col-span-2 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Apply Filters
              </button>
            </div>
          </section>

          {/* Honest Hardware Required Empty State vs Live Data Table */}
          {reportData && !reportData.implemented ? (
            <section className="fp-card flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50">
                <Cpu className="h-6 w-6" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">
                Hardware required — connect a CAN/RFID/fuel sensor device
              </h3>
              <p className="mt-1.5 max-w-md text-xs text-slate-500">
                FleetPulse never displays fabricated sensor readings. Pair the required telemetry peripheral for <strong>{selectedReport.name}</strong> in Settings to begin streaming live records.
              </p>
            </section>
          ) : (
            <>
              {reportData && Object.keys(reportData.totals).length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {Object.entries(reportData.totals).map(([k, v]) => (
                    <div key={k} className="fp-card p-4">
                      <div className="text-[11px] font-medium capitalize text-slate-500">{k.replace(/([A-Z])/g, " $1")}</div>
                      <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
                        {typeof v === "number" ? v.toLocaleString() : v}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <section className="fp-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3 dark:border-[#1E3354]">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <FileText className="h-4 w-4 text-[#1D4ED8]" />
                    {reportData?.title ?? selectedReport.name}
                  </span>
                  <span className="text-xs text-slate-500 tabular-nums">{reportData?.rows.length ?? 0} rows</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-300">
                      <tr>
                        {(reportData?.columns ?? []).map((col) => (
                          <th key={col.key} className={`whitespace-nowrap px-4 py-2.5 font-semibold ${col.align === "right" ? "text-right" : "text-left"}`}>
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                      {loading ? (
                        <tr><td colSpan={8} className="py-12 text-center text-slate-500">Querying PostgreSQL telemetry...</td></tr>
                      ) : (reportData?.rows ?? []).map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/80 dark:hover:bg-[#10213A]/60">
                          {(reportData?.columns ?? []).map((col) => (
                            <td key={col.key} className={`whitespace-nowrap px-4 py-2.5 tabular-nums ${col.align === "right" ? "text-right font-semibold" : ""}`}>
                              {String(row[col.key] ?? "—")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    </AppShell>
  );
}
