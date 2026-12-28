"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, CreditCard, Download, FileText, Printer, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { DEFAULT_TENANT_ID, fetchWithAuthRetry } from "@/lib/api";
import { useApiResource } from "@/lib/use-api-resource";

interface EntitlementsRes {
  planCode?: string;
  billingStatus?: string;
  trialDaysLeft?: number;
  gstRegistered?: boolean;
  currency?: string;
  usage?: { vehicles?: number; maxVehicles?: number };
  dunning?: { failedPaymentCount?: number };
}

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  tariffPlanName: string;
  vehicleCount: number;
  subtotalAud: number;
  gstAud: number;
  totalAud: number;
  status: string;
  issuedAt: string;
}

interface ExpiryDocRow {
  id: string;
  name: string;
  docType: string;
  expiryDate: string;
  status: string;
}

const PLANS = [
  { code: "PLAN-STARTER", name: "Starter", price: 49, maxVehicles: 25, maxUsers: 5, features: ["Live GPS 60s", "Activity Reports", "AU GST Invoices"] },
  { code: "PLAN-GROWTH", name: "Growth", price: 149, maxVehicles: 150, maxUsers: 20, features: ["Live GPS 30s", "NHVR E-Log", "PDF/XLSX/CSV Exports"] },
  { code: "PLAN-BUSINESS", name: "Business", price: 499, maxVehicles: 500, maxUsers: 50, features: ["Real-Time 10s", "EV BMS Suite", "REST API & Webhooks"] },
  { code: "PLAN-ENTERPRISE", name: "Enterprise", price: 1499, maxVehicles: 5000, maxUsers: 250, features: ["Unlimited Branches", "Cloud Video Queue", "Sydney SLA"] },
];

