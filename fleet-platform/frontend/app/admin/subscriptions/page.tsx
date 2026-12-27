"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface SubResponse {
  plans: Array<{ id: string; code: string; name: string; monthlyPriceAud: number }>;
  subscriptions: Array<{ id: string; name: string; planCode: string; billingStatus: string; isActive: boolean; currency: string; vehicles: number; mrrAud: number }>;
  invoices: Array<{ id: string; invoiceNumber: string; totalAud: number; status: string; issuedAt: string; tenant: { name: string } }>;
}

export default function AdminSubscriptionsPage() {
  const { data, isLoading, error, mutate } = useSWR<SubResponse>(
    "/api/admin/subscriptions",
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const totalMrr = (data?.subscriptions ?? []).reduce((s, x) => s + x.mrrAud, 0);
  const unpaid = (data?.invoices ?? []).filter((i) => i.status !== "PAID").length;

  return (
    <AppShell title="Back Office · Subscriptions" subtitle="Plans, customer subscriptions, invoices & payment status">
      <PageHeader breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Subscriptions" }]} title="Subscriptions & Billing" />
      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Tariff Plans", value: data?.plans.length ?? 0, accent: "#0B1E3B" },
          { label: "Subscriptions", value: data?.subscriptions.length ?? 0, accent: "#1D4ED8" },
          { label: "MRR (AUD)", value: `A$${totalMrr.toLocaleString()}`, accent: "#22c55e" },
          { label: "Unpaid Invoices", value: unpaid, accent: "#f59e0b" },
        ]}
      />
      <DataTable
        title="Customer Subscriptions"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.subscriptions ?? []}
        columns={[
          { key: "name", header: "Workspace", render: (s) => <span className="font-semibold">{s.name}</span> },
          { key: "plan", header: "Plan", render: (s) => s.planCode },
          { key: "veh", header: "Vehicles", align: "right", render: (s) => s.vehicles },
          { key: "mrr", header: "MRR", align: "right", render: (s) => `A$${s.mrrAud}` },
          { key: "status", header: "Status", render: (s) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${s.isActive ? "bg-emerald-50 text-emerald-700" : "bg-red-100 text-red-700"}`}>{s.billingStatus}</span> },
        ]}
      />
      <DataTable
        title="Recent Invoices & Transactions"
        loading={isLoading}
        rows={data?.invoices ?? []}
        columns={[
          { key: "inv", header: "Invoice #", render: (i) => <span className="font-mono text-[11px]">{i.invoiceNumber}</span> },
          { key: "tenant", header: "Tenant", render: (i) => i.tenant.name },
          { key: "amt", header: "Total (AUD)", align: "right", render: (i) => `A$${i.totalAud.toFixed(2)}` },
          { key: "date", header: "Issued", render: (i) => i.issuedAt.slice(0, 10) },
          { key: "status", header: "Payment Status", render: (i) => <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-bold">{i.status}</span> },
        ]}
      />
    </AppShell>
  );
}
