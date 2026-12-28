"use client";

import { CreditCard } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { useApiResource } from "@/lib/use-api-resource";

interface ReconRes {
  cardTotalAud: number;
  cardTotalL: number;
  manualLedgerAud: number;
  varianceAud: number;
  mappingsCount: number;
  unmatchedCount: number;
  anomaliesCount: number;
  transactions: Array<{ id: string; provider: string; cardNumber: string; liters: number; amountAud: number; station: string | null; matchedStatus: string; transactionAt: string; vehicle: { registrationNumber: string } | null }>;
}

export default function FuelCardsPage() {
  const reconRes = useApiResource<ReconRes>("/api/fuel-cards/reconciliation");
  const providersRes = useApiResource<Array<{ code: string; name: string; mode: string }>>("/api/fuel-cards/providers");
  const data = reconRes.data;
  const providers = providersRes.data ?? [];

  const ready = reconRes.data !== undefined && !reconRes.errorMessage && !reconRes.isLoading;
  return (
    <AppShell title="Live Fuel Cards & Reconciliation" subtitle="Ampol, BP, Caltex, Viva, WEX & Fuelman mapping + variance auditing">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Fuel", href: "/fuel" }, { label: "Fuel Cards" }]} title="Fuel Cards & Reconciliation" badge="CSV Import" description="Compare imported fuel card statements against ledger/sensor consumption and spot unmatched cards or anomalies." />
      <ResourceStatusBanner resources={[reconRes, providersRes]} />
      <SummaryCardGrid columns={4} items={[
        { label: "Card Statement Total", value: ready && data ? `A$${data.cardTotalAud.toLocaleString()}` : "—", subtext: ready && data ? `${data.cardTotalL} L` : reconRes.errorMessage ? "Unavailable" : "Loading…", accent: "#0B1E3B", icon: CreditCard },
        { label: "Ledger Total", value: ready && data ? `A$${data.manualLedgerAud.toLocaleString()}` : "—", accent: "#1D4ED8" },
        { label: "Card Mappings", value: ready && data ? data.mappingsCount : "—", subtext: ready && data ? `${data.unmatchedCount} unmatched tx` : reconRes.errorMessage ? "Unavailable" : "Loading…", accent: "#22c55e" },
        { label: "Anomalies", value: ready && data ? data.anomaliesCount : "—", accent: "#ef4444" },
      ]} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {providers.map((p) => (
          <div key={p.code} className="fp-card p-3 text-xs"><div className="font-bold">{p.name}</div><div className="mt-1 text-[10px] text-slate-500 uppercase">{p.mode}</div></div>
        ))}
      </div>

      <DataTable title="Fuel Card Transactions" loading={reconRes.isLoading} error={reconRes.errorMessage} onRetry={() => void reconRes.retry()} rows={data?.transactions ?? []} columns={[
        { key: "p", header: "Provider", render: (r) => r.provider },
        { key: "c", header: "Card #", render: (r) => <span className="font-mono text-[11px]">{r.cardNumber}</span> },
        { key: "v", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "Unmatched" },
        { key: "s", header: "Station", render: (r) => r.station ?? "—" },
        { key: "l", header: "Litres", align: "right", render: (r) => r.liters },
        { key: "a", header: "Amount", align: "right", render: (r) => `A$${r.amountAud.toFixed(2)}` },
        { key: "m", header: "Status", render: (r) => r.matchedStatus },
      ]} />
    </AppShell>
  );
}
