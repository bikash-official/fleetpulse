"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

export default function ShipmentsPage() {
  const { data: shipments, isLoading, error, mutate } = useSWR("/api/shipments", (p: string) =>
    fuelFetchJson<Array<{ id: string; code: string; status: string; pickupAddress: string; deliveryAddress: string; deliveredAt: string | null; customer?: { name: string }; vehicle?: { registrationNumber: string } | null }>>(p),
  );
  const { data: customers } = useSWR("/api/shipments/customers", (p: string) =>
    fuelFetchJson<Array<{ id: string; name: string; email: string | null; phone: string | null }>>(p),
  );
  const rows = shipments ?? [];

  return (
    <AppShell title="Shipments & ePOD" subtitle="Customer deliveries, live status & proof-of-delivery records">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Shipments & ePOD" }]} title="Shipments & Customer Portal" description="Monitor customer deliveries, ePOD completion, and shipment accounts." />
      <SummaryCardGrid columns={4} items={[
        { label: "Total Customers", value: customers?.length ?? 0, accent: "#0B1E3B" },
        { label: "Total Shipments", value: rows.length, accent: "#1D4ED8" },
        { label: "Delivered (ePOD)", value: rows.filter((s) => s.status === "DELIVERED").length, accent: "#10B981" },
        { label: "In Transit / Pending", value: rows.filter((s) => s.status === "IN_TRANSIT" || s.status === "PENDING").length, accent: "#f59e0b" },
      ]} />
      <DataTable title="All Shipments" loading={isLoading} error={error?.message ?? null} onRetry={() => mutate()} rows={rows} columns={[
        { key: "code", header: "Code", render: (s) => <span className="font-mono text-[11px]">{s.code}</span> },
        { key: "cust", header: "Customer", render: (s) => s.customer?.name ?? "—" },
        { key: "veh", header: "Vehicle", render: (s) => s.vehicle?.registrationNumber ?? "—" },
        { key: "pick", header: "Pickup", render: (s) => s.pickupAddress },
        { key: "deliv", header: "Delivery", render: (s) => s.deliveryAddress },
        { key: "st", header: "Status", render: (s) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.status === "DELIVERED" ? "bg-emerald-100 text-emerald-800" : s.status === "FAILED" ? "bg-red-100 text-red-800" : "bg-blue-100 text-blue-800"}`}>{s.status}</span> },
      ]} />
    </AppShell>
  );
}
