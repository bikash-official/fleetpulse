"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { Check, CheckCircle2, Copy, Eye, EyeOff, Plus, X } from "lucide-react";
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

interface CreatedCredentials {
  companyName: string;
  email: string;
  password: string;
  loginUrl: string;
  region: string;
  vehicleLimit: number;
}

function getPasswordStrength(password: string): { score: number; label: string; barClass: string; error: string | null } {
  if (!password) return { score: 0, label: "Enter a password", barClass: "bg-slate-200 dark:bg-slate-700", error: "Password is required." };
  const checks = [
    password.length >= 10,
    /[A-Z]/.test(password),
    /[a-z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ];
  const score = checks.filter(Boolean).length;
  if (score <= 2) return { score, label: "Weak", barClass: "bg-red-500", error: "Use 10+ chars with upper, lower, digit, and symbol." };
  if (score <= 4) return { score, label: "Fair", barClass: "bg-amber-500", error: "Add missing uppercase, lowercase, digit, or symbol (10+ chars)." };
  return { score, label: "Strong", barClass: "bg-emerald-500", error: null };
}

function getCreateQuerySnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("create") === "1";
}

function subscribePopstate(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

export default function AdminCustomersPage() {
  const role = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const isSuperAdmin = isPlatformOwnerRole(role);
  const queryWantsCreate = useSyncExternalStore(subscribePopstate, getCreateQuerySnapshot, () => false);

  const { data, isLoading, error, mutate } = useSWR<CustomersResponse>(
    "/api/admin/customers",
    (p: string) => adminFetchJson<CustomersResponse>(p),
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [dismissedQueryCreate, setDismissedQueryCreate] = useState(false);
  const isDialogOpen = isSuperAdmin && (modalOpen || (queryWantsCreate && !dismissedQueryCreate));
  const [companyName, setCompanyName] = useState("");
  const [abn, setAbn] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [region, setRegion] = useState("ap-southeast-2");
  const [vehicleLimit, setVehicleLimit] = useState("50");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<CreatedCredentials | null>(null);
  const [copied, setCopied] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; message: string } | null>(null);

  const strength = getPasswordStrength(password);

  const closeModal = () => {
    setModalOpen(false);
    setDismissedQueryCreate(true);
    setCreatedCreds(null);
    setCopied(false);
    setFormError(null);
    setPassword("");
    setShowPassword(false);
  };

  useEffect(() => {
    if (!isDialogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDialogOpen]);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (strength.error) {
      setFormError(strength.error);
      return;
    }
    setSubmitting(true);
    setFormError(null);
    setFeedback(null);
    const trimmedEmail = email.trim().toLowerCase();
    const submittedPassword = password;
    const parsedLimit = vehicleLimit.trim() ? Number(vehicleLimit) : 50;
    try {
      const res = await adminFetchJson<{
        tenant: { name: string; region: string; maxVehicles?: number };
        owner: { email: string };
      }>("/api/admin/tenants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: companyName.trim(),
          abn: abn.trim() || undefined,
          contactName: contactName.trim(),
          email: trimmedEmail,
          password: submittedPassword,
          region,
          vehicleLimit: parsedLimit,
        }),
      });
      const loginUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}/login`
          : "https://app.fleetpulse.com.au/login";
      setCreatedCreds({
        companyName: res.tenant.name,
        email: res.owner.email,
        password: submittedPassword,
        loginUrl,
        region: res.tenant.region,
        vehicleLimit: res.tenant.maxVehicles ?? parsedLimit,
      });
      setCompanyName("");
      setAbn("");
      setContactName("");
      setEmail("");
      setPassword("");
      setRegion("ap-southeast-2");
      setVehicleLimit("50");
      setFeedback({
        kind: "ok",
        message: `Created customer "${res.tenant.name}" (${res.owner.email}).`,
      });
      await mutate();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create customer.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = async () => {
    if (!createdCreds) return;
    const text = [
      `FleetPulse Workspace: ${createdCreds.companyName}`,
      `Login URL: ${createdCreds.loginUrl}`,
      `Email: ${createdCreds.email}`,
      `Password: ${createdCreds.password}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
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
                setCreatedCreds(null);
                setFormError(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#16335F] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Customer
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

      {isDialogOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-customer-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="create-customer-title" className="text-base font-bold text-slate-900 dark:text-white">
                  {createdCreds ? "Customer Created" : "Create Customer"}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {createdCreds
                    ? "Share these login credentials securely. This password is not stored in plaintext and will clear when you close this dialog."
                    : "Creates an isolated customer company workspace and Owner login."}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close create customer dialog"
                onClick={closeModal}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-[#162C4D] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {createdCreds ? (
              <div className="mt-5 space-y-4 text-xs" data-testid="customer-credentials-panel">
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                  <span className="font-semibold">{createdCreds.companyName} is ready to sign in.</span>
                </div>

                <dl className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Login URL</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">{createdCreds.loginUrl}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Email</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">{createdCreds.email}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Password</dt>
                    <dd className="font-mono text-slate-900 dark:text-white">{createdCreds.password}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Region</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-200">{createdCreds.region}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Vehicle Limit</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-200">{createdCreds.vehicleLimit}</dd>
                  </div>
                </dl>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyCredentials()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-50 dark:border-[#1E3354] dark:text-slate-100 dark:hover:bg-[#162C4D] cursor-pointer"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                    {copied ? "Copied!" : "Copy credentials"}
                  </button>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white hover:bg-[#16335F] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCreateCustomer(e)} className="mt-5 space-y-3.5 text-xs">
                <div>
                  <label htmlFor="customer-company" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    Company Name
                  </label>
                  <input
                    id="customer-company"
                    required
                    minLength={2}
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g., Acme Freight Pty Ltd"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="customer-abn" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    ABN <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <input
                    id="customer-abn"
                    value={abn}
                    onChange={(e) => setAbn(e.target.value)}
                    placeholder="e.g., 51 824 753 556"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="customer-contact-name" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    Contact Name
                  </label>
                  <input
                    id="customer-contact-name"
                    required
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="e.g., Alex Morgan"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="customer-email" className="mb-1 inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    Email
                    <PrivacyLockBadge label="End-to-end encrypted account credential" />
                  </label>
                  <input
                    id="customer-email"
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@company.com.au"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="customer-password" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="customer-password"
                      required
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min 10 chars, upper, lower, digit, symbol"
                      className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-9 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="mt-1.5 space-y-1" aria-live="polite">
                    <div className="grid grid-cols-5 gap-1">
                      {[1, 2, 3, 4, 5].map((idx) => (
                        <span
                          key={idx}
                          className={`h-1 rounded-full transition-colors ${
                            idx <= strength.score ? strength.barClass : "bg-slate-200 dark:bg-slate-700"
                          }`}
                        />
                      ))}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Strength: <span className="font-semibold text-slate-700 dark:text-slate-200">{strength.label}</span>
                      {strength.error && password ? ` · ${strength.error}` : ""}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="customer-region" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                      Region
                    </label>
                    <select
                      id="customer-region"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                    >
                      <option value="ap-southeast-2">ap-southeast-2 (Sydney)</option>
                      <option value="ap-southeast-4">ap-southeast-4 (Melbourne)</option>
                      <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="customer-vehicle-limit" className="mb-1 block font-semibold text-slate-700 dark:text-slate-200">
                      Vehicle Limit <span className="font-normal text-slate-500">(optional)</span>
                    </label>
                    <input
                      id="customer-vehicle-limit"
                      type="number"
                      min={1}
                      max={100000}
                      value={vehicleLimit}
                      onChange={(e) => setVehicleLimit(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-slate-900 focus:border-[#1D4ED8] focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-white"
                    />
                  </div>
                </div>

                {formError && (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                    {formError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="rounded-lg border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:text-slate-200 dark:hover:bg-[#162C4D] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#0B1E3B] px-4 py-2 font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer"
                  >
                    {submitting ? "Creating..." : "Create Customer"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
