"use client";

import useSWR from "swr";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface ExpenseRow {
  id: string;
  code: string | null;
  amountAud: number;
  approved: boolean;
  description: string | null;
  incurredAt: string;
  category: { name: string };
  vehicle: { registrationNumber: string; branchName: string } | null;
}

export default function ExpensesPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/expenses?page=1&pageSize=30", (p: string) =>
    fuelFetchJson<{ total: number; summary: { count: number; totalAud: number; budgetAud: number }; expenses: ExpenseRow[] }>(p),
  );
  const { data: analytics } = useSWR("/api/expenses/analytics", (p: string) =>
    fuelFetchJson<{ byCategory: Array<{ name: string; amountAud: number }>; byBranch: Array<{ name: string; amountAud: number }> }>(p),
  );

  const approve = async (id: string) => {
    await fuelFetchJson(`/api/expenses/${id}/approve`, { method: "POST" });
    await mutate();
  };

  return (
    <AppShell title="Expenses & Analytics" subtitle="Fleet operating costs, category/branch analytics & approval workflow">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Expenses" }]}
        title="Expense Management"
        description="Track vehicle, maintenance, and operational spend against budgets with manager approval history."
      />
      <SummaryCardGrid
        columns={3}
        items={[
          { label: "Total Expenses", value: data?.summary.count ?? 0, accent: "#0B1E3B" },
          { label: "Actual Spend (AUD)", value: `A$${(data?.summary.totalAud ?? 0).toLocaleString()}`, accent: "#1D4ED8" },
          { label: "Budget (AUD)", value: `A$${(data?.summary.budgetAud ?? 0).toLocaleString()}`, accent: "#10B981" },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Cost by Category (AUD)</h2>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.byCategory ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Bar dataKey="amountAud" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Cost by Branch (AUD)</h2>
          <div className="mt-3 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.byBranch ?? []}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                <Bar dataKey="amountAud" fill="#0B1E3B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <DataTable
        title="All Expenses"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        total={data?.total}
        rows={data?.expenses ?? []}
        columns={[
          { key: "code", header: "Code", render: (e) => <span className="font-mono text-[11px]">{e.code ?? e.id.slice(0, 8)}</span> },
          { key: "date", header: "Date", render: (e) => e.incurredAt.slice(0, 10) },
          { key: "cat", header: "Category", render: (e) => e.category.name },
          { key: "veh", header: "Vehicle", render: (e) => e.vehicle?.registrationNumber ?? "—" },
          { key: "desc", header: "Description", render: (e) => e.description ?? "—" },
          { key: "amt", header: "Amount (A$)", align: "right", render: (e) => `A$${e.amountAud.toFixed(2)}` },
          { key: "st", header: "Status", render: (e) => (e.approved ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">APPROVED</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">PENDING</span>) },
          { key: "act", header: "Action", align: "right", render: (e) => (!e.approved ? <button type="button" onClick={() => approve(e.id)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"><Check className="h-3 w-3" />Approve</button> : "—") },
        ]}
      />
    </AppShell>
  );
}
