"use client";

import { BatteryCharging, Warehouse } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResourceStatusBanner } from "@/components/ui/ResourceStatusBanner";
import { fuelFetchJson } from "@/lib/fuel-api";
import { useApiResource } from "@/lib/use-api-resource";

interface SpotRow { id: string; name: string; type: string; occupied: boolean; chargingStatus: string | null; etaFullMin: number | null; }
interface YardRow { id: string; name: string; address: string; capacity: number; currentOccupancy: number; spots: SpotRow[]; gateEvents: Array<{ id: string; type: string; gateNumber: string; timestamp: string; vehicle: { registrationNumber: string } | null }>; }

export default function YardManagementPage() {
  const yardsRes = useApiResource<{ yards: YardRow[] }>("/api/yards");
  const { data, mutate } = yardsRes;
  const yards = data?.yards ?? [];

  const toggle = async (spot: SpotRow) => {
    await fuelFetchJson(`/api/yards/spots/${spot.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ occupied: !spot.occupied }),
    });
    await mutate();
  };

  return (
    <AppShell title="Site Visibility & Yard Management" subtitle="Depot capacity, parking spots, EV charging bays & gate entry/exit logs">
      <PageHeader breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Yard Management" }]} title="Yard Management" badge="Phase 10" description="Click any parking spot to toggle occupancy and monitor EV charging bays across Sydney and Melbourne depots." />
      <ResourceStatusBanner resources={[yardsRes]} />

      <div className="space-y-6">
        {yards.map((y) => (
          <section key={y.id} className="fp-card space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold"><Warehouse className="h-4 w-4 text-[#1D4ED8]" /> {y.name}</h2>
                <p className="text-xs text-slate-500">{y.address}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold tabular-nums dark:bg-[#10213A]">{y.currentOccupancy} / {y.capacity} occupied ({Math.round((y.currentOccupancy / Math.max(1, y.capacity)) * 100)}%)</span>
            </div>

            <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-10">
              {y.spots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void toggle(s)}
                  className={`rounded-lg border p-2 text-center text-[10px] font-semibold transition cursor-pointer ${
                    s.occupied ? "border-red-300 bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-300" : "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                  }`}
                >
                  <div className="font-mono font-bold">{s.name}</div>
                  <div className="flex items-center justify-center gap-0.5 text-[9px] opacity-80">
                    {s.type === "EV_CHARGING" && <BatteryCharging className="h-2.5 w-2.5" />}
                    {s.type.replace("_CHARGING", "")}
                  </div>
                </button>
              ))}
            </div>

            <DataTable title={`${y.name} — Recent Gate Events`} rows={y.gateEvents} columns={[
              { key: "t", header: "Event", render: (r) => <span className={`font-bold ${r.type === "ENTRY" ? "text-emerald-700" : "text-amber-700"}`}>{r.type}</span> },
              { key: "g", header: "Gate", render: (r) => r.gateNumber },
              { key: "v", header: "Vehicle", render: (r) => r.vehicle?.registrationNumber ?? "—" },
              { key: "ts", header: "Time", render: (r) => r.timestamp.slice(0, 16).replace("T", " ") },
            ]} />
          </section>
        ))}
      </div>
    </AppShell>
  );
}
