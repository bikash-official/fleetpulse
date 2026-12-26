"use client";

import useSWR from "swr";
import { useState } from "react";
import { AlertCircle, Check, CreditCard, Download, FileText, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTableRows } from "@/components/ui/Skeleton";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

const fetcher = async (p: string) => {
  const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Request failed (HTTP ${res.status})`);
  }
  return res.json();
};

const PLANS = [
  { code: "PLAN-STARTER", name: "Starter", price: 49, maxVehicles: 25, maxUsers: 5, features: ["Live GPS 60s", "Activity Reports", "AU GST Invoices"] },
  { code: "PLAN-GROWTH", name: "Growth", price: 149, maxVehicles: 150, maxUsers: 20, features: ["Live GPS 30s", "NHVR E-Log", "PDF/XLSX/CSV Exports"] },
  { code: "PLAN-BUSINESS", name: "Business", price: 499, maxVehicles: 500, maxUsers: 50, features: ["Real-Time 10s", "EV BMS Suite", "REST API & Webhooks"] },
  { code: "PLAN-ENTERPRISE", name: "Enterprise", price: 1499, maxVehicles: 5000, maxUsers: 250, features: ["Unlimited Branches", "Cloud Video Queue", "Sydney SLA"] },
];

export default function InvoicesPage() {
  const [tab, setTab] = useState<"payment" | "postpaid" | "expiry" | "plans">("payment");
  const [feedback, setFeedback] = useState<string | null>(null);
  const { data: ent, error: entError, mutate: mutateEnt } = useSWR("/api/billing/entitlements", fetcher);
  const { data: rawInvoices, error: invError, isLoading: invLoading, mutate: mutateInv } = useSWR<Array<{ id: string; invoiceNumber: string; tariffPlanName: string; vehicleCount: number; subtotalAud: number; gstAud: number; totalAud: number; status: string; issuedAt: string }>>("/api/billing/invoices", fetcher);
  const { data: expiryDocs, error: expiryError, mutate: mutateExpiry } = useSWR("/api/documents?expiringDays=60", fetcher);

  const invoices = Array.isArray(rawInvoices) ? rawInvoices : [];
  const expiryList = Array.isArray(expiryDocs?.documents) ? expiryDocs.documents : [];

  const startCheckout = async (planCode: string, provider: string = "stripe") => {
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/billing/checkout`, {
        method: "POST",
        headers,
        body: JSON.stringify({ planCode, provider }),
      });
      if (!res.ok) throw new Error(`Checkout request failed (HTTP ${res.status})`);
      const data = await res.json();
      setFeedback(`Checkout session ready via ${data.provider} (${data.mode}) — Subtotal ${data.currency} ${data.subtotal} + Tax ${data.taxAmount} = ${data.total} (${data.taxCode}).`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Unable to start checkout right now.");
    }
  };

  const switchPlan = async (planCode: string) => {
    try {
      const headers = getAuthHeaders();
      headers.set("Content-Type", "application/json");
      const res = await fetch(`${API_BASE_URL}/api/billing/change-plan`, {
        method: "POST",
        headers,
        body: JSON.stringify({ planCode }),
      });
      if (!res.ok) throw new Error(`Plan update failed (HTTP ${res.status})`);
      const data = await res.json();
      setFeedback(`Plan updated to ${planCode}. Prorated AU GST invoice ${data.invoice.invoiceNumber} issued (A$${data.invoice.totalAud.toFixed(2)}).`);
      await Promise.all([mutateEnt(), mutateInv()]);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Unable to update plan right now.");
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

      {(entError || invError) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            Unable to load billing data: {(invError ?? entError)?.message}
          </span>
          <button
            type="button"
            onClick={() => void Promise.all([mutateEnt(), mutateInv(), mutateExpiry()])}
            className="rounded-lg bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {feedback && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">{feedback}</div>}

      <div className="flex flex-wrap gap-2 text-xs">
        {[
          ["payment", "Payment Details"],
          ["postpaid", "Postpaid Billing History"],
          ["expiry", "Object Expiry Log"],
          ["plans", "Upgrade / Plans"],
        ].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setTab(id as typeof tab)} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === id ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>
            {label}
          </button>
        ))}
      </div>

      {(tab === "payment" || tab === "postpaid") && (
        <section className="fp-card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-xs font-bold dark:border-[#1E3354]">
            <FileText className="h-4 w-4 text-[#1D4ED8]" /> {tab === "payment" ? "Payment Details (AU Tax Invoices)" : "Postpaid Billing History"}
          </div>
          {invLoading ? (
            <SkeletonTableRows rows={4} />
          ) : invoices.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No invoices available"
                description={invError ? "Reconnect to the FleetPulse API and retry." : "Issued tax invoices will appear here once billed."}
              />
            </div>
          ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#10213A]">
              <tr>
                <th className="px-4 py-2.5">Invoice #</th>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5 text-right">Units</th>
                <th className="px-4 py-2.5 text-right">Subtotal (A$)</th>
                <th className="px-4 py-2.5 text-right">GST 10% (A$)</th>
                <th className="px-4 py-2.5 text-right">Total inc GST</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Issued</th>
                <th className="px-4 py-2.5 text-right">PDF</th>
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
                  <td className="px-4 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${i.status === "PAID" ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{i.status}</span></td>
                  <td className="px-4 py-2 font-mono text-slate-400">{i.issuedAt.slice(0, 10)}</td>
                  <td className="px-4 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        const win = window.open("", "_blank", "width=760,height=640");
                        if (!win) return;
                        win.document.write(`<html><head><title>Tax Invoice ${i.invoiceNumber}</title></head><body style="font-family:Inter,Arial,sans-serif;padding:32px;color:#0f172a"><div style="background:#0B1E3B;color:#fff;padding:18px 24px;border-radius:10px"><h1 style="margin:0;font-size:20px">FleetPulse Australia — Tax Invoice</h1><div>Invoice #${i.invoiceNumber} · Issued ${i.issuedAt.slice(0, 10)}</div></div><table style="width:100%;margin-top:24px;border-collapse:collapse;font-size:14px"><tr><th align="left">Plan</th><th align="right">Units</th><th align="right">Subtotal</th><th align="right">GST 10%</th><th align="right">Total inc GST</th></tr><tr><td style="padding:12px 0">${i.tariffPlanName}</td><td align="right">${i.vehicleCount}</td><td align="right">A$${i.subtotalAud.toFixed(2)}</td><td align="right">A$${i.gstAud.toFixed(2)}</td><td align="right"><strong>A$${i.totalAud.toFixed(2)}</strong></td></tr></table><p style="margin-top:28px;font-size:12px;color:#475569">Status: ${i.status} · AU GST Tax Code txcd_10103001</p></body></html>`);
                        win.document.close();
                        win.print();
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                    >
                      <Download className="h-3 w-3" /> PDF
                    </button>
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
          {expiryError ? (
            <div className="p-6 text-xs text-red-700">Unable to load expiry records ({expiryError.message}).</div>
          ) : expiryList.length === 0 ? (
            <div className="p-4"><EmptyState title="No upcoming expiries" description="No compliance documents are expiring within the next 60 days." /></div>
          ) : (
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#10213A]"><tr><th className="px-4 py-2">Name</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Expiry</th><th className="px-4 py-2">Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1E3354]">
              {expiryList.map((d: { id: string; name: string; docType: string; expiryDate: string; status: string }) => (
                <tr key={d.id}><td className="px-4 py-2 font-medium">{d.name}</td><td className="px-4 py-2">{d.docType}</td><td className="px-4 py-2 font-mono">{d.expiryDate.slice(0, 10)}</td><td className="px-4 py-2 font-bold text-amber-600">{d.status}</td></tr>
              ))}
            </tbody>
          </table>
          )}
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
    </AppShell>
  );
}
