"use client";

import { Award } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface ProgramRow { id: string; name: string; description: string; durationDays: number; _count: { assignments: number }; }
interface AssignRow { id: string; status: string; dueDate: string; managerFeedback: string | null; driver: { name: string; safetyScore: number; ragStatus: string }; program: { name: string }; feedbacks: Array<{ id: string; type: string; message: string }>; }

export default function CoachingPage() {
  const programsRes = useApiResource<ProgramRow[]>("/api/coaching/programs");
  const assignRes = useApiResource<AssignRow[]>("/api/coaching/assignments");
  const programs = programsRes.data ?? [];
  const assignments = assignRes.data ?? [];
  const { mutate } = assignRes;

  const complete = async (id: string) => {
    await fuelFetchJson(`/api/coaching/assignments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "COMPLETED" }),
    });
    await mutate();
  };

  return (
    <AppShell title="Driver Coaching Workflows" subtitle="Automated programs, assignments, manager feedback & RAG improvement tracking">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Coaching" }]} title="Driver Coaching Programs" badge="Phase 5" description="Assign structured coaching tracks triggered by harsh braking, speed events, or RAG score drops." />
      <ResourceStatusBanner resources={[programsRes, assignRes]} />
      <SummaryCardGrid columns={3} items={[
        { label: "Active Programs", value: programs.length, accent: "#0B1E3B", icon: Award },
        { label: "Active Assignments", value: assignments.filter((a) => a.status !== "COMPLETED").length, accent: "#f59e0b" },
        { label: "Completed", value: assignments.filter((a) => a.status === "COMPLETED").length, accent: "#22c55e" },
      ]} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {programs.map((p) => (
          <div key={p.id} className="fp-card p-5 text-xs space-y-1.5">
            <div className="text-sm font-bold">{p.name}</div>
            <p className="text-slate-500">{p.description}</p>
            <div className="pt-1 font-semibold text-[#1D4ED8]">{p.durationDays} days · {p._count.assignments} drivers enrolled</div>
          </div>
        ))}
      </div>

      <DataTable title="Coaching Assignments" loading={assignRes.isLoading} error={assignRes.errorMessage} onRetry={() => void assignRes.retry()} rows={assignments} columns={[
        { key: "d", header: "Driver", render: (r) => <span className="font-semibold">{r.driver.name}</span> },
        { key: "p", header: "Program", render: (r) => r.program.name },
        { key: "rag", header: "RAG / Score", render: (r) => `${r.driver.ragStatus} (${r.driver.safetyScore})` },
        { key: "due", header: "Due", render: (r) => r.dueDate.slice(0, 10) },
        { key: "st", header: "Status", render: (r) => r.status },
        { key: "act", header: "Action", align: "right", render: (r) => r.status !== "COMPLETED" ? <button type="button" onClick={() => void complete(r.id)} className="rounded bg-[#22c55e] px-2 py-0.5 text-[10px] font-bold text-white cursor-pointer">Mark Done</button> : "Done" },
      ]} />
    </AppShell>
  );
}
