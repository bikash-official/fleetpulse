"use client";

import Link from "next/link";
import { useState } from "react";
import { CreditCard, Plus, RefreshCw, Route, Trash2, Users, Webhook } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface FuelCardRow {
  id: string;
  provider: string;
  cardNumber: string;
  liters: number;
  amountAud: number;
  station: string | null;
  matchedStatus: string;
  transactionAt: string;
  vehicle: { registrationNumber: string } | null;
}
interface TollRow {
  id: string;
  provider: string;
  tagNumber: string;
  gantry: string;
  amountAud: number;
  crossedAt: string;
  allocated: boolean;
  vehicle: { registrationNumber: string } | null;
}
interface ZapRow {
  id: string;
  eventType: string;
  targetUrl: string;
  active: boolean;
  updatedAt?: string;
}
interface AccountingProviderStatus {
  provider: string;
  configured: boolean;
  mode: string;
  connected: boolean;
  autoSync: boolean;
  lastSyncedAt: string | null;
  requiredEnvVars: string[];
}
interface AccountingStatusRes {
  connections: AccountingProviderStatus[];
}
interface ProviderCatalogItem {
  code: string;
  category: string;
  name: string;
  status: string;
  apiAvailable: boolean;
  connected?: boolean;
  activeSubscriptions?: number;
  lastSyncedAt?: string | null;
  note: string;
}
interface OverviewRes {
  counts: {
    fuelCardTransactions: number;
    tollTransactions: number;
    zapierSubscriptions: number;
    drivers: number;
  };
  lastActivity: {
    fuelCards: string | null;
    tolls: string | null;
    zapier: string | null;
  };
  providers: ProviderCatalogItem[];
}
interface DriverRow {
  id: string;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  CSV_IMPORT_ONLY: {
    label: "CSV Import Only",
    cls: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200",
  },
  PRICING_API_ONLY: {
    label: "Pricing API Only",
    cls: "bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200",
  },
  PENDING_ADAPTER: {
    label: "Adapter Pending",
    cls: "bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  },
  PENDING_CREDENTIALS: {
    label: "Pending Credentials",
    cls: "bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  },
  OAUTH_READY: {
    label: "OAuth Pending Exchange",
    cls: "bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200",
  },
  SUBSCRIPTIONS_ONLY: {
    label: "Dispatch Pending",
    cls: "bg-amber-50 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  },
};

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "Never synced";
  return iso.slice(0, 16).replace("T", " ") + " UTC";
}

function fmtCount(
  ready: boolean,
  errorMessage: string | null,
  isLoading: boolean,
  count: number,
  suffix: string,
): string {
  if (errorMessage) return "Unavailable";
  if (isLoading || !ready) return "Loading…";
  return `${count} ${suffix}`;
}

export default function IntegrationsPage() {
  const overviewRes = useApiResource<OverviewRes>("/api/integrations/overview");
  const cardsRes = useApiResource<FuelCardRow[]>("/api/integrations/fuel-cards");
  const tollsRes = useApiResource<TollRow[]>("/api/integrations/tolls");
  const zapsRes = useApiResource<ZapRow[]>("/api/integrations/zapier/subscriptions");
  const acctRes = useApiResource<AccountingStatusRes>("/api/accounting/status");
  const driversRes = useApiResource<DriverRow[]>("/api/drivers-v2");

  const cards = cardsRes.data ?? [];
  const tolls = tollsRes.data ?? [];
  const zaps = zapsRes.data ?? [];
  const providers = overviewRes.data?.providers ?? [];
  const acctConns = acctRes.data?.connections ?? [];
  const drivers = driversRes.data ?? [];

  const [eventType, setEventType] = useState("NEW_ALERT");
  const [targetUrl, setTargetUrl] = useState("");
  const [savingZap, setSavingZap] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const retryAll = () => {
    void Promise.all([
      overviewRes.retry(),
      cardsRes.retry(),
      tollsRes.retry(),
      zapsRes.retry(),
      acctRes.retry(),
      driversRes.retry(),
    ]);
  };

  const addZap = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingZap(true);
    setMsg(null);
    try {
      await fuelFetchJson("/api/integrations/zapier/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, targetUrl }),
      });
      setTargetUrl("");
      setMsg({
        tone: "success",
        text: "Zapier webhook subscription saved. Note: automatic event dispatch worker is pending wiring.",
      });
      await Promise.all([zapsRes.mutate(), overviewRes.mutate()]);
    } catch (err) {
      setMsg({
        tone: "error",
        text: err instanceof Error ? err.message : "Invalid Zapier URL (must start with https://).",
      });
    } finally {
      setSavingZap(false);
    }
  };

