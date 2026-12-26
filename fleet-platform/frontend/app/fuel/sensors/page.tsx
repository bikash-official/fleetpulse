"use client";

import { useState } from "react";
import useSWR from "swr";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts";
import { Gauge } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { DataTable } from "@/components/ui/DataTable";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { PageHeader } from "@/components/ui/PageHeader";
import { SubmoduleTabs } from "@/components/ui/SubmoduleTabs";
import { SummaryCardGrid } from "@/components/ui/SummaryCardGrid";
import { FUEL_SUBMODULES } from "@/lib/navigation";
import { fuelFetchJson } from "@/lib/fuel-api";

interface SensorItem {
  id: string;
  sensorCode: string;
  sensorType: string;
  tankCapacityL: number;
  calibrationStatus: string;
  healthStatus: string;
  lastLevelPct: number | null;
  lastVolumeL: number | null;
  lastReadingAt: string | null;
  errorMessage: string | null;
  vehicle: { id: string; registrationNumber: string; name: string; branchName: string };
  _count: { readings: number };
}

interface SensorReadingsRes {
  sensor: SensorItem;
  readings: Array<{ id: string; levelPct: number; volumeL: number | null; quality: string; source: string; recordedAt: string }>;
}

export default function FuelSensorsPage() {
  const { data, isLoading, error, mutate } = useSWR("/api/fuel/sensors", (p: string) =>
    fuelFetchJson<{
      summary: { total: number; healthy: number; degraded: number; error: number; calibrationDue: number };
      sensors: SensorItem[];
    }>(p),
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { data: detail } = useSWR<SensorReadingsRes>(
    selectedId ? `/api/fuel/sensors/${selectedId}/readings` : null,
    (p: string) => fuelFetchJson<SensorReadingsRes>(p),
  );

  const [levelInput, setLevelInput] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const submitReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    try {
      const res = await fuelFetchJson<{ quality: string }>("/api/fuel/sensors/readings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sensorId: selectedId, levelPct: Number(levelInput), source: "ANALOG" }),
      });
      setMsg(`Immutable reading saved (quality=${res.quality}).`);
      setLevelInput("");
      await mutate();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed.");
    }
  };

  return (
    <AppShell title="Fuel Sensor Readings" subtitle="Connected hardware sensors, calibration status & immutable raw telemetry">
      <PageHeader
        breadcrumbs={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Fuel Management", href: "/fuel" },
          { label: "Fuel Sensor Readings" },
        ]}
        title="Fuel Sensor Readings"
        description="Inspect connected capacitive/ultrasonic/CAN/analog sensors, monitor calibration & health, and inspect immutable raw readings."
      />
      <SubmoduleTabs items={FUEL_SUBMODULES} />

      <SummaryCardGrid
        columns={4}
        items={[
          { label: "Connected Sensors", value: data?.summary.total ?? 0, accent: "#0B1E3B", icon: Gauge },
          { label: "Healthy", value: data?.summary.healthy ?? 0, accent: "#10B981" },
          { label: "Degraded / Drift", value: data?.summary.degraded ?? 0, accent: "#f59e0b" },
          { label: "Error / Calibration Due", value: (data?.summary.error ?? 0) + (data?.summary.calibrationDue ?? 0), accent: "#ef4444" },
        ]}
      />

      <DataTable
        title="Connected Fuel Sensors"
        loading={isLoading}
        error={error?.message ?? null}
        onRetry={() => mutate()}
        rows={data?.sensors ?? []}
        columns={[
          { key: "code", header: "Sensor", render: (s) => <span className="font-mono font-semibold">{s.sensorCode}</span> },
          { key: "vehicle", header: "Vehicle", render: (s) => s.vehicle.registrationNumber },
          { key: "type", header: "Type", render: (s) => s.sensorType },
          { key: "level", header: "Latest %", align: "right", render: (s) => (s.lastLevelPct != null ? `${s.lastLevelPct}%` : "—") },
          { key: "vol", header: "Volume (L)", align: "right", render: (s) => (s.lastVolumeL != null ? `${s.lastVolumeL} / ${s.tankCapacityL}L` : "—") },
          { key: "cal", header: "Calibration", render: (s) => s.calibrationStatus },
          {
            key: "health",
            header: "Health",
            render: (s) => (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${s.healthStatus === "HEALTHY" ? "bg-emerald-100 text-emerald-800" : s.healthStatus === "DEGRADED" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800"}`}>
                {s.healthStatus}
              </span>
            ),
          },
          { key: "count", header: "Samples", align: "right", render: (s) => s._count.readings },
          {
            key: "act",
            header: "History",
            align: "right",
            render: (s) => (
              <button type="button" onClick={() => { setSelectedId(s.id); setMsg(null); }} className="rounded px-2 py-1 text-[11px] font-semibold text-[#1D4ED8] hover:bg-blue-50 cursor-pointer">
                View Readings
              </button>
            ),
          },
        ]}
      />

      <DetailDrawer
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        title={`Sensor ${detail?.sensor.sensorCode ?? ""} History`}
        subtitle={detail ? `${detail.sensor.vehicle.registrationNumber} · Raw readings are immutable` : "Loading..."}
      >
        {detail && (
          <div className="space-y-4">
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={[...detail.readings].reverse()}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.35} />
                  <XAxis dataKey="recordedAt" tickFormatter={(v) => String(v).slice(11, 16)} tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip unit="%" />} />
                  <Line type="monotone" dataKey="levelPct" name="Fuel %" stroke="#1D4ED8" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <form onSubmit={submitReading} className="flex items-end gap-2 rounded-xl border border-slate-200 p-3 dark:border-[#1E3354]">
              <label className="flex-1 text-[11px]">Ingest Test Sensor Reading (%)
                <input required type="number" step="0.1" value={levelInput} onChange={(e) => setLevelInput(e.target.value)} className="mt-1 w-full rounded border px-2 py-1 text-xs" />
              </label>
              <button type="submit" className="rounded-lg bg-[#0B1E3B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">Record</button>
            </form>
            {msg && <p className="text-[11px] font-medium text-emerald-700">{msg}</p>}

            <table className="w-full text-left text-[11px]">
              <thead><tr className="border-b"><th className="py-1.5">Time</th><th className="py-1.5 text-right">%</th><th className="py-1.5 text-right">L</th><th className="py-1.5 text-right">Quality</th></tr></thead>
              <tbody className="divide-y">
                {detail.readings.slice(0, 20).map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5 font-mono">{r.recordedAt.slice(0, 16).replace("T", " ")}</td>
                    <td className="py-1.5 text-right tabular-nums">{r.levelPct}%</td>
                    <td className="py-1.5 text-right tabular-nums">{r.volumeL ?? "—"}</td>
                    <td className={`py-1.5 text-right font-semibold ${r.quality === "VALID" ? "text-emerald-700" : r.quality === "OUTLIER" ? "text-amber-700" : "text-red-700"}`}>{r.quality}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DetailDrawer>
    </AppShell>
  );
}
