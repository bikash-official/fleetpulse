"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Calendar,
  Clock,
  Database,
  Lock,
  Map as MapIcon,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Square,
  Truck,
  WifiOff,
  Wrench,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { GlassChartTooltip } from "@/components/ChartTooltip";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { FleetHealthCard } from "@/components/FleetHealthCard";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { MultiDashboardBar } from "@/components/MultiDashboardBar";
import { CardSkeleton } from "@/components/Skeleton";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { useIsOffline } from "@/lib/connectivity";
import {
  getStoredUserRoleServerSnapshot,
  getStoredUserRoleSnapshot,
  subscribeStoredUserRole,
} from "@/lib/navigation";
import {
  getEffectiveRole,
  getViewAsServerSnapshot,
  getViewAsSnapshot,
  subscribeViewAs,
} from "@/lib/roles";
import {
  ApiHttpError,
  BENCHMARK_DASHBOARD_METRICS,
  DEFAULT_TENANT_ID,
  fetchDashboardMetrics,
  fetchWithAuthRetry,
  triggerFullFleetSeed,
  type DashboardMetrics,
} from "@/lib/api";

type DataMode = "benchmark" | "live";

const jsonFetcher = async (path: string) => {
  const res = await fetchWithAuthRetry(path, DEFAULT_TENANT_ID);
  if (!res.ok) throw new ApiHttpError(`Request failed (${res.status})`, res.status);
  return res.json();
};

const DONUT_COLORS = [
  "#1D4ED8",
  "#22c55e",
  "#0EA5E9",
  "#f59e0b",
  "#64748b",
  "#ef4444",
  "#0B1E3B",
  "#14b8a6",
];