  const reconcileCard = async (id: string) => {
    setMsg(null);
    try {
      await fuelFetchJson(`/api/integrations/fuel-cards/${id}/reconcile`, { method: "POST" });
      setMsg({ tone: "success", text: "Fuel card transaction reconciled." });
      await cardsRes.mutate();
    } catch (err) {
      setMsg({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to reconcile transaction.",
      });
    }
  };

  const deleteZap = async (id: string) => {
    setMsg(null);
    try {
      await fuelFetchJson(`/api/integrations/zapier/subscriptions/${id}`, { method: "DELETE" });
      setMsg({ tone: "success", text: "Zapier webhook subscription removed." });
      await Promise.all([zapsRes.mutate(), overviewRes.mutate()]);
    } catch (err) {
      setMsg({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to remove webhook subscription.",
      });
    }
  };

  const acctSummary = acctRes.errorMessage
    ? "Xero / MYOB status unavailable"
    : acctRes.isLoading
      ? "Checking Xero / MYOB…"
      : acctConns
          .map((c) => `${c.provider}: ${c.connected ? "Connected" : c.configured ? "OAuth ready" : "Pending creds"}`)
          .join(" · ") || "Xero / MYOB not configured";

  return (
    <AppShell
      title="Integrations & Marketplace"
      subtitle="AU fuel cards, toll roads, Xero/MYOB accounting & Zapier automation hooks"
    >
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Integrations" }]}
        title="Integrations Marketplace"
        badge="AU Feeds & Status"
        description="Live backend status for Ampol/BP/Caltex/Viva fuel cards, Linkt/E-Toll/NorthConnex tolls, Xero/MYOB accounting, drivers, and Zapier hooks."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={retryAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh All
            </button>
            <Link
              href="/settings/billing"
              className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F]"
            >
              Billing Settings
            </Link>
          </div>
        }
      />

