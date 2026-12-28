"use client";

import { useMemo, useState } from "react";
import { BookmarkPlus, CloudDownload, Download, Filter, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { API_BASE_URL, DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface DownloadItem {
  id: string;
  code: string;
  company: string;
  branch: string;
  plateNo: string;
  channelNo: number;
  task: string;
  startAt: string;
  endAt: string;
  requestedBy: string;
  createdAt: string;
  status: string;
  fileUrl: string | null;
}

export default function CloudDownloadPage() {
  const itemsRes = useApiResource<DownloadItem[]>("/api/cloud-downloads", { refreshInterval: 5000 });
  const items = useMemo(() => (Array.isArray(itemsRes.data) ? itemsRes.data : []), [itemsRes.data]);
  const { mutate } = itemsRes;
  const [form, setForm] = useState({ plateNo: "NSW-001", task: "VIDEO", channelNo: "1" });
  const [companyFilter, setCompanyFilter] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [taskFilter, setTaskFilter] = useState("");
  const [savedLabel, setSavedLabel] = useState<string | null>(null);

  const companies = Array.from(new Set(items.map((i) => i.company)));
  const branches = Array.from(new Set(items.map((i) => i.branch)));

  const filtered = useMemo(
    () =>
      items.filter(
        (i) =>
          (!companyFilter || i.company === companyFilter) &&
          (!branchFilter || i.branch === branchFilter) &&
          (!statusFilter || i.status === statusFilter) &&
          (!taskFilter || i.task === taskFilter),
      ),
    [items, companyFilter, branchFilter, statusFilter, taskFilter],
  );

  const createRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date();
    const res = await fetchWithAuthRetry("/api/cloud-downloads", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: "FleetPulse Logistics Pty Ltd",
        branch: "Sydney Metro Hub",
        plateNo: form.plateNo,
        task: form.task,
        channelNo: Number(form.channelNo),
        startAt: new Date(now.getTime() - 86400000).toISOString(),
        endAt: now.toISOString(),
      }),
    });
    if (res.ok) await mutate();
  };

  return (
    <AppShell title="Cloud Download Queue" subtitle="Async BullMQ jobs archiving video, telemetry, and reports to local S3-compatible storage">
      <ResourceStatusBanner resources={[itemsRes]} />
      {/* Filter Panel matching reference */}
      <section className="fp-card space-y-3 p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
            <Filter className="h-3.5 w-3.5 text-[#1D4ED8]" /> Filter Panel
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setSavedLabel(`Saved (${statusFilter || "ALL"} · ${taskFilter || "ALL"})`)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium cursor-pointer">
              <BookmarkPlus className="h-3.5 w-3.5" /> Save Filter
            </button>
            <button type="button" onClick={() => { setCompanyFilter(""); setBranchFilter(""); setStatusFilter(""); setTaskFilter(""); setSavedLabel(null); }} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-rose-600 cursor-pointer">
              <Trash2 className="h-3.5 w-3.5" /> Delete Filter
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
          <select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="">All Companies</option>
            {companies.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="">All Branches</option>
            {branches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
          </select>
          <select value={taskFilter} onChange={(e) => setTaskFilter(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="">Download Request For (All)</option>
            <option value="VIDEO">VIDEO</option>
            <option value="TELEMETRY">TELEMETRY</option>
            <option value="REPORT">REPORT</option>
          </select>
          <button type="button" onClick={() => void mutate()} className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer">
            Apply
          </button>
        </div>
        {savedLabel && <div className="text-[11px] font-medium text-emerald-700">{savedLabel}</div>}
      </section>

      <form onSubmit={createRequest} className="fp-card flex flex-wrap gap-2 p-4 text-xs">
        <input required value={form.plateNo} onChange={(e) => setForm({ ...form, plateNo: e.target.value })} placeholder="Plate (NSW-001)" className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <select value={form.task} onChange={(e) => setForm({ ...form, task: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="VIDEO">VIDEO</option>
          <option value="TELEMETRY">TELEMETRY</option>
          <option value="REPORT">REPORT</option>
        </select>
        <input type="number" min={1} max={4} value={form.channelNo} onChange={(e) => setForm({ ...form, channelNo: e.target.value })} className="w-24 rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Queue Export Job
        </button>
      </form>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
          <CloudDownload className="h-4 w-4 text-[#1D4ED8]" /> Download Requests ({filtered.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
              <tr>
                <th className="px-3 py-2.5">Company</th>
                <th className="px-3 py-2.5">Branch</th>
                <th className="px-3 py-2.5">Plate No</th>
                <th className="px-3 py-2.5">Channel No</th>
                <th className="px-3 py-2.5">Task</th>
                <th className="px-3 py-2.5">Start time</th>
                <th className="px-3 py-2.5">End Time</th>
                <th className="px-3 py-2.5">Requested By</th>
                <th className="px-3 py-2.5">Requested Time</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5 text-right">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {filtered.length === 0 ? (
                <tr><td colSpan={11} className="py-12 text-center text-slate-400">No Records Found</td></tr>
              ) : filtered.map((item) => (
                <tr key={item.id}>
                  <td className="whitespace-nowrap px-3 py-2">{item.company.replace(/ Pty Ltd/, "")}</td>
                  <td className="whitespace-nowrap px-3 py-2">{item.branch}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold">{item.plateNo}</td>
                  <td className="px-3 py-2 tabular-nums">CH-{item.channelNo}</td>
                  <td className="px-3 py-2">{item.task}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">{item.startAt.slice(0, 16).replace("T", " ")}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">{item.endAt.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-3 py-2 text-slate-500">{item.requestedBy}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-400">{item.createdAt.slice(0, 16).replace("T", " ")}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      item.status === "COMPLETED" ? "bg-emerald-50 text-emerald-700"
                      : item.status === "FAILED" ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-800"
                    }`}>{item.status}</span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {item.status === "COMPLETED" && (
                      <a href={`${API_BASE_URL}/api/cloud-downloads/${item.id}/file`} className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline">
                        <Download className="h-3.5 w-3.5" /> Get
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
