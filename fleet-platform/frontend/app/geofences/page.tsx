"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Power, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

interface GeofenceRow {
  id: string;
  name: string;
  type: string;
  color: string;
  isActive: boolean;
  address: string | null;
  _count?: { events: number };
}

interface GeofenceEventRow {
  id: string;
  eventType: string;
  occurredAt: string;
  latitude: number;
  longitude: number;
  geofence: { name: string; color: string };
  vehicle: { registrationNumber: string; name: string };
}

export default function GeofencesPage() {
  const [tab, setTab] = useState<"zones" | "events">("zones");
  const [delTarget, setDelTarget] = useState<GeofenceRow | null>(null);

  const { data: zones = [], isLoading, error, mutate } = useSWR<GeofenceRow[]>(
    "/api/settings/geofences",
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const { data: events = [], isLoading: loadingEvents, error: eventsError } = useSWR<GeofenceEventRow[]>(
    tab === "events" ? "/api/settings/geofences/events" : null,
    async (p: string) => {
      const res = await fetch(`${API_BASE_URL}${p}`, { headers: getAuthHeaders(), cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    },
  );

  const toggleActive = async (g: GeofenceRow) => {
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/settings/geofences/${g.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isActive: !g.isActive }),
    });
    await mutate();
  };

  const confirmDelete = async () => {
    if (!delTarget) return;
    await fetch(`${API_BASE_URL}/api/settings/geofences/${delTarget.id}`, { method: "DELETE", headers: getAuthHeaders() });
    setDelTarget(null);
    await mutate();
  };

  return (
    <AppShell title="Geofence Management" subtitle="Operational zones, entry/exit events & active/inactive controls">
      <PageHeader
        breadcrumbs={[{ label: "Live Tracking", href: "/tracking" }, { label: "Geofences" }]}
        title="Geofences"
        description="Manage depot, port, and restricted polygons/circles and audit live entry/exit events."
        actions={
          <Link href="/settings/geofences" className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white">
            + Draw / Create Geofence
          </Link>
        }
      />

      <SummaryCardGrid
        columns={3}
        items={[
          { label: "Total Geofences", value: zones.length, accent: "#0B1E3B" },
          { label: "Active Zones", value: zones.filter((z) => z.isActive).length, accent: "#22c55e" },
          { label: "Recorded Events", value: zones.reduce((s, z) => s + (z._count?.events ?? 0), 0), accent: "#1D4ED8" },
        ]}
      />

      <div className="flex gap-2 text-xs">
        <button type="button" onClick={() => setTab("zones")} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === "zones" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>Geofence Overview</button>
        <button type="button" onClick={() => setTab("events")} className={`rounded-lg px-3.5 py-1.5 font-semibold cursor-pointer ${tab === "events" ? "bg-[#0B1E3B] text-white" : "bg-slate-100 text-slate-700"}`}>Geofence Events</button>
      </div>

      {tab === "zones" ? (
        <DataTable
          title="Geofence Zones"
          loading={isLoading}
          error={error?.message ?? null}
          onRetry={() => mutate()}
          rows={zones}
          columns={[
            { key: "name", header: "Zone", render: (g) => <span className="inline-flex items-center gap-2 font-semibold"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: g.color }} />{g.name}</span> },
            { key: "type", header: "Type", render: (g) => g.type },
            { key: "events", header: "Events", align: "right", render: (g) => g._count?.events ?? 0 },
            { key: "status", header: "State", render: (g) => <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${g.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{g.isActive ? "ACTIVE" : "DISABLED"}</span> },
            {
              key: "act",
              header: "Actions",
              align: "right",
              render: (g) => (
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => void toggleActive(g)} className="inline-flex items-center gap-1 rounded border px-2 py-1 text-[10.5px] font-semibold cursor-pointer"><Power className="h-3 w-3" /> {g.isActive ? "Disable" : "Enable"}</button>
                  <button type="button" onClick={() => setDelTarget(g)} className="text-red-600 hover:text-red-800 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ),
            },
          ]}
        />
      ) : (
        <DataTable
          title="Recent Geofence Events"
          loading={loadingEvents}
          error={eventsError?.message ?? null}
          rows={events}
          columns={[
            { key: "at", header: "Time (UTC)", render: (e) => <span className="font-mono text-[11px]">{e.occurredAt.slice(0, 19).replace("T", " ")}</span> },
            { key: "type", header: "Event", render: (e) => <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1D4ED8]">{e.eventType}</span> },
            { key: "zone", header: "Geofence", render: (e) => e.geofence.name },
            { key: "veh", header: "Vehicle", render: (e) => `${e.vehicle.registrationNumber} · ${e.vehicle.name}` },
            { key: "coords", header: "Location", render: (e) => <span className="font-mono text-[10.5px]">{e.latitude.toFixed(4)}, {e.longitude.toFixed(4)}</span> },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(delTarget)}
        title={`Delete geofence "${delTarget?.name}"?`}
        description="Soft-deletes this geofence zone from active monitoring."
        confirmLabel="Delete"
        destructive
        onClose={() => setDelTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </AppShell>
  );
}