      <ResourceStatusBanner
        resources={[overviewRes, cardsRes, tollsRes, zapsRes, acctRes, driversRes]}
        title="Unable to load integration data"
      />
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="fp-card p-5 text-xs">
          <CreditCard className="h-5 w-5 text-[#1D4ED8]" aria-hidden="true" />
          <h2 className="mt-2 font-bold text-slate-900 dark:text-white">AU Fuel Cards</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            {fmtCount(cardsRes.data !== undefined, cardsRes.errorMessage, cardsRes.isLoading, cards.length, "imported")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Last activity: {overviewRes.errorMessage ? "—" : fmtDate(overviewRes.data?.lastActivity.fuelCards)}
          </p>
        </div>

        <div className="fp-card p-5 text-xs">
          <Route className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="mt-2 font-bold text-slate-900 dark:text-white">Toll Roads</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            {fmtCount(tollsRes.data !== undefined, tollsRes.errorMessage, tollsRes.isLoading, tolls.length, "crossings")}
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Last activity: {overviewRes.errorMessage ? "—" : fmtDate(overviewRes.data?.lastActivity.tolls)}
          </p>
        </div>

        <div className="fp-card p-5 text-xs">
          <Webhook className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <h2 className="mt-2 font-bold text-slate-900 dark:text-white">Accounting &amp; Zapier</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-300">{acctSummary}</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Zapier hooks: {fmtCount(zapsRes.data !== undefined, zapsRes.errorMessage, zapsRes.isLoading, zaps.length, "saved")}
          </p>
        </div>

        <div className="fp-card p-5 text-xs">
          <Users className="h-5 w-5 text-indigo-700" aria-hidden="true" />
          <h2 className="mt-2 font-bold text-slate-900 dark:text-white">Drivers Directory</h2>
          <p className="mt-1 text-slate-600 dark:text-slate-300">
            {fmtCount(driversRes.data !== undefined, driversRes.errorMessage, driversRes.isLoading, drivers.length, "drivers")}
          </p>
          <Link href="/drivers" className="mt-1 inline-block text-[11px] font-semibold text-[#1D4ED8] hover:underline">
            Open Drivers →
          </Link>
        </div>
      </div>

      <section className="fp-card space-y-3 p-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Provider Integration Status</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Honest live readiness reported directly by the backend — unconfigured connectors are never shown as connected.
            </p>
          </div>
          {overviewRes.errorMessage && (
            <button
              type="button"
              onClick={() => void overviewRes.retry()}
              className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
            >
              Retry Status
            </button>
          )}
        </div>
        {overviewRes.isLoading ? (
          <LoadingSkeleton rows={3} columns={3} />
        ) : overviewRes.errorMessage ? (
          <ErrorState
            title="Provider status unavailable"
            message={overviewRes.errorMessage}
            onRetry={() => void overviewRes.retry()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {providers.map((p) => {
              const badge = STATUS_BADGE[p.status] ?? {
                label: p.status,
                cls: "bg-slate-100 text-slate-800",
              };
              return (
                <div
                  key={p.code}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-3.5 dark:border-[#1E3354] dark:bg-[#0B1E3B]/40"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white">{p.name}</div>
                        <div className="text-[10px] uppercase tracking-wide text-slate-500">
                          {p.category.replace("_", " ")}
                        </div>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-300">{p.note}</p>
                  </div>
                  {p.lastSyncedAt !== undefined && (
                    <div className="mt-2 border-t border-slate-100 pt-2 text-[10px] text-slate-500 dark:border-[#1E3354]">
                      Last sync: {fmtDate(p.lastSyncedAt)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <DataTable
        title="Fuel Card Transactions"
        loading={cardsRes.isLoading}
        error={cardsRes.errorMessage}
        onRetry={() => void cardsRes.retry()}
        rows={cards}
        emptyTitle="No fuel card transactions imported"
        emptyDescription="Import Ampol, BP, Caltex, or Viva Energy CSV statements to reconcile transactions."
        columns={[
          { key: "p", header: "Provider", render: (r) => r.provider },
          { key: "c", header: "Card #", render: (r) => <span className="font-mono text-[11px]">{r.cardNumber}</span> },
          { key: "v", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "Unmatched" },
          { key: "s", header: "Station", render: (r) => r.station ?? "—" },
          { key: "l", header: "Litres", align: "right", render: (r) => r.liters },
          { key: "a", header: "Amount", align: "right", render: (r) => `A$${r.amountAud.toFixed(2)}` },
          { key: "m", header: "Status", render: (r) => r.matchedStatus },
          {
            key: "act",
            header: "Action",
            align: "right",
            render: (r) =>
              r.matchedStatus !== "RECONCILED" ? (
                <button
                  type="button"
                  onClick={() => void reconcileCard(r.id)}
                  className="rounded bg-[#0B1E3B] px-2 py-1 text-[10px] font-bold text-white cursor-pointer"
                >
                  Reconcile
                </button>
              ) : (
                "Done"
              ),
          },
        ]}
      />

      <DataTable
        title="Toll Road Transactions"
        loading={tollsRes.isLoading}
        error={tollsRes.errorMessage}
        onRetry={() => void tollsRes.retry()}
        rows={tolls}
        emptyTitle="No toll crossings recorded"
        emptyDescription="Import Linkt, E-Toll, or NorthConnex CSV statements to allocate crossings to vehicles."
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
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">Zapier Webhook Triggers</h2>
          <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            Save HTTPS subscriptions for New Alert, New Trip, or New Fuel Record events. Private/loopback hosts are blocked. Outbound event dispatch worker is pending wiring.
          </p>
        </div>

        <form onSubmit={(e) => void addZap(e)} className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="zapier-event-type" className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Event Trigger
            </label>
            <select
              id="zapier-event-type"
              value={eventType}
              onChange={(e) => setEventType(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-slate-900 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
            >
              <option value="NEW_ALERT">New Alert</option>
              <option value="NEW_TRIP">New Trip</option>
              <option value="NEW_FUEL_RECORD">New Fuel Record</option>
            </select>
          </div>
          <div className="flex flex-1 min-w-[240px] flex-col gap-1">
            <label htmlFor="zapier-target-url" className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              HTTPS Webhook URL
            </label>
            <input
              id="zapier-target-url"
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://hooks.zapier.com/hooks/catch/..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-slate-900 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={savingZap}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {savingZap ? "Saving…" : "Subscribe"}
          </button>
        </form>

        {zapsRes.isLoading ? (
          <LoadingSkeleton rows={2} columns={2} />
        ) : zapsRes.errorMessage ? (
          <ErrorState
            title="Unable to load Zapier subscriptions"
            message={zapsRes.errorMessage}
            onRetry={() => void zapsRes.retry()}
          />
        ) : zaps.length === 0 ? (
          <EmptyState
            title="No Zapier webhook subscriptions"
            description="Add an HTTPS webhook endpoint above to register a trigger for New Alert, New Trip, or New Fuel Record."
          />
        ) : (
          <div className="space-y-1.5">
            {zaps.map((z) => (
              <div
                key={z.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-50 px-3 py-2 dark:bg-[#10213A]"
              >
                <span className="min-w-0 break-all">
                  <strong>{z.eventType}</strong> →{" "}
                  <span className="font-mono text-[11px]">{z.targetUrl}</span>
                </span>
                <button
                  type="button"
                  aria-label={`Delete webhook ${z.eventType}`}
                  onClick={() => void deleteZap(z.id)}
                  className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded text-red-700 hover:bg-red-50 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
