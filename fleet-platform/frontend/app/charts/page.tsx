"use client";

import useSWR from "swr";
import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";

const fetcher = async (path: string) => {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: getAuthHeaders(),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const PALETTE = ["#1D4ED8", "#22c55e", "#f59e0b", "#ef4444", "#0EA5E9", "#64748b", "#0B1E3B", "#14b8a6"];

function downloadCsv(name: string, rows: Array<Record<string, unknown>>) {
  if (!rows || rows.length === 0) return;
  const cols = Object.keys(rows[0]);
  const csv = [
    cols.join(","),
    ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? "")).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `fleetpulse-chart-${name}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function ChartCard({
  title,
  subtitle,
  csvName,
  rows,
  className = "",
  children,
}: {
  title: string;
  subtitle: string;
  csvName: string;
  rows: Array<Record<string, unknown>>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`fp-card flex flex-col p-5 backdrop-blur-sm ${className}`}>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => downloadCsv(csvName, rows)}
          aria-label={`Export ${title} CSV`}
          className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-[#1D4ED8] dark:border-[#1E3354] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-64 w-full">{children}</div>
    </section>
  );
}

export default function ChartsPage() {
  const [vehicleId] = useState("default");

  const { data: status } = useSWR("/api/charts/fleet-status", fetcher);
  const { data: avail } = useSWR("/api/charts/availability", fetcher);
  const { data: freq } = useSWR("/api/charts/data-frequency", fetcher);
  const { data: brand } = useSWR("/api/charts/brand-model", fetcher);
  const { data: group } = useSWR("/api/charts/object-group", fetcher);
  const { data: usage } = useSWR("/api/charts/application-usage", fetcher);
  const { data: tickets } = useSWR("/api/charts/tickets-status", fetcher);
  const { data: inactive } = useSWR("/api/charts/inactive-buckets", fetcher);
  const { data: errCodes } = useSWR("/api/charts/faulty-error-codes", fetcher);
  const { data: devProj } = useSWR("/api/charts/devices-vs-project", fetcher);
  const { data: emailLog } = useSWR("/api/charts/email-log", fetcher);
  const { data: webMobile } = useSWR("/api/charts/web-vs-mobile", fetcher);
  const { data: speed } = useSWR(`/api/charts/speed-time/${vehicleId}`, fetcher);
  const { data: battery } = useSWR("/api/charts/battery-dist", fetcher);
  const { data: voltage } = useSWR("/api/charts/voltage-dist", fetcher);
  const { data: workHours } = useSWR("/api/charts/work-hours", fetcher);

  return (
    <AppShell
      title="Analytics Charts Suite"
      subtitle="All 15+ live PostgreSQL telematics charts with gradient fills, glassmorphism tooltips, and CSV export"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <ChartCard title="1. Fleet Status" subtitle="Running / Idle / Stopped / Inactive / No Data" csvName="fleet-status" rows={status?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={status?.data ?? []} dataKey="value" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={2}>
                {(status?.data ?? []).map((e: { name: string; color: string }) => <Cell key={e.name} fill={e.color} />)}
              </Pie>
              <Tooltip content={<GlassChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: "10px" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="2. Fleet Availability" subtitle={`${avail?.availabilityPercentage ?? 0}% active reporting ratio`} csvName="availability" rows={avail?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={avail?.data ?? []} dataKey="value" nameKey="name" innerRadius={52} outerRadius={82}>
                {(avail?.data ?? []).map((e: { name: string; color: string }) => <Cell key={e.name} fill={e.color} />)}
              </Pie>
              <Tooltip content={<GlassChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: "10px" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="3. Data Frequency" subtitle="Telemetry ping intervals" csvName="data-frequency" rows={freq?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={freq?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="interval" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="devices" name="Devices" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="4. Brand & Model Mix" subtitle="OEM vehicle breakdown" csvName="brand-model" rows={brand?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={(brand?.data ?? []).slice(0, 8)} layout="vertical" margin={{ left: 26 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis type="number" tick={{ fontSize: 10 }} />
              <YAxis type="category" dataKey="brand" width={85} tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Vehicles" fill="#0B1E3B" radius={[0, 6, 6, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="5. Object Group" subtitle="Vehicles per fleet division" csvName="object-group" rows={group?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={group?.data ?? []} dataKey="count" nameKey="group" outerRadius={80}>
                {(group?.data ?? []).map((e: { group: string }, i: number) => <Cell key={e.group} fill={PALETTE[i % PALETTE.length]} />)}
              </Pie>
              <Tooltip content={<GlassChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: "10px" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="6. Application Usage" subtitle="Logged in <24h vs inactive" csvName="application-usage" rows={usage?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={usage?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="company" tick={{ fontSize: 9 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: "10px" }} />
              <Bar dataKey="loggedIn" name="Active 24h" stackId="s" fill="#22c55e" />
              <Bar dataKey="notLoggedIn" name="Inactive" stackId="s" fill="#94a3b8" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="7. Tickets by Status" subtitle="Open / In Progress / Closed" csvName="tickets-status" rows={tickets?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tickets?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="status" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Tickets" radius={[6, 6, 0, 0]}>
                {(tickets?.data ?? []).map((e: { status: string; color: string }) => <Cell key={e.status} fill={e.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="8. Inactive Buckets" subtitle="Non-cumulative >7d / >30d / >90d" csvName="inactive-buckets" rows={inactive?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={inactive?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Devices" radius={[6, 6, 0, 0]}>
                {(inactive?.data ?? []).map((e: { bucket: string; color: string }) => <Cell key={e.bucket} fill={e.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="9. Faulty Error Codes" subtitle="Hardware diagnostics at x=1, 4, 7, 10" csvName="faulty-error-codes" rows={errCodes?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={errCodes?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="errorCode" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Error Events" fill="#b91c1c" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="10. Devices vs Project" subtitle="Provisioned units per company" csvName="devices-vs-project" rows={devProj?.byProject ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={devProj?.byProject ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="project" tick={{ fontSize: 9 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="devices" name="Devices" fill="#0EA5E9" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="11. Email Delivery Log" subtitle="Alert digest & scheduled exports" csvName="email-log" rows={emailLog?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={emailLog?.data ?? []} dataKey="count" nameKey="status" innerRadius={48} outerRadius={78}>
                {(emailLog?.data ?? []).map((e: { status: string; color: string }) => <Cell key={e.status} fill={e.color} />)}
              </Pie>
              <Tooltip content={<GlassChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: "10px" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="12. Web vs Mobile Access" subtitle="Operator login channels" csvName="web-vs-mobile" rows={webMobile?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={webMobile?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="channel" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Logins" radius={[6, 6, 0, 0]}>
                {(webMobile?.data ?? []).map((e: { channel: string; color: string }) => <Cell key={e.channel} fill={e.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="13. Speed vs Time" subtitle="Selected active running vehicle" csvName="speed-time" rows={speed?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={speed?.data ?? []}>
              <defs>
                <linearGradient id="fpSpdGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22c55e" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="time" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip unit=" km/h" />} />
              <Area type="monotone" dataKey="speedKmh" name="Speed" stroke="#22c55e" strokeWidth={2.2} fill="url(#fpSpdGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="14. Battery Distribution" subtitle="Tracker backup battery levels" csvName="battery-dist" rows={battery?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={battery?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="range" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Bar dataKey="count" name="Devices" fill="#22c55e" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="15. Voltage Distribution" subtitle="Vehicle electrical system health (V)" csvName="voltage-dist" rows={voltage?.data ?? []}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={voltage?.data ?? []}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="range" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} />
              <Tooltip content={<GlassChartTooltip />} />
              <Line type="monotone" dataKey="count" name="Devices" stroke="#1D4ED8" strokeWidth={2.5} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="16. Work Hours by Hub" subtitle="Cumulative engine hours per company" csvName="work-hours" rows={workHours?.data ?? []} className="lg:col-span-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={workHours?.data ?? []}>
              <defs>
                <linearGradient id="fpWhGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0EA5E9" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#1D4ED8" stopOpacity={0.5} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.4} />
              <XAxis dataKey="hub" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip content={<GlassChartTooltip unit=" h" />} />
              <Bar dataKey="hours" name="Work Hours" fill="url(#fpWhGrad)" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </AppShell>
  );
}
