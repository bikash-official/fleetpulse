"use client";

import { useState } from "react";
import { AlertTriangle, FileCheck2, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface DocsRes {
  count: number;
  expiringWithin30d: number;
  documents: Array<{
    id: string;
    code: string;
    ownerType: string;
    name: string;
    docType: string;
    number: string;
    expiryDate: string;
    status: string;
  }>;
}

export default function DocumentsPage() {
  const [ownerType, setOwnerType] = useState("");
  const docsRes = useApiResource<DocsRes>(`/api/documents${ownerType ? `?ownerType=${ownerType}` : ""}`);
  const { data, mutate } = docsRes;
  const [form, setForm] = useState({ name: "", number: "", ownerType: "VEHICLE", docType: "REGISTRATION", expiryDate: "2027-01-15" });

  const addDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetchWithAuthRetry("/api/documents", DEFAULT_TENANT_ID, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, ownerId: "tenant-vault" }),
    });
    if (!res.ok) return;
    setForm({ name: "", number: "", ownerType: "VEHICLE", docType: "REGISTRATION", expiryDate: "2027-01-15" });
    await mutate();
  };

  return (
    <AppShell title="Compliance Documents Vault" subtitle="Vehicle registrations, insurance policies, roadworthy certificates, and driver medical clearances">
      <ResourceStatusBanner resources={[docsRes]} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="text-xs font-medium text-slate-500">Total Documents</div>
          <div className="mt-2 text-4xl font-bold tabular-nums">{data?.count ?? 0}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#f59e0b" }}>
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Expiring Within 30 Days</span>
            <AlertTriangle className="h-4 w-4 text-[#f59e0b]" />
          </div>
          <div className="mt-2 text-4xl font-bold text-[#f59e0b] tabular-nums">{data?.expiringWithin30d ?? 0}</div>
        </div>
        <div className="fp-card flex items-center gap-2 p-5 text-xs">
          {(["", "VEHICLE", "DRIVER"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setOwnerType(t)} className={`flex-1 rounded-lg py-2 font-semibold cursor-pointer ${ownerType === t ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
              {t || "All"}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={addDoc} className="fp-card grid grid-cols-1 gap-2 p-4 text-xs sm:grid-cols-5">
        <input required placeholder="Document Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <input required placeholder="Policy / Cert #" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <select value={form.ownerType} onChange={(e) => setForm({ ...form, ownerType: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
          <option value="VEHICLE">VEHICLE</option>
          <option value="DRIVER">DRIVER</option>
        </select>
        <input type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]" />
        <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white cursor-pointer">
          <Plus className="h-3.5 w-3.5" /> Add Document
        </button>
      </form>

      <section className="fp-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
          <FileCheck2 className="h-4 w-4 text-[#1D4ED8]" /> Document Register ({data?.documents?.length ?? 0})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
            <tr>
              <th className="px-4 py-2">Owner</th>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Type</th>
              <th className="px-4 py-2">Number</th>
              <th className="px-4 py-2">Expiry Date</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
            {(data?.documents ?? []).map((doc) => (
              <tr key={doc.id}>
                <td className="px-4 py-2 font-semibold">{doc.ownerType}</td>
                <td className="px-4 py-2">{doc.name}</td>
                <td className="px-4 py-2 text-slate-500">{doc.docType}</td>
                <td className="px-4 py-2 font-mono">{doc.number}</td>
                <td className="px-4 py-2 font-mono">{doc.expiryDate.slice(0, 10)}</td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    doc.status === "EXPIRING_SOON" ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
                  }`}>{doc.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </AppShell>
  );
}
