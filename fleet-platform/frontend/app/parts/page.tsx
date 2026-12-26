"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

export default function PartsPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/settings/parts", (p: string) =>
    fuelFetchJson<Array<{ id: string; sku: string; name: string; category: string; unitPriceAud: number; stockQuantity: number; reorderLevel?: number }>>(p),
  );
  const rows = data ?? [];
  const lowStock = rows.filter((p) => p.stockQuantity <= (p.reorderLevel ?? 5)).length;

  return (
    <AppShell title="Parts Inventory" subtitle="Spare parts master, unit pricing & low-stock alerts">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Parts" }]} title="Parts Master" description="Track hardware trackers, harnesses, relays, sensors, and spare inventory." />
      <SummaryCardGrid columns={3} items={[
        { label: "Total SKUs", value: rows.length, accent: "#0B1E3B" },
        { label: "Low Stock Items", value: lowStock, accent: "#ef4444" },
        { label: "Stock Value (AUD)", value: `A$${rows.reduce((s, p) => s + p.unitPriceAud * p.stockQuantity, 0).toLocaleString()}`, accent: "#10B981" },
      ]} />
      <DataTable title="Parts Master" loading={isLoading} error={error?.message ?? null} onRetry={() => mutate()} rows={rows} columns={[
        { key: "sku", header: "SKU", render: (p) => <span className="font-mono text-[11px]">{p.sku}</span> },
        { key: "name", header: "Name", render: (p) => <span className="font-semibold">{p.name}</span> },
        { key: "cat", header: "Category", render: (p) => p.category },
        { key: "price", header: "Unit Price", align: "right", render: (p) => `A$${p.unitPriceAud.toFixed(2)}` },
        { key: "stock", header: "Stock", align: "right", render: (p) => <span className={p.stockQuantity <= (p.reorderLevel ?? 5) ? "font-bold text-red-700" : ""}>{p.stockQuantity}</span> },
      ]} />
    </AppShell>
  );
}
