"use client";

import useSWR from "swr";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { fuelFetchJson } from "@/lib/fuel-api";

export default function VendorsPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/settings/vendors", (p: string) =>
    fuelFetchJson<Array<{ id: string; code: string; name: string; contactName: string | null; email: string | null; phone: string | null; serviceType: string }>>(p),
  );
  return (
    <AppShell title="Vendors" subtitle="Service, hardware, fuel & maintenance suppliers">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Vendors" }]} title="Vendor Directory" description="Manage suppliers providing telematics hardware, workshops, SIMs, and fleet services." />
      <DataTable title="All Vendors" loading={isLoading} error={error?.message ?? null} onRetry={() => mutate()} rows={data ?? []} columns={[
        { key: "code", header: "Code", render: (v) => <span className="font-mono text-[11px]">{v.code}</span> },
        { key: "name", header: "Name", render: (v) => <span className="font-semibold">{v.name}</span> },
        { key: "type", header: "Service Type", render: (v) => v.serviceType },
        { key: "contact", header: "Contact", render: (v) => v.contactName ?? "—" },
        { key: "email", header: "Email", render: (v) => v.email ?? "—" },
        { key: "phone", header: "Phone", render: (v) => v.phone ?? "—" },
      ]} />
    </AppShell>
  );
}
