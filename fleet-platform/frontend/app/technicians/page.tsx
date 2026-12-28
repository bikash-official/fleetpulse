"use client";

import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { useApiResource } from "@/lib/use-api-resource";

export default function TechniciansPage() {
  const techsRes = useApiResource<Array<{ id: string; code: string; name: string; email: string; phone: string; specialty: string; availabilityStatus: string }>>("/api/settings/technicians");
  const tasksRes = useApiResource<Array<{ id: string; code: string; title: string; taskType: string; status: string; scheduledFor: string; costAud: number }>>("/api/settings/technician-tasks");
  const leavesRes = useApiResource<Array<{ id: string; code: string; startDate: string; endDate: string; reason: string; status: string }>>("/api/settings/technician-leaves");
  const techs = techsRes.data;
  const tasks = tasksRes.data;
  const leaves = leavesRes.data;

  return (
    <AppShell title="Technical Management" subtitle="Field installers, scheduled tasks & technician leave">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Technicians" }]} title="Technicians, Tasks & Leave" description="Manage GPS field installers, work orders, and leave records." />
      <ResourceStatusBanner resources={[techsRes, tasksRes, leavesRes]} />
      <SummaryCardGrid columns={3} items={[
        { label: "Technicians", value: techs?.length ?? 0, accent: "#0B1E3B" },
        { label: "Scheduled Tasks", value: tasks?.length ?? 0, accent: "#1D4ED8" },
        { label: "Leave Records", value: leaves?.length ?? 0, accent: "#f59e0b" },
      ]} />
      <DataTable title="All Technicians" loading={techsRes.isLoading} error={techsRes.errorMessage} onRetry={() => void techsRes.retry()} rows={techs ?? []} columns={[
        { key: "code", header: "Code", render: (t) => <span className="font-mono text-[11px]">{t.code}</span> },
        { key: "name", header: "Name", render: (t) => <span className="font-semibold">{t.name}</span> },
        { key: "spec", header: "Specialty", render: (t) => t.specialty },
        { key: "phone", header: "Phone", render: (t) => t.phone },
        { key: "status", header: "Availability", render: (t) => t.availabilityStatus },
      ]} />
      <DataTable title="Technician Tasks" loading={tasksRes.isLoading} error={tasksRes.errorMessage} onRetry={() => void tasksRes.retry()} rows={tasks ?? []} columns={[
        { key: "code", header: "Code", render: (t) => <span className="font-mono text-[11px]">{t.code}</span> },
        { key: "title", header: "Title", render: (t) => t.title },
        { key: "type", header: "Type", render: (t) => t.taskType },
        { key: "date", header: "Scheduled", render: (t) => t.scheduledFor?.slice(0, 10) ?? "—" },
        { key: "cost", header: "Cost", align: "right", render: (t) => `A$${(t.costAud ?? 0).toFixed(2)}` },
        { key: "status", header: "Status", render: (t) => t.status },
      ]} />
      <DataTable title="Technician Leave" loading={leavesRes.isLoading} error={leavesRes.errorMessage} onRetry={() => void leavesRes.retry()} rows={leaves ?? []} columns={[
        { key: "code", header: "Code", render: (l) => <span className="font-mono text-[11px]">{l.code}</span> },
        { key: "from", header: "From", render: (l) => l.startDate?.slice(0, 10) },
        { key: "to", header: "To", render: (l) => l.endDate?.slice(0, 10) },
        { key: "reason", header: "Reason", render: (l) => l.reason },
        { key: "status", header: "Status", render: (l) => l.status },
      ]} />
    </AppShell>
  );
}
