"use client";

import Link from "next/link";
import { CheckCircle2, Wrench } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface WoRow {
  id: string;
  code: string;
  title: string;
  priority: string;
  status: string;
  laborHours: number;
  totalCost: number;
  approvalRequired: boolean;
  approvedAt: string | null;
  vehicle: { registrationNumber: string };
  technician: { name: string } | null;
}

const COLS = [
  { id: "OPEN", label: "Open", color: "#1D4ED8" },
  { id: "IN_PROGRESS", label: "In Progress", color: "#f59e0b" },
  { id: "WAITING_PARTS", label: "Waiting Parts", color: "#8b5cf6" },
  { id: "COMPLETED", label: "Completed", color: "#22c55e" },
];

export default function WorkOrdersPage() {
  const woRes = useApiResource<WoRow[]>("/api/work-orders");
  const data = woRes.data ?? [];
  const { mutate } = woRes;

  const move = async (id: string, status: string) => {
    await fuelFetchJson(`/api/work-orders/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await mutate();
  };

  const approve = async (id: string) => {
    await fuelFetchJson(`/api/work-orders/${id}/approve`, { method: "PATCH" });
    await mutate();
  };

  return (
    <AppShell title="Work Orders" subtitle="Workshop Kanban: Open → In Progress → Waiting Parts → Completed">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Work Orders" }]}
        title="Work Orders Kanban"
        badge="Maintenance"
        description="Track labor costs, part allocations, and high-cost manager approvals."
        actions={<Link href="/parts-inventory" className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white">Parts Inventory &amp; POs</Link>}
      />
      <ResourceStatusBanner resources={[woRes]} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {COLS.map((c) => {
          const items = data.filter((w) => w.status === c.id);
          return (
            <section key={c.id} className="fp-card flex flex-col gap-2.5 p-3.5" style={{ borderTopWidth: "3px", borderTopColor: c.color }}>
              <div className="flex items-center justify-between text-xs font-bold">
                <span>{c.label}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] dark:bg-[#10213A]">{items.length}</span>
              </div>
              {items.map((w) => (
                <div key={w.id} className="rounded-xl border bg-slate-50/70 p-3 text-xs space-y-1.5 dark:border-[#1E3354] dark:bg-[#10213A]">
                  <div className="flex items-center justify-between"><span className="font-mono font-bold">{w.code}</span><Wrench className="h-3.5 w-3.5 text-slate-400" /></div>
                  <div className="font-semibold">{w.title}</div>
                  <div className="text-[11px] text-slate-500">{w.vehicle.registrationNumber} · {w.technician?.name ?? "Unassigned"}</div>
                  <div className="flex items-center justify-between text-[11px] font-bold"><span>A${w.totalCost.toFixed(2)}</span><span className="text-slate-400">{w.priority}</span></div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {c.id === "OPEN" && <button type="button" onClick={() => void move(w.id, "IN_PROGRESS")} className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Start</button>}
                    {c.id === "IN_PROGRESS" && <button type="button" onClick={() => void move(w.id, "WAITING_PARTS")} className="rounded bg-purple-600 px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Wait Parts</button>}
                    {(c.id === "IN_PROGRESS" || c.id === "WAITING_PARTS") && <button type="button" onClick={() => void move(w.id, "COMPLETED")} className="inline-flex items-center gap-0.5 rounded bg-[#22c55e] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer"><CheckCircle2 className="h-3 w-3" /> Complete</button>}
                    {w.approvalRequired && !w.approvedAt && <button type="button" onClick={() => void approve(w.id)} className="rounded bg-[#0B1E3B] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Approve</button>}
                  </div>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </AppShell>
  );
}