export default function InvoicesPage() {
  const [tab, setTab] = useState<"payment" | "postpaid" | "expiry" | "plans">("payment");
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [printInvoice, setPrintInvoice] = useState<InvoiceRow | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const entRes = useApiResource<EntitlementsRes>("/api/billing/entitlements");
  const invRes = useApiResource<InvoiceRow[]>("/api/billing/invoices");
  const expiryRes = useApiResource<{ documents?: ExpiryDocRow[] }>("/api/documents?expiringDays=60");

  const ent = entRes.data;
  const invoices = Array.isArray(invRes.data) ? invRes.data : [];
  const expiryList = Array.isArray(expiryRes.data?.documents) ? expiryRes.data.documents : [];

  useEffect(() => {
    const onAfterPrint = () => setPrintInvoice(null);
    window.addEventListener("afterprint", onAfterPrint);
    return () => window.removeEventListener("afterprint", onAfterPrint);
  }, []);

  useEffect(() => {
    if (!printInvoice) return;
    const raf = window.requestAnimationFrame(() => {
      window.print();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [printInvoice]);

  const startCheckout = async (planCode: string, provider: string = "stripe") => {
    try {
      const res = await fetchWithAuthRetry("/api/billing/checkout", DEFAULT_TENANT_ID, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, provider }),
      });
      if (!res.ok) throw new Error(`Checkout request failed (HTTP ${res.status})`);
      const data = await res.json();
      setFeedback({
        tone: "success",
        text: `Checkout session ready via ${data.provider} (${data.mode}) — Subtotal ${data.currency} ${data.subtotal} + Tax ${data.taxAmount} = ${data.total} (${data.taxCode}).`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to start checkout right now.",
      });
    }
  };

  const switchPlan = async (planCode: string) => {
    try {
      const res = await fetchWithAuthRetry("/api/billing/change-plan", DEFAULT_TENANT_ID, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode }),
      });
      if (!res.ok) throw new Error(`Plan update failed (HTTP ${res.status})`);
      const data = await res.json();
      setFeedback({
        tone: "success",
        text: `Plan updated to ${planCode}. Prorated AU GST invoice ${data.invoice.invoiceNumber} issued (A$${data.invoice.totalAud.toFixed(2)}).`,
      });
      await Promise.all([entRes.mutate(), invRes.mutate()]);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to update plan right now.",
      });
    }
  };

  const downloadServerPdf = async (inv: InvoiceRow) => {
    setDownloadingId(inv.id);
    setFeedback(null);
    try {
      const res = await fetchWithAuthRetry(`/api/billing/invoices/${inv.id}/pdf`, DEFAULT_TENANT_ID);
      if (!res.ok) throw new Error(`Invoice PDF download failed (HTTP ${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fleetpulse-invoice-${inv.invoiceNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to download invoice PDF right now.",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <AppShell title="Billing, Plans & AU Tax Invoices" subtitle="Stripe Australia subscriptions, 10% GST invoices, 14-day trials, proration, and dunning status">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#0B1E3B" }}>
          <div className="text-xs text-slate-500">Active Plan</div>
          <div className="mt-2 text-2xl font-bold">{ent?.planCode?.replace("PLAN-", "") ?? "—"}</div>
          <div className="text-[11px] text-slate-400">Status: {ent?.billingStatus ?? "TRIAL"} ({ent?.trialDaysLeft ?? 14}d trial left)</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#1D4ED8" }}>
          <div className="text-xs text-slate-500">Vehicle Usage</div>
          <div className="mt-2 text-2xl font-bold tabular-nums">{ent?.usage?.vehicles ?? 0} / {ent?.usage?.maxVehicles ?? 5000}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: "#22c55e" }}>
          <div className="text-xs text-slate-500">Tax Regime</div>
          <div className="mt-2 text-2xl font-bold">{ent?.gstRegistered ? "GST 10%" : "GST Exempt"}</div>
          <div className="text-[11px] text-slate-400">Currency: {ent?.currency ?? "AUD"}</div>
        </div>
        <div className="fp-card p-5" style={{ borderTopWidth: "3px", borderTopColor: ent?.dunning?.failedPaymentCount ? "#ef4444" : "#22c55e" }}>
          <div className="text-xs text-slate-500">Dunning Status</div>
          <div className="mt-2 text-2xl font-bold">{ent?.dunning?.failedPaymentCount ? "PAST DUE" : "Healthy"}</div>
          <div className="text-[11px] text-slate-400">Failed retries: {ent?.dunning?.failedPaymentCount ?? 0}</div>
        </div>
      </div>

      <ResourceStatusBanner resources={[entRes, invRes]} title="Unable to load billing data" />

      <p className="text-xs text-slate-600 dark:text-slate-300">
        Looking for the operational fuel ledger?{" "}
        <Link href="/fuel/records" className="font-semibold text-[#1D4ED8] underline-offset-2 hover:underline dark:text-sky-400">
          Open Fuel Records →
        </Link>
      </p>

      {feedback && (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.tone === "error"
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-100"
              : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-100"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        {[
          ["payment", "Payment Details"],
          ["postpaid", "Postpaid Billing History"],
          ["expiry", "Object Expiry Log"],
          ["plans", "Upgrade / Plans"],
        ].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id as typeof tab)} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === id ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-200"}`}>
            {label}
          </button>
        ))}
      </div>

      {(tab === "payment" || tab === "postpaid") && (
        <section className="fp-card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
            <FileText className="h-4 w-4 text-[#1D4ED8]" /> {tab === "payment" ? "Payment Details (AU Tax Invoices)" : "Postpaid Billing History"}
          </div>
          {invRes.isLoading ? (
            <SkeletonTableRows rows={4} />
          ) : invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No invoices available"
                description={invRes.errorMessage ? "Reconnect to the FleetPulse API and retry." : "Issued tax invoices will appear here once billed."}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A] dark:text-slate-300">
                  <tr>
                    <th className="px-4 py-2.5">Invoice #</th>
                    <th className="px-4 py-2.5">Plan</th>
                    <th className="px-4 py-2.5 text-right">Units</th>
                    <th className="px-4 py-2.5 text-right">Subtotal (A$)</th>
                    <th className="px-4 py-2.5 text-right">GST 10% (A$)</th>
                    <th className="px-4 py-2.5 text-right">Total inc GST</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Issued</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                  {invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-2 font-mono font-semibold">{i.invoiceNumber}</td>
                      <td className="px-4 py-2">{i.tariffPlanName}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{i.vehicleCount}</td>
                      <td className="px-4 py-2 text-right tabular-nums">A${i.subtotalAud.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">A${i.gstAud.toFixed(2)}</td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums">A${i.totalAud.toFixed(2)}</td>
                      <td className="px-4 py-2">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${i.status === "PAID" ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
                          {i.status}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono text-slate-400">{i.issuedAt.slice(0, 10)}</td>
                      <td className="px-4 py-2 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintInvoice(i)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
                          >
                            <Printer className="h-3 w-3" aria-hidden="true" /> Print
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === i.id}
                            onClick={() => void downloadServerPdf(i)}
                            className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2.5 py-1 text-[10px] font-bold text-white disabled:opacity-60 cursor-pointer"
                          >
                            <Download className="h-3 w-3" aria-hidden="true" /> {downloadingId === i.id ? "..." : "PDF"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === "expiry" && (
        <section className="fp-card overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">Object &amp; Compliance Expiry Log (Next 60 Days)</div>
          <div className="p-4 pb-0 empty:hidden">
            <ResourceStatusBanner resources={[expiryRes]} title="Unable to load expiry records" />
          </div>
          {!expiryRes.isLoading && !expiryRes.errorMessage && expiryList.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No upcoming expiries" description="No compliance documents are expiring within the next 60 days." />
            </div>
          ) : !expiryRes.isLoading && !expiryRes.errorMessage ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[#10213A]">
                <tr><th className="px-4 py-2">Name</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Expiry</th><th className="px-4 py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
                {expiryList.map((d) => (
                  <tr key={d.id}>
                    <td className="px-4 py-2 font-medium">{d.name}</td>
                    <td className="px-4 py-2">{d.docType}</td>
                    <td className="px-4 py-2 font-mono">{d.expiryDate.slice(0, 10)}</td>
                    <td className="px-4 py-2 font-bold text-amber-600">{d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>
      )}

      {tab === "plans" && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((p) => {
              const isCurrent = ent?.planCode === p.code;
              return (
                <div key={p.code} className={`fp-card flex flex-col justify-between p-5 ${isCurrent ? "ring-2 ring-[#1D4ED8]" : ""}`}>
                  <div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold">{p.name}</h3>
                      {isCurrent && <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">Current</span>}
                    </div>
                    <div className="mt-3 text-3xl font-bold tabular-nums">A${p.price}<span className="text-xs font-normal text-slate-400"> / mo + GST</span></div>
                    <div className="mt-1 text-[11px] text-slate-500">Up to {p.maxVehicles} vehicles · {p.maxUsers} users</div>
                    <ul className="mt-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {p.features.map((f) => <li key={f} className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-[#22c55e]" />{f}</li>)}
                    </ul>
                  </div>
                  <div className="mt-5 space-y-1.5">
                    <button type="button" onClick={() => void startCheckout(p.code, "stripe")} className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B1E3B] py-2 text-xs font-semibold text-white cursor-pointer">
                      <CreditCard className="h-3.5 w-3.5" /> Stripe AU Checkout
                    </button>
                    {!isCurrent && (
                      <button type="button" onClick={() => void switchPlan(p.code)} className="w-full rounded-lg border border-slate-200 py-1.5 text-xs font-semibold cursor-pointer">
                        Switch &amp; Prorate
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]">
            <ShieldCheck className="h-4 w-4 text-[#22c55e]" /> Regional payment adapters ready: Stripe (AU · GST 10%), eSewa &amp; Khalti (Nepal · VAT 13%), Razorpay/UPI (India · GST 18%).
          </div>
        </section>
      )}

      {/* Declarative React print surface rendered only under @media print (zero HTML injection) */}
      {printInvoice && (
        <section className="fp-print-only" aria-label={`Printable tax invoice ${printInvoice.invoiceNumber}`}>
          <div style={{ background: "#0B1E3B", color: "#fff", padding: "18px 24px", borderRadius: "10px" }}>
            <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 700 }}>FleetPulse Australia — Tax Invoice</h1>
            <div style={{ marginTop: "4px", fontSize: "13px" }}>
              Invoice #{printInvoice.invoiceNumber} · Issued {printInvoice.issuedAt.slice(0, 10)}
            </div>
          </div>
          <table style={{ width: "100%", marginTop: "24px", borderCollapse: "collapse", fontSize: "14px" }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #cbd5e1" }}>
                <th align="left" style={{ padding: "8px 0" }}>Plan</th>
                <th align="right" style={{ padding: "8px 0" }}>Units</th>
                <th align="right" style={{ padding: "8px 0" }}>Subtotal</th>
                <th align="right" style={{ padding: "8px 0" }}>GST 10%</th>
                <th align="right" style={{ padding: "8px 0" }}>Total inc GST</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ padding: "12px 0" }}>{printInvoice.tariffPlanName}</td>
                <td align="right">{printInvoice.vehicleCount}</td>
                <td align="right">A${printInvoice.subtotalAud.toFixed(2)}</td>
                <td align="right">A${printInvoice.gstAud.toFixed(2)}</td>
                <td align="right"><strong>A${printInvoice.totalAud.toFixed(2)}</strong></td>
              </tr>
            </tbody>
          </table>
          <p style={{ marginTop: "28px", fontSize: "12px", color: "#475569" }}>
            Status: {printInvoice.status} · AU GST Tax Code txcd_10103001
          </p>
        </section>
      )}
    </AppShell>
  );
}
