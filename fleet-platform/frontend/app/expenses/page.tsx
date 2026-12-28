"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Check } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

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

interface ExpensesListRes {
  total: number;
  summary: { count: number; totalAud: number; budgetAud: number };
  expenses: ExpenseRow[];
}

interface ExpensesAnalyticsRes {
  byCategory: Array<{ name: string; amountAud: number }>;
  byBranch: Array<{ name: string; amountAud: number }>;
}

export default function ExpensesPage() {
  const expensesRes = useApiResource<ExpensesListRes>("/api/expenses?page=1&pageSize=30");
  const analyticsRes = useApiResource<ExpensesAnalyticsRes>("/api/expenses/analytics");
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const data = expensesRes.data;
  const analytics = analyticsRes.data;
  const byCategory = analytics?.byCategory ?? [];
  const byBranch = analytics?.byBranch ?? [];

  const approve = async (id: string) => {
    setFeedback(null);
    try {
      await fuelFetchJson(`/api/expenses/${id}/approve`, { method: "POST" });
      setFeedback({ tone: "success", text: "Expense approved." });
      await Promise.all([expensesRes.mutate(), analyticsRes.mutate()]);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to approve expense right now.",
      });
    }
  };

  return (
    <AppShell title="Expenses & Analytics" subtitle="Fleet operating costs, category/branch analytics & approval workflow">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Expenses" }]}
        title="Expense Management"
        description="Track vehicle, maintenance, and operational spend against budgets with manager approval history."
      />
      <ResourceStatusBanner resources={[expensesRes, analyticsRes]} title="Unable to load expense data" />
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
            {byCategory.length === 0 ? (
              <EmptyState
                title={analyticsRes.errorMessage ? "Category analytics unavailable" : "No category spend recorded"}
                description={analyticsRes.errorMessage ?? "Expenses grouped by category will plot here."}
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byCategory}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                  <Bar dataKey="amountAud" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="fp-card p-5">
          <h2 className="text-sm font-semibold">Cost by Branch (AUD)</h2>
          <div className="mt-3 h-56">
            {byBranch.length === 0 ? (
              <EmptyState
                title={analyticsRes.errorMessage ? "Branch analytics unavailable" : "No branch spend recorded"}
                description={analyticsRes.errorMessage ?? "Expenses grouped by branch will plot here."}
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byBranch}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip unit=" AUD" />} />
                  <Bar dataKey="amountAud" fill="#0B1E3B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      <DataTable
        title="All Expenses"
        loading={expensesRes.isLoading}
        error={expensesRes.errorMessage}
        onRetry={() => void expensesRes.retry()}
        total={data?.total}
        rows={data?.expenses ?? []}
        emptyTitle="No expenses recorded"
        emptyDescription="Operating expenses will appear here once submitted."
        columns={[
          { key: "code", header: "Code", render: (e) => <span className="font-mono text-[11px]">{e.code ?? e.id.slice(0, 8)}</span> },
          { key: "date", header: "Date", render: (e) => e.incurredAt.slice(0, 10) },
          { key: "cat", header: "Category", render: (e) => e.category.name },
          { key: "veh", header: "Vehicle", render: (e) => e.vehicle?.registrationNumber ?? "—" },
          { key: "desc", header: "Description", render: (e) => e.description ?? "—" },
          { key: "amt", header: "Amount (A$)", align: "right", render: (e) => `A$${e.amountAud.toFixed(2)}` },
          { key: "st", header: "Status", render: (e) => (e.approved ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">APPROVED</span> : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">PENDING</span>) },
          { key: "act", header: "Action", align: "right", render: (e) => (!e.approved ? <button type="button" onClick={() => void approve(e.id)} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[10px] font-semibold text-white cursor-pointer"><Check className="h-3 w-3" />Approve</button> : "—") },
        ]}
      />
    </AppShell>
  );
}
