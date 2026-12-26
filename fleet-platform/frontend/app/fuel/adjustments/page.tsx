"use client";

import { useState } from "react";
import useSWR from "swr";
import { Check, Plus, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { fuelFetchJson, type FuelOptionsRes } from "@/lib/fuel-api";

interface AdjustmentItem {
  id: string;
  code: string;
  targetDate: string;
  previousReading: number;
  correctedReading: number;
  unit: string;
  delta: number;
  reason: string;
  evidenceUrl: string | null;
  status: string;
  requestedBy: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  vehicle: { id: string; registrationNumber: string; name: string };
}

export default function FuelAdjustmentsPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const { data, isLoading, error, mutate } = useSWR(
    `/api/fuel/adjustments${statusFilter ? `?status=${statusFilter}` : ""}`,
    (p: string) =>
      fuelFetchJson<{
        summary: { total: number; pending: number; approved: number; rejected: number };
        adjustments: AdjustmentItem[];
      }>(p),
  );
  const { data: options } = useSWR("/api/fuel/options", (p: string) =>
    fuelFetchJson<FuelOptionsRes>(p),
  );

  const [formOpen, setFormOpen] = useState(false);
  const [vehicleId, setVehicleId] = useState("");
  const [prevVal, setPrevVal] = useState("");
  const [corrVal, setCorrVal] = useState("");
  const [reason, setReason] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [reviewTarget, setReviewTarget] = useState<{ item: AdjustmentItem; decision: "APPROVED" | "REJECTED" } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const createAdj = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await fuelFetchJson("/api/fuel/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: vehicleId || options?.nonEvVehicles[0]?.id,
          previousReading: Number(prevVal),
          correctedReading: Number(corrVal),
          unit: "L",
          reason,
          evidenceUrl: evidenceUrl || null,
        }),
      });
      setNotice("Adjustment request created as PENDING — original raw reading preserved.");
      setFormOpen(false);
      setPrevVal(""); setCorrVal(""); setReason(""); setEvidenceUrl("");
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to create adjustment.");
    } finally {
      setBusy(false);
    }
  };

  const submitReview = async (reviewNote?: string) => {
    if (!reviewTarget) return;
    setBusy(true);
    try {
      await fuelFetchJson(`/api/fuel/adjustments/${reviewTarget.item.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: reviewTarget.decision, reviewNote }),
      });
      setNotice(`${reviewTarget.item.code} marked ${reviewTarget.decision}. Raw telemetry remains untouched.`);
      setReviewTarget(null);
      await mutate();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Review failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Fuel Adjustment" subtitle="Approval-gated corrections preserving immutable raw readings">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Adjustment" },
        ]}
        title="Fuel Adjustment"
        description="Submit fuel variance corrections with reason and evidence. Raw FuelRecord and FuelSensorReading rows are never overwritten."
        actions={
          <button type="button" onClick={() => setFormOpen(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F] cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> New Adjustment
          </button>
        }
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      {notice && <div className="rounded-lg bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{notice}</div>}

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Adjustments", value: data?.summary.total ?? 0, accent: "#0B1E3B" },
          { label: "Pending Review", value: data?.summary.pending ?? 0, accent: "#f59e0b" },
          { label: "Approved", value: data?.summary.approved ?? 0, accent: "#10B981" },
          { label: "Rejected", value: data?.summary.rejected ?? 0, accent: "#ef4444" },
        ]}
      />

      <div className="flex gap-2">
        {["", "PENDING", "APPROVED", "REJECTED"].map((st) => (
          <button
            key={st || "ALL"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              statusFilter === st ? "bg-[#0B1E3B] text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            {st || "All"}
          </button>
        ))}
      </div>

      <DataTable
        title="Adjustment Workflow History"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.adjustments ?? []}
        columns={[
          { key: "code", header: "Code", render: (a) => <span className="font-mono text-[11px] font-semibold">{a.code}</span> },
          { key: "vehicle", header: "Vehicle", render: (a) => a.vehicle.registrationNumber },
          { key: "prev", header: "Previous", align: "right", render: (a) => `${a.previousReading} ${a.unit}` },
          { key: "corr", header: "Corrected", align: "right", render: (a) => `${a.correctedReading} ${a.unit}` },
          { key: "delta", header: "Delta", align: "right", render: (a) => <span className={a.delta < 0 ? "text-red-700 font-semibold" : "text-emerald-700 font-semibold"}>{a.delta > 0 ? `+${a.delta}` : a.delta} {a.unit}</span> },
          { key: "reason", header: "Reason", render: (a) => <span className="max-w-xs block truncate" title={a.reason}>{a.reason}</span> },
          {
            key: "status",
            header: "Status",
            render: (a) => (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${a.status === "APPROVED" ? "bg-emerald-100 text-emerald-800" : a.status === "REJECTED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>
                {a.status}
              </span>
            ),
          },
          { key: "req", header: "Requested / Reviewed", render: (a) => <span className="text-[10.5px] text-slate-500">{a.requestedBy ?? "—"} / {a.reviewedBy ?? "pending"}</span> },
          {
            key: "actions",
            header: "Review",
            align: "right",
            render: (a) =>
              a.status === "PENDING" ? (
                <div className="inline-flex gap-1">
                  <button type="button" title="Approve" aria-label={`Approve ${a.code}`} onClick={() => setReviewTarget({ item: a, decision: "APPROVED" })} className="rounded bg-emerald-600 p-1 text-white cursor-pointer"><Check className="h-3.5 w-3.5" /></button>
                  <button type="button" title="Reject" aria-label={`Reject ${a.code}`} onClick={() => setReviewTarget({ item: a, decision: "REJECTED" })} className="rounded bg-red-600 p-1 text-white cursor-pointer"><X className="h-3.5 w-3.5" /></button>
                </div>
              ) : (
                <span className="text-[10.5px] text-slate-400">Reviewed</span>
              ),
          },
        ]}
      />

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" onClick={() => setFormOpen(false)}>
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-sm font-bold">Request Fuel Adjustment</h2>
            <p className="mt-1 text-[11px] text-slate-500">Original readings remain preserved in the database.</p>
            <form onSubmit={createAdj} className="mt-4 space-y-3 text-xs">
              <label className="block">Vehicle *
                <select required value={vehicleId || options?.nonEvVehicles[0]?.id || ""} onChange={(e) => setVehicleId(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5">
                  {(options?.nonEvVehicles.slice(0, 80) ?? []).map((v) => <option key={v.id} value={v.id}>{v.registrationNumber}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">Previous Reading (L) *
                  <input required type="number" step="0.01" min="0" value={prevVal} onChange={(e) => setPrevVal(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" />
                </label>
                <label className="block">Corrected Reading (L) *
                  <input required type="number" step="0.01" min="0" value={corrVal} onChange={(e) => setCorrVal(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" />
                </label>
              </div>
              <label className="block">Adjustment Reason *
                <textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="mt-1 w-full rounded-lg border px-2.5 py-1.5" />
              </label>
              <label className="block">Evidence URL (optional)
                <input value={evidenceUrl} onChange={(e) => setEvidenceUrl(e.target.value)} placeholder="https://..." className="mt-1 w-full rounded-lg border px-2.5 py-1.5" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">{busy ? "Saving..." : "Submit Request"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(reviewTarget)}
        title={`${reviewTarget?.decision === "APPROVED" ? "Approve" : "Reject"} ${reviewTarget?.item.code ?? ""}`}
        description={`Confirm ${reviewTarget?.decision?.toLowerCase()} decision for adjustment delta ${reviewTarget?.item.delta ?? 0} ${reviewTarget?.item.unit ?? "L"}. Raw records remain preserved.`}
        confirmLabel={reviewTarget?.decision === "APPROVED" ? "Approve" : "Reject"}
        destructive={reviewTarget?.decision === "REJECTED"}
        requireReason={reviewTarget?.decision === "REJECTED"}
        reasonLabel="Review note"
        busy={busy}
        onConfirm={submitReview}
        onClose={() => setReviewTarget(null)}
      />
    </AppShell>
  );
}
