"use client";

import useSWR from "swr";
import { Package } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface PartRow { id: string; sku: string; name: string; category: string; unitPriceAud: number; stockQuantity: number; reorderLevel: number; belowReorder: boolean; location: string | null; supplier: { name: string } | null; }
interface PoRow { id: string; code: string; totalCost: number; status: string; orderedAt: string | null; supplier: { name: string }; }

export default function PartsInventoryPage() {
  const { data: parts = [], mutate: mutateParts } = useSWR<PartRow[]>("/api/work-orders/parts", fuelFetchJson);
  const { data: pos = [], mutate: mutatePos } = useSWR<PoRow[]>("/api/work-orders/purchase-orders", fuelFetchJson);

  const reorder = async (partId: string) => {
    await fuelFetchJson("/api/work-orders/purchase-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ partId, quantity: 10 }),
    });
    await mutatePos();
  };

  const adjust = async (id: string, delta: number) => {
    await fuelFetchJson(`/api/work-orders/parts/${id}/adjust`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delta }),
    });
    await mutateParts();
  };

  const lowStock = parts.filter((p) => p.belowReorder).length;

  return (
    <AppShell title="Parts Inventory & Purchase Orders" subtitle="Stock levels, reorder threshold alerts & supplier POs">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Parts Inventory" }]} title="Parts Inventory & POs" badge="Workshop" description="Monitor stock levels, flag low-stock SKUs, and issue purchase orders directly to suppliers." />
      <SummaryCardGrid columns={3} items={[
        { label: "Tracked SKUs", value: parts.length, accent: "#0B1E3B", icon: Package },
        { label: "Low-Stock Alerts", value: lowStock, accent: "#ef4444" },
        { label: "Purchase Orders", value: pos.length, accent: "#1D4ED8" },
      ]} />

      <DataTable title="Parts Stock Levels" rows={parts} columns={[
        { key: "sku", header: "SKU", render: (r) => <span className="font-mono font-semibold">{r.sku}</span> },
        { key: "name", header: "Part", render: (r) => r.name },
        { key: "stk", header: "Stock", align: "right", render: (r) => <span className={r.belowReorder ? "font-bold text-red-600" : ""}>{r.stockQuantity} / {r.reorderLevel}</span> },
        { key: "prc", header: "Unit (A$)", align: "right", render: (r) => `A$${r.unitPriceAud.toFixed(2)}` },
        { key: "act", header: "Actions", align: "right", render: (r) => (
          <div className="inline-flex gap-1">
            <button type="button" onClick={() => void adjust(r.id, 1)} className="rounded border px-1.5 py-0.5 text-[10px] cursor-pointer">+1</button>
            <button type="button" onClick={() => void reorder(r.id)} className="rounded bg-[#0B1E3B] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Order 10</button>
          </div>
        )},
      ]} />

      <DataTable title="Purchase Orders" rows={pos} columns={[
        { key: "c", header: "PO #", render: (r) => <span className="font-mono font-bold">{r.code}</span> },
        { key: "s", header: "Supplier", render: (r) => r.supplier.name },
        { key: "t", header: "Total", align: "right", render: (r) => `A$${r.totalCost.toFixed(2)}` },
        { key: "st", header: "Status", render: (r) => r.status },
      ]} />
    </AppShell>
  );
}
