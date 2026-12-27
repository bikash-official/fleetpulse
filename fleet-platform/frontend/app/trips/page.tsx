"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Play } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { fuelFetchJson } from "@/lib/fuel-api";

interface TripRow {
  id: string;
  code: string;
  startAt: string;
  endAt: string | null;
  startAddress: string | null;
  endAddress: string | null;
  distanceKm: number;
  avgSpeed: number;
  idleMin: number;
  classification: string;
  vehicleId: string;
  vehicle: { registrationNumber: string };
  driver: { name: string } | null;
}

export default function TripsPage() {
  const [cls, setCls] = useState("");
  const [page, setPage] = useState(1);
  const { data, isLoading, error, mutate } = useSWR(
    `/api/trips?page=${page}&pageSize=25${cls ? `&classification=${cls}` : ""}`,
    (p: string) => fuelFetchJson<{ total: number; summary: { totalDistanceKm: number; totalIdleMin: number; avgSpeedKmh: number }; trips: TripRow[] }>(p),
  );

  return (
    <AppShell title="Trip Management" subtitle="Planned, dispatched, completed & inferred trips">
      <PageHeader
        breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Trips" }]}
        title="Trips"
        description="Inspect vehicle trips, distances, idle minutes, drivers, and classifications."
      />
      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Total Trips", value: data?.total ?? 0, accent: "#0B1E3B" },
          { label: "Total Distance", value: `${(data?.summary.totalDistanceKm ?? 0).toLocaleString()} km`, accent: "#1D4ED8" },
          { label: "Avg Speed", value: `${data?.summary.avgSpeedKmh ?? 0} km/h`, accent: "#10B981" },
          { label: "Total Idle Time", value: `${data?.summary.totalIdleMin ?? 0} min`, accent: "#f59e0b" },
        ]}
      />
      <div className="flex gap-2">
        {["", "BUSINESS", "PERSONAL", "PLANNED", "COMPLETED", "CANCELLED"].map((c) => (
          <button key={c || "ALL"} type="button" onClick={() => { setCls(c); setPage(1); }} className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${cls === c ? "bg-[#0B1E3B] text-white" : "border bg-white text-slate-700"}`}>
            {c || "All"}
          </button>
        ))}
      </div>
      <DataTable
        title="Trip Ledger"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.trips ?? []}
        page={page}
        pageSize={25}
        total={data?.total}
        onPageChange={setPage}
        columns={[
          { key: "code", header: "Code", render: (t) => <span className="font-mono text-[11px]">{t.code}</span> },
          { key: "veh", header: "Vehicle", render: (t) => <span className="font-semibold">{t.vehicle.registrationNumber}</span> },
          { key: "drv", header: "Driver", render: (t) => t.driver?.name ?? "—" },
          { key: "start", header: "Start", render: (t) => t.startAt.slice(0, 16).replace("T", " ") },
          { key: "dist", header: "Distance (km)", align: "right", render: (t) => t.distanceKm.toFixed(1) },
          { key: "spd", header: "Avg km/h", align: "right", render: (t) => t.avgSpeed.toFixed(1) },
          { key: "idle", header: "Idle (min)", align: "right", render: (t) => t.idleMin },
          { key: "cls", header: "Class", render: (t) => <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">{t.classification}</span> },
          { key: "play", header: "Replay", align: "right", render: (t) => <Link href={`/playback?vehicleId=${encodeURIComponent(t.vehicleId)}`} className="inline-flex items-center gap-1 rounded bg-[#0B1E3B] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#16335F]"><Play className="h-3 w-3" /> Play</Link> },
        ]}
      />
    </AppShell>
  );
}
