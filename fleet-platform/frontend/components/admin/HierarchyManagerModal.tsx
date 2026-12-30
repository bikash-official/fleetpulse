"use client";

import { useEffect, useState } from "react";
import { Building2, GitBranch, Users, X } from "lucide-react";
import { adminFetchJson } from "@/lib/admin-api";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";

interface HierarchyManagerModalProps {
  open: boolean;
  onClose: () => void;
  onUpdated: (message: string) => void;
}

export function HierarchyManagerModal({ open, onClose, onUpdated }: HierarchyManagerModalProps) {
  const [tab, setTab] = useState<"reseller" | "branch">("branch");
  const [companies, setCompanies] = useState<Array<{ id: string; name: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Reseller fields
  const [rName, setRName] = useState("");
  const [rEmail, setREmail] = useState("");
  const [rCode, setRCode] = useState("");

  // Branch fields
  const [bCompanyId, setBCompanyId] = useState("");
  const [bName, setBName] = useState("");
  const [bCity, setBCity] = useState("Sydney");
  const [bAddress, setBAddress] = useState("");
  const [bContact, setBContact] = useState("");
  const [bTz, setBTz] = useState("Australia/Sydney");

  useEffect(() => {
    if (!open) return;
    void adminFetchJson<{ companies: Array<{ id: string; name: string }> }>("/api/admin/companies")
      .then((res) => {
        setCompanies(res.companies ?? []);
        if (!bCompanyId && res.companies?.[0]?.id) setBCompanyId(res.companies[0].id);
      })
      .catch(() => undefined);
  }, [open, bCompanyId]);

  if (!open) return null;

  const submitReseller = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetchWithAuthRetry("/api/admin/resellers", DEFAULT_TENANT_ID, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: rName, contactEmail: rEmail, code: rCode || undefined }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onUpdated(`Created reseller "${rName}".`);
      setRName(""); setREmail(""); setRCode("");
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create reseller.");
    } finally {
      setBusy(false);
    }
  };

  const submitBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetchWithAuthRetry("/api/admin/branches", DEFAULT_TENANT_ID, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: bCompanyId,
          name: bName,
          city: bCity,
          address: bAddress,
          contactPerson: bContact,
          timezone: bTz,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      onUpdated(`Created branch "${bName}".`);
      setBName(""); setBAddress(""); setBContact("");
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to create branch.");
    } finally {
      setBusy(false);
    }
  };

  const inputCls = "mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs dark:border-[#1E3354] dark:bg-[#0B1E3B]";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Manage Hierarchy">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#1E3354] dark:bg-[#071222]">
        <div className="flex items-center justify-between bg-[#0B1E3B] px-4 py-3 text-white">
          <div className="flex items-center gap-2 text-sm font-bold"><Building2 className="h-4 w-4 text-blue-300" /> Manage Hierarchy</div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-white/10 cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex gap-1 border-b px-4 pt-2 dark:border-[#1E3354]">
          <button type="button" onClick={() => setTab("branch")} className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer ${tab === "branch" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>
            <GitBranch className="h-3.5 w-3.5" /> Add Branch
          </button>
          <button type="button" onClick={() => setTab("reseller")} className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold cursor-pointer ${tab === "reseller" ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500"}`}>
            <Users className="h-3.5 w-3.5" /> Add Reseller
          </button>
        </div>
        <div className="p-4">
          {err && <div role="alert" className="mb-3 rounded bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
          {tab === "branch" ? (
            <form onSubmit={(e) => void submitBranch(e)} className="space-y-3 text-xs font-semibold">
              <label className="block">Company<select required value={bCompanyId} onChange={(e) => setBCompanyId(e.target.value)} className={inputCls}>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label className="block">Branch Name *<input required value={bName} onChange={(e) => setBName(e.target.value)} placeholder="Melbourne West Depot" className={inputCls} /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">City<input value={bCity} onChange={(e) => setBCity(e.target.value)} className={inputCls} /></label>
                <label className="block">Timezone<select value={bTz} onChange={(e) => setBTz(e.target.value)} className={inputCls}><option value="Australia/Sydney">Australia/Sydney</option><option value="Australia/Melbourne">Australia/Melbourne</option><option value="Australia/Brisbane">Australia/Brisbane</option><option value="Australia/Adelaide">Australia/Adelaide</option><option value="Australia/Perth">Australia/Perth</option></select></label>
              </div>
              <label className="block">Address<input value={bAddress} onChange={(e) => setBAddress(e.target.value)} className={inputCls} /></label>
              <label className="block">Contact Person<input value={bContact} onChange={(e) => setBContact(e.target.value)} className={inputCls} /></label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-white cursor-pointer">{busy ? "Saving..." : "Create Branch"}</button>
              </div>
            </form>
          ) : (
            <form onSubmit={(e) => void submitReseller(e)} className="space-y-3 text-xs font-semibold">
              <label className="block">Reseller Name *<input required value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Pacific Telematics AU" className={inputCls} /></label>
              <label className="block">Contact Email *<input required type="email" value={rEmail} onChange={(e) => setREmail(e.target.value)} placeholder="ops@partner.com.au" className={inputCls} /></label>
              <label className="block">Code (optional)<input value={rCode} onChange={(e) => setRCode(e.target.value)} placeholder="PAC-AU" className={`${inputCls} font-mono uppercase`} /></label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 text-white cursor-pointer">{busy ? "Saving..." : "Create Reseller"}</button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
