"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { Plus, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PrivacyLockBadge } from "@/components/PrivacyLockBadge";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { adminFetchJson } from "@/lib/admin-api";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import { isPlatformOwnerRole } from "@/lib/roles";

interface TenantRow {
  id: string;
  name: string;
  region: string;
  planCode: string;
  billingStatus: string;
  isActive: boolean;
  maxVehicles?: number | null;
  _count: { vehicles: number; users: number; customers: number };
}

interface CustomersResponse {
  tenants: TenantRow[];
  customers: Array<{ id: string; name: string; email: string; tenant: { name: string }; _count: { shipments: number } }>;
  unlockers: Array<{ id: string; status: string; reason?: string; tenant: { name: string }; createdAt: string }>;
}

const TIER_DEFAULTS: Record<"Starter" | "Business" | "Enterprise", number> = {
  Starter: 25,
  Business: 250,
  Enterprise: 2500,
};

export default function AdminCustomersPage() {
  const role = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const isSuperAdmin = isPlatformOwnerRole(role);

  const { data, isLoading, error, mutate } = useSWR<CustomersResponse>(
    "/api/admin/customers",
    (p: string) => adminFetchJson<CustomersResponse>(p),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [tier, setTier] = useState<"Starter" | "Business" | "Enterprise">("Business");
  const [maxVehicles, setMaxVehicles] = useState("250");
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; message: string } | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const handleTierChange = (next: "Starter" | "Business" | "Enterprise") => {
    setTier(next);
    setMaxVehicles(String(TIER_DEFAULTS[next]));
  };

  const handleProvision = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await adminFetchJson<{
        tenant: { name: string; planCode: string };
        owner: { email: string };
        welcomeEmail: { status: string };
      }>("/api/admin/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          ownerEmail: ownerEmail.trim(),
          ownerName: ownerName.trim() || undefined,
          tier,
          maxVehicles: Number(maxVehicles),
        }),
      });
      setModalOpen(false);
      setCompanyName("");
      setOwnerEmail("");
      setOwnerName("");
      setTier("Business");
      setMaxVehicles("250");
      setFeedback({
        kind: "ok",
        message: `Provisioned "${res.tenant.name}" (${res.tenant.planCode}). Welcome invite queued for ${res.owner.email}.`,
      });
      await mutate();
    } catch (err) {
      setFeedback({
        kind: "err",
        message: err instanceof Error ? err.message : "Failed to provision tenant.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (tenant: TenantRow) => {
    setTogglingId(tenant.id);
    setFeedback(null);
    const nextActive = !tenant.isActive;
    try {
      await adminFetchJson(`/api/admin/tenants/${tenant.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      setFeedback({
        kind: "ok",
        message: `${tenant.name} is now ${nextActive ? "Active" : "Suspended"}.`,
      });
      await mutate();
    } catch (err) {
      setFeedback({
        kind: "err",
        message: err instanceof Error ? err.message : "Failed to update tenant status.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <AppShell title="Back Office · Manage Customers" subtitle="Companies, transport accounts, customers & E-Log unlockers">
      <PageHeader
        breadcrumbs={[{ label: "Back Office", href: "/admin" }, { label: "Manage Customers" }]}
        title="Customers & Companies"
        actions={
          isSuperAdmin ? (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16335F] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Provision New Tenant
            </button>
          ) : undefined
        }
      />

      {feedback && (
        <div
          role={feedback.kind === "err" ? "alert" : "status"}
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-red-200 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="ml-3 text-[11px] font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <DataTable
        title="Companies / Transport Accounts"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.tenants ?? []}
        columns={[
          { key: "name", header: "Company", render: (t) => <span className="font-semibold text-slate-900 dark:text-white">{t.name}</span> },
          { key: "region", header: "Region", render: (t) => t.region },
          { key: "plan", header: "Plan", render: (t) => <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 dark:bg-[#10213A] dark:text-slate-200">{t.planCode}</span> },
          {
            key: "veh",
            header: "Vehicles / Limit",
            align: "right",
            render: (t) => (
              <span className="tabular-nums">
                {t._count.vehicles}
                {typeof t.maxVehicles === "number" ? ` / ${t.maxVehicles}` : ""}
              </span>
            ),
          },
          { key: "usr", header: "Users", align: "right", render: (t) => <span className="tabular-nums">{t._count.users}</span> },
          {
            key: "st",
            header: "Account Status",
            render: (t) => {
              const active = t.isActive && t.billingStatus !== "SUSPENDED";
              if (!isSuperAdmin) {
                return (
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                      active
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden="true" />
                    {active ? "Active" : "Suspended"}
                  </span>
                );
              }
              return (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={active}
                    aria-label={`${t.name} account status: ${active ? "Active" : "Suspended"}`}
                    disabled={togglingId === t.id}
                    onClick={() => void handleToggleStatus(t)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] disabled:opacity-50 cursor-pointer ${
                      active ? "bg-emerald-600" : "bg-red-600"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                        active ? "translate-x-[18px]" : "translate-x-[3px]"
                      }`}
                    />
                  </button>
                  <span className={`text-[11px] font-semibold ${active ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
                    {active ? "Active" : "Suspended"}
                  </span>
                </div>
              );
            },
          },
        ]}
      />
      <DataTable
        title="Portal Customers"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.customers ?? []}
        columns={[
          { key: "name", header: "Name", render: (c) => c.name },
          { key: "email", header: "Email", render: (c) => <span className="inline-flex items-center gap-1.5">{c.email}<PrivacyLockBadge label="End-to-end encrypted contact record" /></span> },
          { key: "tenant", header: "Company", render: (c) => c.tenant.name },
          { key: "ship", header: "Shipments", align: "right", render: (c) => c._count.shipments },
        ]}
      />
      <DataTable
        title="Unlockers (E-Log Unlock Requests)"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.unlockers ?? []}
        columns={[
          { key: "id", header: "Request", render: (u) => <span className="font-mono text-[10.5px]">{u.id}</span> },
          { key: "tenant", header: "Company", render: (u) => u.tenant.name },
          { key: "status", header: "Status", render: (u) => u.status },
          { key: "at", header: "Requested", render: (u) => u.createdAt.slice(0, 16).replace("T", " ") },
        ]}
      />

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="provision-tenant-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="provision-tenant-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Provision New Tenant
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Creates an isolated organization workspace, assigns the initial Owner account, and logs a welcome invite.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close provisioning dialog"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-[#162C4D] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleProvision(e)} className="mt-5 space-y-3.5 text-xs">
              <div>
                <label htmlFor="tenant-company" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Company Name
                </label>
                <input
                  id="tenant-company"
                  required
                  minLength={2}
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Pacific Freight Logistics Pty Ltd"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="tenant-owner-email" className="mb-1 inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  Owner Email
                  <PrivacyLockBadge label="End-to-end encrypted account credential" />
                </label>
                <input
                  id="tenant-owner-email"
                  required
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@company.com.au"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                />
              </div>

              <div>
                <label htmlFor="tenant-owner-name" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                  Owner Full Name <span className="font-normal text-slate-500">(optional)</span>
                </label>
                <input
                  id="tenant-owner-name"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g., Alex Morgan"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tenant-tier" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    Subscription Tier
                  </label>
                  <select
                    id="tenant-tier"
                    value={tier}
                    onChange={(e) => handleTierChange(e.target.value as "Starter" | "Business" | "Enterprise")}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  >
                    <option value="Starter">Starter</option>
                    <option value="Business">Business</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="tenant-max-vehicles" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    Max Vehicles Limit
                  </label>
                  <input
                    id="tenant-max-vehicles"
                    required
                    type="number"
                    min={1}
                    max={100000}
                    value={maxVehicles}
                    onChange={(e) => setMaxVehicles(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:text-slate-200 dark:hover:bg-[#162C4D] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? "Provisioning..." : "Create Tenant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
