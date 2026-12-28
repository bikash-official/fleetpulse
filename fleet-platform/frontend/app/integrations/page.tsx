"use client";

import Link from "next/link";
import { useState } from "react";
import { CreditCard, Plus, Route, Trash2, Webhook } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface FuelCardRow { id: string; provider: string; cardNumber: string; liters: number; amountAud: number; station: string | null; matchedStatus: string; transactionAt: string; vehicle: { registrationNumber: string } | null; }
interface TollRow { id: string; provider: string; tagNumber: string; gantry: string; amountAud: number; crossedAt: string; allocated: boolean; vehicle: { registrationNumber: string } | null; }
interface ZapRow { id: string; eventType: string; targetUrl: string; active: boolean; }

export default function IntegrationsPage() {
  const cardsRes = useApiResource<FuelCardRow[]>("/api/integrations/fuel-cards");
  const tollsRes = useApiResource<TollRow[]>("/api/integrations/tolls");
  const zapsRes = useApiResource<ZapRow[]>("/api/integrations/zapier/subscriptions");
  const cards = cardsRes.data ?? [];
  const tolls = tollsRes.data ?? [];
  const zaps = zapsRes.data ?? [];

  const [eventType, setEventType] = useState("NEW_ALERT");
  const [targetUrl, setTargetUrl] = useState("");
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const addZap = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fuelFetchJson("/api/integrations/zapier/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, targetUrl }),
      });
      setTargetUrl("");
      setMsg({ tone: "success", text: "Zapier webhook subscription saved." });
      await zapsRes.mutate();
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Invalid Zapier URL (must start with https://)." });
    }
  };

  const reconcileCard = async (id: string) => {
    try {
      await fuelFetchJson(`/api/integrations/fuel-cards/${id}/reconcile`, { method: "POST" });
      setMsg({ tone: "success", text: "Fuel card transaction reconciled." });
      await cardsRes.mutate();
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Unable to reconcile transaction." });
    }
  };

  const deleteZap = async (id: string) => {
    try {
      await fuelFetchJson(`/api/integrations/zapier/subscriptions/${id}`, { method: "DELETE" });
      setMsg({ tone: "success", text: "Zapier webhook subscription removed." });
      await zapsRes.mutate();
    } catch (err) {
      setMsg({ tone: "error", text: err instanceof Error ? err.message : "Unable to remove webhook subscription." });
    }
  };

  return (
    <AppShell title="Integrations & Marketplace" subtitle="AU fuel cards, toll roads, Xero/MYOB accounting & Zapier automation hooks">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Integrations" }]}
        title="Integrations Marketplace"
        badge="AU Ready"
        description="Connect Ampol/BP/Caltex/Viva fuel cards, Linkt/E-Toll/NorthConnex tolls, accounting sync, and Zapier triggers."
        actions={
          <Link href="/settings/billing" className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white">Xero / MYOB Setup</Link>
        }
      />

      <ResourceStatusBanner resources={[cardsRes, tollsRes, zapsRes]} title="Unable to load integration data" />
      {msg && (
        <div
          role={msg.tone === "error" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-2 text-xs font-medium ${
            msg.tone === "error"
              ? "border-red-200 bg-red-50 text-red-900 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-100"
              : "border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-100"
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="fp-card p-5 text-xs"><CreditCard className="h-5 w-5 text-[#1D4ED8]" /><h3 className="mt-2 font-bold">AU Fuel Cards</h3><p className="mt-1 text-slate-500">Ampol Cardlock · BP · Caltex · Viva Energy ({cards.length} imported)</p></div>
        <div className="fp-card p-5 text-xs"><Route className="h-5 w-5 text-[#22c55e]" /><h3 className="mt-2 font-bold">Toll Roads</h3><p className="mt-1 text-slate-500">Linkt · E-Toll · NorthConnex ({tolls.length} crossings)</p></div>
        <div className="fp-card p-5 text-xs"><Webhook className="h-5 w-5 text-[#f59e0b]" /><h3 className="mt-2 font-bold">Zapier &amp; Accounting</h3><p className="mt-1 text-slate-500">Xero · MYOB · {zaps.length} active Zapier hooks</p></div>
      </div>

      <DataTable
        title="Fuel Card Transactions"
        loading={cardsRes.isLoading}
        error={cardsRes.errorMessage}
        onRetry={() => void cardsRes.retry()}
        rows={cards}
        emptyTitle="No fuel card transactions imported"
        emptyDescription="Connect Ampol, BP, Caltex, or Viva Energy feeds to reconcile transactions."
        columns={[
          { key: "p", header: "Provider", render: (r) => r.provider },
          { key: "c", header: "Card #", render: (r) => <span className="font-mono text-[11px]">{r.cardNumber}</span> },
          { key: "v", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "Unmatched" },
          { key: "s", header: "Station", render: (r) => r.station ?? "—" },
          { key: "l", header: "Litres", align: "right", render: (r) => r.liters },
          { key: "a", header: "Amount", align: "right", render: (r) => `A$${r.amountAud.toFixed(2)}` },
          { key: "m", header: "Status", render: (r) => r.matchedStatus },
          { key: "act", header: "Action", align: "right", render: (r) => r.matchedStatus !== "RECONCILED" ? <button type="button" onClick={() => void reconcileCard(r.id)} className="rounded bg-[#0B1E3B] px-2 py-1 text-[10px] font-bold text-white cursor-pointer">Reconcile</button> : "Done" },
        ]}
      />

      <DataTable
        title="Toll Road Transactions"
        loading={tollsRes.isLoading}
        error={tollsRes.errorMessage}
        onRetry={() => void tollsRes.retry()}
        rows={tolls}
        emptyTitle="No toll crossings recorded"
        emptyDescription="Linkt, E-Toll, and NorthConnex crossings will appear here once synced."
        columns={[
          { key: "p", header: "Provider", render: (r) => r.provider },
          { key: "t", header: "Tag", render: (r) => <span className="font-mono text-[11px]">{r.tagNumber}</span> },
          { key: "g", header: "Gantry", render: (r) => r.gantry },
          { key: "v", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "Unallocated" },
          { key: "a", header: "Amount", align: "right", render: (r) => `A$${r.amountAud.toFixed(2)}` },
          { key: "d", header: "Crossed", render: (r) => r.crossedAt.slice(0, 16).replace("T", " ") },
        ]}
      />

      <section className="fp-card space-y-3 p-5 text-xs">
        <h2 className="text-sm font-bold">Zapier Webhook Triggers</h2>
        <form onSubmit={(e) => void addZap(e)} className="flex flex-wrap gap-2">
          <select value={eventType} onChange={(e) => setEventType(e.target.value)} className="rounded-lg border px-2.5 py-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
            <option value="NEW_ALERT">New Alert</option>
            <option value="NEW_TRIP">New Trip</option>
            <option value="NEW_FUEL_RECORD">New Fuel Record</option>
          </select>
          <input required value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://hooks.zapier.com/hooks/catch/..." className="flex-1 min-w-[240px] rounded-lg border px-3 py-1.5 font-mono dark:border-[#1E3354] dark:bg-[#10213A]" />
          <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white cursor-pointer"><Plus className="h-3.5 w-3.5" /> Subscribe</button>
        </form>
        {!zapsRes.isLoading && !zapsRes.errorMessage && zaps.length === 0 ? (
          <EmptyState
            title="No Zapier webhook subscriptions"
            description="Add an HTTPS webhook endpoint above to stream FleetPulse events to Zapier or Make."
          />
        ) : (
          <div className="space-y-1.5">
            {zaps.map((z) => (
              <div key={z.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 dark:bg-[#10213A]">
                <span><strong>{z.eventType}</strong> → <span className="font-mono text-[11px]">{z.targetUrl}</span></span>
                <button type="button" aria-label={`Delete webhook ${z.eventType}`} onClick={() => void deleteZap(z.id)} className="text-red-600 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