export default function DashboardPage() {
  const router = useRouter();
  const isOffline = useIsOffline();
  const [mode, setMode] = useState<DataMode>("live");
  const [dateWindow, setDateWindow] = useState<"today" | "7d" | "30d">("today");
  const [seeding, setSeeding] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [graceElapsed, setGraceElapsed] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setGraceElapsed(true), 500);
    return () => window.clearTimeout(t);
  }, []);
  const rawRole = useSyncExternalStore(
    subscribeStoredUserRole,
    getStoredUserRoleSnapshot,
    getStoredUserRoleServerSnapshot,
  );
  const viewAsCustomer = useSyncExternalStore(
    subscribeViewAs,
    getViewAsSnapshot,
    getViewAsServerSnapshot,
  );
  const effectiveRole = getEffectiveRole(rawRole, viewAsCustomer);
  const isPlatformStaff = effectiveRole === "SUPER_ADMIN" || effectiveRole === "RESELLER";

  // SWR 10s live polling
  const {
    data: liveMetrics,
    error: metricsError,
    mutate: mutateMetrics,
    isValidating,
  } = useSWR<DashboardMetrics>(
    ["/api/dashboard/metrics", DEFAULT_TENANT_ID],
    () => fetchDashboardMetrics(DEFAULT_TENANT_ID),
    { refreshInterval: 10000, revalidateOnFocus: false },
  );

  const { data: freqRes, error: freqError, mutate: mutateFreq } = useSWR<{ data: Array<{ interval: string; devices: number }> }>("/api/charts/data-frequency", jsonFetcher, { refreshInterval: 30000 });
  const { data: brandRes, error: brandError, mutate: mutateBrand } = useSWR<{ data: Array<{ brand: string; count: number }> }>("/api/charts/brand-model", jsonFetcher, { refreshInterval: 30000 });
  const { data: groupRes, error: groupError, mutate: mutateGroup } = useSWR<{ data: Array<{ group: string; count: number }> }>("/api/charts/object-group", jsonFetcher, { refreshInterval: 30000 });
  const { data: usageRes, error: usageError, mutate: mutateUsage } = useSWR<{ data: Array<{ company: string; loggedIn: number; notLoggedIn: number }> }>("/api/charts/application-usage", jsonFetcher, { refreshInterval: 30000 });
  const { data: ticketsRes, error: ticketsError, mutate: mutateTickets } = useSWR<{ open: number; closed: number; total: number; data: Array<{ status: string; count: number; color: string }> }>("/api/charts/tickets-status", jsonFetcher, { refreshInterval: 30000 });
  const { data: errorRes, error: errorCodesError, mutate: mutateErrors } = useSWR<{ data: Array<{ errorCode: number; label: string; count: number }> }>("/api/charts/faulty-error-codes", jsonFetcher, { refreshInterval: 30000 });
  const { data: devProjRes } = useSWR<{ byModel: Array<{ model: string; devices: number }> }>("/api/charts/devices-vs-project", jsonFetcher, { refreshInterval: 30000 });
  const { data: hbSummary, isLoading: hbLoading } = useSWR<{ total: number; ONLINE: number; STALE: number; OFFLINE: number; NEVER_CONNECTED: number }>("/api/device-status/summary", jsonFetcher, { refreshInterval: 30000 });
  const { data: geofencesList } = useSWR<Array<{ id: string }>>("/api/settings/geofences", jsonFetcher, { refreshInterval: 60000 });
  const allChartErrors = [
    metricsError,
    freqError,
    brandError,
    groupError,
    usageError,
    ticketsError,
    errorCodesError,
  ];
  const isAuthError = allChartErrors.some(
    (err) => err instanceof ApiHttpError && err.status === 401,
  );
  const isInitialMetricsLoad =
    mode === "live" && !liveMetrics && !metricsError && !isAuthError;
  const chartOfflineError = allChartErrors.find(Boolean);

  const handleSeedFullFleet = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const result = await triggerFullFleetSeed();
      await mutateMetrics();
      setMode("live");
      setFeedback(
        `Seeded ${result.seededVehicles} vehicles and fleet data into PostgreSQL.`,
      );
    } catch {
      setFeedback("Backend API offline. Ensure NestJS is running to seed tenant data.");
    } finally {
      setSeeding(false);
    }
  };

  const metrics: DashboardMetrics =
    mode === "live" && liveMetrics ? liveMetrics : BENCHMARK_DASHBOARD_METRICS;

  const pct = (value: number) =>
    metrics.totalVehicles > 0
      ? ((value / metrics.totalVehicles) * 100).toFixed(2)
      : "0.00";

  const ringRadius = 48;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference *
    (1 - Math.min(100, Math.max(0, metrics.availabilityPercentage)) / 100);

  const inactiveBuckets = [
    { label: "> 7 days", count: metrics.inactiveBreakdown.over7Days, color: "#f59e0b" },
    { label: "> 30 days", count: metrics.inactiveBreakdown.over30Days, color: "#f97316" },
    { label: "> 90 days", count: metrics.inactiveBreakdown.over90Days, color: "#ef4444" },
  ];
  const maxInactiveBucket = Math.max(1, ...inactiveBuckets.map((b) => b.count));

  const fleetStatusCards = [
    { label: "Total Vehicles", count: metrics.totalVehicles, color: "#1D4ED8", icon: Truck, iconClass: "text-slate-600 dark:text-slate-200", subtitle: "Registered fleet" },
    { label: "Running", count: metrics.running, color: "#22c55e", icon: PlayCircle, iconClass: "text-emerald-500", subtitle: `${pct(metrics.running)}% of fleet` },
    { label: "Idle", count: metrics.idle, color: "#f59e0b", icon: PauseCircle, iconClass: "text-amber-500", subtitle: `${pct(metrics.idle)}% of fleet` },
    { label: "Stopped", count: metrics.stopped, color: "#ef4444", icon: Square, iconClass: "text-red-500", subtitle: `${pct(metrics.stopped)}% of fleet` },
    { label: "Inactive", count: metrics.inactive, color: "#64748b", icon: WifiOff, iconClass: "text-slate-400", subtitle: `${pct(metrics.inactive)}% of fleet` },
    { label: "No Data", count: metrics.noData ?? 0, color: "#94a3b8", icon: Clock, iconClass: "text-indigo-500", subtitle: `${pct(metrics.noData ?? 0)}% of fleet` },
  ];

  return (
    <AppShell
      title="Dashboard"
      subtitle="Live fleet status, tracker health, tickets, and insights"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium dark:border-[#1E3354] dark:bg-[#10213A]">
            <button
              type="button"
              onClick={() => setMode("benchmark")}
              className={`rounded-md px-2.5 py-1 cursor-pointer transition-colors ${
                mode === "benchmark"
                  ? "bg-[#0B1E3B] text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              Benchmark (957)
            </button>
            <button
              type="button"
              onClick={() => setMode("live")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 cursor-pointer transition-colors ${
                mode === "live"
                  ? "bg-[#0B1E3B] text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              <Database className="h-3 w-3" />
              Live DB {liveMetrics ? `(${liveMetrics.totalVehicles})` : ""}
            </button>
          </div>

          <button
            type="button"
            onClick={handleSeedFullFleet}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${seeding || isValidating ? "animate-spin" : ""}`} />
            {seeding ? "Seeding..." : "Sync Seed"}
          </button>

          <Link
            href="/tracking"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F]"
          >
            Live Map
          </Link>
        </div>
      }
    >
      <Breadcrumbs items={[{ label: "FleetPulse", href: "/dashboard" }, { label: "Executive Dashboard" }]} />
      <FleetHealthCard />

      {/* Multi-Dashboard Per User (Overview 15 / Pankaj 3 + Drag-Reorder) + Date Filter */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#1E3354]">
        <div className="flex-1 min-w-0">
          <MultiDashboardBar metrics={metrics} />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
          <Calendar className="ml-2 mr-1 h-3.5 w-3.5 text-slate-400" />
          {(["today", "7d", "30d"] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDateWindow(w)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                dateWindow === w
                  ? "bg-[#1D4ED8] text-white"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {w === "today" ? "Today" : w === "7d" ? "7 Days" : "30 Days"}
            </button>
          ))}
        </div>
      </div>

      {mode === "live" && isAuthError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div>
            <p className="font-bold">Sign in to see live fleet data</p>
            <p className="mt-0.5 text-amber-900 dark:text-amber-200">
              Your session has expired. Sign in to load live data, or view the sample snapshot.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode("benchmark")}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100 dark:bg-[#0B1E3B] dark:text-amber-100 cursor-pointer"
            >
              View Benchmark (957)
            </button>
            <Link
              href="/login"
              className="rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 font-semibold text-white hover:bg-[#16335F]"
            >
              Sign In
            </Link>
          </div>
        </div>
      )}

      {mode === "live" && !isAuthError && !isOffline && graceElapsed && chartOfflineError && (
        <ErrorState
          title="Live fleet data unavailable"
          message="We couldn't reach the server right now. Showing your last saved snapshot until we reconnect."
          onRetry={() => void Promise.all([mutateMetrics(), mutateFreq(), mutateBrand(), mutateGroup(), mutateUsage(), mutateTickets(), mutateErrors()])}
          supportHref="/help"
          supportLabel="Contact Support"
        />
      )}

      {mode === "live" && liveMetrics && liveMetrics.totalVehicles === 0 && (
        <EmptyState
          title="No vehicles yet"
          description="Import a CSV or add your first vehicle to unlock live tracking, reports, and alerts."
          actionLabel="Add your first vehicle"
          onAction={() => router.push("/vehicles")}
        />
      )}

      {mode === "live" && Array.isArray(geofencesList) && geofencesList.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-[#1E3354] dark:bg-[#10213A]">
          <span className="font-medium text-slate-700 dark:text-slate-200">No geofences configured yet — outline depots and yards for arrival alerts.</span>
          <Link href="/geofences" className="rounded-lg border border-[#1D4ED8] bg-white px-3 py-1 font-semibold text-[#1D4ED8] dark:bg-[#0B1E3B] dark:text-sky-200">Draw a geofence</Link>
        </div>
      )}

      {feedback && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-900">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Hero Fleet Status Card */}
      <section className="fp-card p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Fleet Status
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e] animate-pulse" />
                {mode === "live" && liveMetrics ? "Live Data · Updated every 10s" : "Benchmark Snapshot"}
              </span>
            </div>

            <div className="flex flex-wrap items-baseline gap-3">
              <span className="text-4xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {metrics.availabilityPercentage.toFixed(2)}%
              </span>
              <span className="text-sm font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {metrics.availableVehicles.toLocaleString()} of {metrics.totalVehicles.toLocaleString()} vehicles reporting
              </span>
            </div>

            <div className="max-w-2xl pt-1">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162C4D]">
                <div style={{ width: `${pct(metrics.running)}%`, backgroundColor: "#22c55e" }} className="transition-all duration-300" />
                <div style={{ width: `${pct(metrics.idle)}%`, backgroundColor: "#f59e0b" }} className="transition-all duration-300" />
                <div style={{ width: `${pct(metrics.stopped)}%`, backgroundColor: "#ef4444" }} className="transition-all duration-300" />
                <div style={{ width: `${pct(metrics.inactive)}%`, backgroundColor: "#64748b" }} className="transition-all duration-300" />
                <div style={{ width: `${pct(metrics.noData ?? 0)}%`, backgroundColor: "#94a3b8" }} className="transition-all duration-300" />
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#22c55e]" />Running <strong className="text-slate-900 dark:text-white">{metrics.running}</strong></span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#f59e0b]" />Idle <strong className="text-slate-900 dark:text-white">{metrics.idle}</strong></span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#ef4444]" />Stopped <strong className="text-slate-900 dark:text-white">{metrics.stopped}</strong></span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#64748b]" />Inactive <strong className="text-slate-900 dark:text-white">{metrics.inactive}</strong></span>
                <span><span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[#94a3b8]" />No Data <strong className="text-slate-900 dark:text-white">{metrics.noData ?? 0}</strong></span>
              </div>
            </div>
          </div>

          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <svg className="h-28 w-28 -rotate-90" viewBox="0 0 116 116">
              <circle cx="58" cy="58" r={ringRadius} fill="none" stroke="currentColor" className="text-slate-200 dark:text-[#1E3354]" strokeWidth="10" />
              <circle
                cx="58"
                cy="58"
                r={ringRadius}
                fill="none"
                stroke="#22c55e"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-lg font-bold text-slate-900 tabular-nums dark:text-white">
                {metrics.availabilityPercentage.toFixed(1)}%
              </span>
              <span className="text-[10px] font-medium text-slate-500">Available</span>
            </div>
          </div>
        </div>
      </section>

      {/* 6 Status KPI Cards */}
      <section className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6" data-testid={isInitialMetricsLoad ? "dashboard-kpi-skeleton" : "dashboard-kpi-grid"}>
        {isInitialMetricsLoad
          ? Array.from({ length: 6 }).map((_, idx) => <CardSkeleton key={idx} />)
          : fleetStatusCards.map((card) => {
          const Icon = card.icon;
          const share = card.label === "Total Vehicles" ? 100 : Number(pct(card.count));
          return (
            <div
              key={card.label}
              className="fp-card p-5"
              style={{ borderTopWidth: "3px", borderTopColor: card.color }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {card.label}
                </span>
                <Icon className={`h-4 w-4 ${card.iconClass}`} aria-hidden="true" />
              </div>
              <div className="mt-3 text-4xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {card.count.toLocaleString()}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {card.subtitle}
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162C4D]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, share)}%`, backgroundColor: card.color }}
                />
              </div>
            </div>
          );
        })}
      </section>

      {/* Operational Widgets Row: Immobilized / Inactive 9-9-9 / Alerts / Faulty */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="group fp-card p-5 lg:col-span-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Immobilize Status</h3>
            <Lock className="h-4 w-4 text-red-500 transition-transform duration-150 group-hover:scale-105" aria-hidden="true" />
          </div>
          <div className="my-4 flex items-baseline gap-2.5">
            <span className="rounded-md bg-[#dc2626] px-2 py-0.5 text-xs font-bold text-white">ON</span>
            <span className="text-4xl font-bold text-slate-900 tabular-nums dark:text-white">
              {metrics.immobilizedOn.toLocaleString()}
            </span>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            OFF (Normal): <strong className="text-slate-800 dark:text-slate-200">{metrics.immobilizedOff.toLocaleString()}</strong>
          </div>
        </div>

        <div className="fp-card p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Inactive Devices</h3>
              <p className="text-[11px] text-slate-500">Offline ranges (&gt;7d / &gt;30d / &gt;90d)</p>
            </div>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-4 space-y-3">
            {inactiveBuckets.map((b) => (
              <div key={b.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{b.label}</span>
                  <span className="font-bold text-slate-900 tabular-nums dark:text-white">{b.count}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162C4D]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(8, (b.count / maxInactiveBucket) * 100)}%`, backgroundColor: b.color }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <Link href="/alerts" className="fp-card p-5 lg:col-span-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Alerts</h3>
            <BellRing className="h-4 w-4 text-red-500" aria-hidden="true" />
          </div>
          <div className="my-4 text-4xl font-bold text-slate-900 tabular-nums dark:text-white">
            {metrics.alertsCount.toLocaleString()}
          </div>
          <div className="flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {metrics.alertsCount === 0 ? "Create your first alert rule →" : "Open alert log →"}
          </div>
        </Link>

        <div className="group fp-card p-5 lg:col-span-3 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Faulty Devices</h3>
            <Wrench className="h-4 w-4 text-amber-500 transition-transform duration-150 group-hover:scale-105" aria-hidden="true" />
          </div>
          <div className="my-4 text-4xl font-bold text-[#b91c1c] tabular-nums">
            {metrics.faultyDevices.toLocaleString()}
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#b91c1c] dark:bg-red-950/50">
            Needs inspection
          </span>
        </div>
      </section>

      {/* Executive Analytics Grid (PDF Benchmark Charts) */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Data Frequency */}
        <div className="group fp-card p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Data Frequency</h3>
            <BarChart3 className="h-4 w-4 text-indigo-500 transition-transform duration-150 group-hover:scale-105" aria-hidden="true" />
          </div>
          <p className="text-[11px] text-slate-500">Reporting interval distribution</p>
          <div className="mt-3 h-56">
            {freqError || (freqRes && freqRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{freqError ? "We couldn't load live data right now. Try again in a moment." : "We haven't received any tracker update intervals yet."}</span>
                {freqError && <button type="button" onClick={() => void mutateFreq()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={freqRes?.data ?? []}>
                  <defs>
                    <linearGradient id="fpFreqGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1D4ED8" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#38BDF8" stopOpacity={0.55} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                  <XAxis dataKey="interval" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip content={<GlassChartTooltip />} />
                  <Bar dataKey="devices" name="Devices" fill="url(#fpFreqGrad)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Vehicle Make / Model Donut */}
        <div className="fp-card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Vehicle Make / Model</h3>
          <p className="text-[11px] text-slate-500">Manufacturer mix including EV fleet</p>
          <div className="relative mt-3 h-56">
            {brandError || (brandRes && brandRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{brandError ? "Live brand breakdown unavailable — reconnect API to load chart." : "No vehicle brand records yet."}</span>
                {brandError && <button type="button" onClick={() => void mutateBrand()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={(brandRes?.data ?? []).slice(0, 7)} dataKey="count" nameKey="brand" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {(brandRes?.data ?? []).slice(0, 7).map((entry, idx) => (
                        <Cell key={entry.brand} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip content={<GlassChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: "10px" }} />
                  </PieChart>
                </ResponsiveContainer>
                {(brandRes?.data ?? []).length > 0 && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-7">
                    <span className="text-xl font-bold text-slate-900 tabular-nums dark:text-white">{metrics.totalVehicles}</span>
                    <span className="text-[9px] font-semibold uppercase text-slate-400">Vehicles</span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Vehicle Groups */}
        <div className="fp-card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Vehicle Groups</h3>
          <p className="text-[11px] text-slate-500">Operational division allocation</p>
          <div className="mt-3 h-56">
            {groupError || (groupRes && groupRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{groupError ? "Live group breakdown unavailable — reconnect API to load chart." : "No vehicle groups yet."}</span>
                {groupError && <button type="button" onClick={() => void mutateGroup()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={groupRes?.data ?? []} layout="vertical" margin={{ left: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                  <XAxis type="number" tick={{ fontSize: 10 }} />
                  <YAxis type="category" dataKey="group" width={95} tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip />} />
                  <Bar dataKey="count" name="Objects" fill="#0B1E3B" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Application Usage Stacked Bar */}
        <div className="fp-card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Application Usage</h3>
          <p className="text-[11px] text-slate-500">Active &lt;24h vs inactive by company</p>
          <div className="mt-3 h-56">
            {usageError || (usageRes && usageRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{usageError ? "Live usage metrics unavailable — reconnect API to load chart." : "No usage records yet."}</span>
                {usageError && <button type="button" onClick={() => void mutateUsage()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={usageRes?.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                  <XAxis dataKey="company" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip content={<GlassChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: "10px" }} />
                  <Bar dataKey="loggedIn" name="Active 24h" stackId="a" fill="#22c55e" />
                  <Bar dataKey="notLoggedIn" name="Inactive" stackId="a" fill="#cbd5e1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Tickets by Status */}
        <div className="fp-card p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tickets by Status</h3>
              <p className="text-[11px] text-slate-500 tabular-nums">
                {ticketsRes ? `${ticketsRes.open} Open / ${ticketsRes.closed} Closed / ${ticketsRes.total} Total` : "CRM Summary"}
              </p>
            </div>
            <Link href="/crm" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">View</Link>
          </div>
          <div className="mt-3 h-56">
            {ticketsError || (ticketsRes && ticketsRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{ticketsError ? "Live CRM status unavailable — reconnect API to load chart." : "No support tickets yet."}</span>
                {ticketsError && <button type="button" onClick={() => void mutateTickets()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ticketsRes?.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                  <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip content={<GlassChartTooltip />} />
                  <Bar dataKey="count" name="Tickets" radius={[6, 6, 0, 0]}>
                    {(ticketsRes?.data ?? []).map((e) => (
                      <Cell key={e.status} fill={e.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Faulty Devices Error Codes (x = 1, 4, 7, 10) */}
        <div className="fp-card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Faulty Device Error Codes</h3>
          <p className="text-[11px] text-slate-500">Hardware error buckets (x = 1, 4, 7, 10)</p>
          <div className="mt-3 h-56">
            {errorCodesError || (errorRes && errorRes.data.length === 0) ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-600 dark:border-[#1E3354] dark:bg-[#10213A]/60 dark:text-slate-300">
                <span>{errorCodesError ? "Live error code breakdown unavailable — reconnect API to load chart." : "No device error events logged."}</span>
                {errorCodesError && <button type="button" onClick={() => void mutateErrors()} className="mt-2 rounded-md bg-[#0B1E3B] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">Retry</button>}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={errorRes?.data ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" strokeOpacity={0.5} />
                  <XAxis dataKey="errorCode" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip content={<GlassChartTooltip />} />
                  <Bar dataKey="count" name="Events" fill="#b91c1c" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Immobilize Configured/Not Configured Donut */}
        <div className="fp-card p-5 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Immobilize Config</h3>
          <p className="text-[11px] text-slate-500">Configured vs Not Configured</p>
          <div className="mt-3 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[
                    { name: "Configured", value: metrics.immobilizedOn, color: "#dc2626" },
                    { name: "Not Configured", value: metrics.immobilizedOff, color: "#cbd5e1" },
                  ]}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={44}
                  outerRadius={70}
                  paddingAngle={2}
                >
                  <Cell fill="#dc2626" />
                  <Cell fill="#cbd5e1" />
                </Pie>
                <Tooltip content={<GlassChartTooltip />} />
                <Legend wrapperStyle={{ fontSize: "10px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Model-wise Device Allocation */}
        <div className="fp-card p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Model-wise Device</h3>
              <p className="text-[11px] text-slate-500">Hardware distribution across fleet</p>
            </div>
            <Link href="/device-health" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">Health</Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {(devProjRes?.byModel ?? []).slice(0, 5).map((m) => (
              <div key={m.model} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="truncate font-semibold text-slate-700 dark:text-slate-200">{m.model}</span>
                  <span className="font-bold tabular-nums text-slate-900 dark:text-white">{m.devices}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#162C4D]">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8]"
                    style={{ width: `${Math.min(100, Math.max(4, (m.devices / Math.max(1, metrics.totalVehicles)) * 100))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Device Status & Pairing Summary (customer-safe — no gateway/port links) */}
        <div className="fp-card flex flex-col justify-between p-5 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <MapIcon className="h-4 w-4 text-blue-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Tracker Connectivity</h3>
              </div>
              {isPlatformStaff && (
                <div className="flex items-center gap-2">
                  <Link href="/pair-device" className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300">Add Tracker</Link>
                  <Link href="/gateway" className="text-[11px] font-semibold text-[#1D4ED8] hover:underline">Gateway</Link>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500">Live 60s check-in summary</p>
            {hbLoading ? (
              <div className="mt-3"><LoadingSkeleton rows={2} columns={2} /></div>
            ) : hbSummary && hbSummary.total === 0 ? (
              <div className="mt-3 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs dark:border-[#1E3354]">
                <p className="text-slate-600 dark:text-slate-300">
                  {isPlatformStaff
                    ? "We haven't received any data from a tracker yet. Add a tracker and check the wiring."
                    : "No trackers are active yet. Your FleetPulse team will link your hardware."}
                </p>
                {isPlatformStaff && (
                  <Link href="/pair-device" className="mt-2 inline-block rounded-lg bg-[#0B1E3B] px-3 py-1.5 font-semibold text-white">Add Tracker</Link>
                )}
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-emerald-50 p-2.5 dark:bg-emerald-950/30"><div className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-200">ONLINE</div><div className="text-lg font-bold tabular-nums text-emerald-900 dark:text-white">{hbSummary?.ONLINE ?? 0}</div></div>
                <div className="rounded-lg bg-amber-50 p-2.5 dark:bg-amber-950/30"><div className="text-[10px] font-semibold text-amber-800 dark:text-amber-200">STALE</div><div className="text-lg font-bold tabular-nums text-amber-900 dark:text-white">{hbSummary?.STALE ?? 0}</div></div>
                <div className="rounded-lg bg-red-50 p-2.5 dark:bg-red-950/30"><div className="text-[10px] font-semibold text-red-800 dark:text-red-200">OFFLINE</div><div className="text-lg font-bold tabular-nums text-red-900 dark:text-white">{hbSummary?.OFFLINE ?? 0}</div></div>
                <div className="rounded-lg bg-slate-100 p-2.5 dark:bg-slate-800"><div className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">NEVER SEEN</div><div className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{hbSummary?.NEVER_CONNECTED ?? 0}</div></div>
              </div>
            )}
          </div>
          <Link
            href="/tracking"
            className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg bg-[#0B1E3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#16335F]"
          >
            Open Live Map →
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
