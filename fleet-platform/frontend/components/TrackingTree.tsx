"use client";

import { useState } from "react";
import {
  BatteryCharging,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Code2,
  DoorOpen,
  FolderTree,
  KeyRound,
  Lock,
  Search,
  Signal,
  Wrench,
  Zap,
} from "lucide-react";
import type { TrackingVehicle, VehicleStatus } from "@/lib/api";

const STATUS_DOT: Record<VehicleStatus, string> = {
  RUNNING: "bg-[#22c55e]",
  IDLE: "bg-[#f59e0b]",
  STOPPED: "bg-[#ef4444]",
  INACTIVE: "bg-[#64748b]",
  NO_DATA: "bg-[#94a3b8]",
};

export interface TreeHierarchyGroup {
  companyName: string;
  count: number;
  branches: Array<{ branchName: string; vehicles: TrackingVehicle[] }>;
}

interface TrackingTreeProps {
  loading?: boolean;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  statusFilter: VehicleStatus | "ALL";
  onStatusFilterChange: (s: VehicleStatus | "ALL") => void;
  statusCounts: {
    RUNNING: number;
    IDLE: number;
    STOPPED: number;
    INACTIVE: number;
    NO_DATA: number;
    TOTAL: number;
  };
  hierarchy: TreeHierarchyGroup[];
  selectedVehicleId: string | null;
  onSelectVehicle: (id: string) => void;
  onInspectCode?: (v: TrackingVehicle) => void;
}

export function TrackingTree({
  loading = false,
  searchInputRef,
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  statusCounts,
  hierarchy,
  selectedVehicleId,
  onSelectVehicle,
  onInspectCode,
}: TrackingTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      aria-label="Fleet vehicle hierarchy"
      className="flex h-[38vh] w-full flex-col border-b border-slate-200 bg-white dark:border-[#1E3354] dark:bg-[#0B182C] lg:h-full lg:w-[30%] lg:min-w-[340px] lg:max-w-[440px] lg:shrink-0 lg:border-r lg:border-b-0"
    >
      <div className="space-y-2 border-b border-slate-200 p-3 dark:border-[#1E3354]">
        {/* Top Live Status Bar */}
        <div className="grid grid-cols-6 gap-1 text-center text-[10px] font-bold tabular-nums">
          {([
            ["RUN", statusCounts.RUNNING, "bg-emerald-50 text-[#15803d]"],
            ["IDL", statusCounts.IDLE, "bg-amber-50 text-[#92400e]"],
            ["STP", statusCounts.STOPPED, "bg-red-50 text-[#b91c1c]"],
            ["INA", statusCounts.INACTIVE, "bg-slate-100 text-[#475569]"],
            ["NOD", statusCounts.NO_DATA, "bg-slate-50 text-[#64748b]"],
            ["ALL", statusCounts.TOTAL, "bg-[#0B1E3B] text-white"],
          ] as const).map(([lbl, cnt, cls]) => (
            <div key={lbl} className={`rounded py-1 ${cls}`}>
              <div className="text-[11px]">{cnt}</div>
              <div className="text-[8px] font-semibold opacity-90">{lbl}</div>
            </div>
          ))}
        </div>

        {/* Exact Search Placeholder */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            aria-label="Search fleet vehicles"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by IMEI, VIN, Registration, Object Model, SIM Number, etc."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-[11px] text-slate-900 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1">
          <div className="flex flex-wrap gap-1">
            {(["ALL", "RUNNING", "IDLE", "STOPPED", "INACTIVE", "NO_DATA"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onStatusFilterChange(s)}
                className={`rounded-md px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                  statusFilter === s
                    ? "bg-[#0B1E3B] text-white"
                    : "bg-slate-100 text-slate-700 dark:bg-[#10213A] dark:text-slate-300"
                }`}
              >
                {s === "ALL" ? `All (${statusCounts.TOTAL})` : s === "NO_DATA" ? "NoData" : s}
              </button>
            ))}
          </div>
          {checkedIds.size > 0 && (
            <span className="text-[10px] font-bold text-[#1D4ED8] tabular-nums">
              {checkedIds.size} selected
            </span>
          )}
        </div>
      </div>

      {/* Collapsible Tree + Skeleton Loader */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2" tabIndex={0}>
        {loading ? (
          <div className="space-y-2 p-1" aria-label="Loading fleet tree">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-slate-100 dark:bg-[#10213A]" />
            ))}
          </div>
        ) : hierarchy.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">No matching vehicles found.</div>
        ) : (
          hierarchy.map((company) => {
            const cKey = `c:${company.companyName}`;
            const cClosed = Boolean(collapsed[cKey]);
            return (
              <div key={company.companyName} className="rounded-lg border border-slate-200/80 bg-slate-50/50 dark:border-[#1E3354] dark:bg-[#0F1E35]">
                <button
                  type="button"
                  onClick={() => setCollapsed((p) => ({ ...p, [cKey]: !cClosed }))}
                  className="flex w-full items-center justify-between px-2.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {cClosed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    <Building2 className="h-3.5 w-3.5 text-[#1D4ED8]" />
                    <span className="truncate">{company.companyName}</span>
                  </span>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-[#1A3356]">{company.count}</span>
                </button>

                {!cClosed && (
                  <div className="space-y-1 px-2 pb-2">
                    {company.branches.map((branch) => {
                      const bKey = `${cKey}:${branch.branchName}`;
                      const bClosed = Boolean(collapsed[bKey]);
                      return (
                        <div key={branch.branchName} className="pl-2">
                          <button
                            type="button"
                            onClick={() => setCollapsed((p) => ({ ...p, [bKey]: !bClosed }))}
                            className="flex w-full items-center justify-between rounded px-1.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                          >
                            <span className="flex items-center gap-1 truncate">
                              {bClosed ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                              <FolderTree className="h-3 w-3" />
                              <span className="truncate">{branch.branchName}</span>
                            </span>
                            <span className="text-[10px] text-slate-500 tabular-nums">{branch.vehicles.length}</span>
                          </button>

                          {!bClosed && (
                            <ul className="mt-1 space-y-1 pl-1">
                              {branch.vehicles.slice(0, 120).map((v) => (
                                <li
                                  key={v.id}
                                  className={`flex items-start gap-2 rounded-md border px-2 py-2 text-xs ${
                                    v.id === selectedVehicleId
                                      ? "border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/40"
                                      : "border-transparent bg-white hover:border-slate-200 dark:bg-[#0B182C]"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checkedIds.has(v.id)}
                                    onChange={() => toggleChecked(v.id)}
                                    aria-label={`Select ${v.registrationNumber}`}
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 cursor-pointer"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <button
                                      type="button"
                                      onClick={() => onSelectVehicle(v.id)}
                                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                                    >
                                      <span className="flex min-w-0 items-center gap-1.5">
                                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_DOT[v.status]}`} />
                                        <span className="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                                          {v.registrationNumber}
                                        </span>
                                        {v.isImmobilized && <Lock className="h-3 w-3 text-[#dc2626]" aria-label="Immobilized" />}
                                        {v.isFaulty && <Wrench className="h-3 w-3 text-[#b91c1c]" aria-label="Faulty device" />}
                                      </span>
                                      <span className="shrink-0 text-[11px] font-bold tabular-nums text-slate-800 dark:text-slate-100">
                                        {v.speedKmh.toFixed(0)} km/h
                                      </span>
                                    </button>
                                    <div className="truncate text-[10px] text-slate-600 dark:text-slate-400">
                                      {v.name} · {v.branchName}, Sydney NSW · {v.lastPositionAt ? v.lastPositionAt.slice(11, 16) : "--:--"} UTC
                                    </div>
                                    <div className="flex items-center justify-between text-[9px] text-slate-500">
                                      <span className="flex items-center gap-1.5">
                                        <KeyRound className={`h-3 w-3 ${v.status === "RUNNING" || v.status === "IDLE" ? "text-[#15803d]" : "text-slate-400"}`} aria-label="Ignition" />
                                        <Signal className={`h-3 w-3 ${v.status !== "NO_DATA" ? "text-[#1D4ED8]" : "text-slate-400"}`} aria-label="GPS Signal" />
                                        <BatteryCharging className="h-3 w-3 text-[#15803d]" aria-label="Battery" />
                                        <DoorOpen className="h-3 w-3 text-slate-500" aria-label="Door status" />
                                        <Lock className={`h-3 w-3 ${v.isImmobilized ? "text-[#b91c1c]" : "text-slate-400"}`} aria-label="Immobilizer" />
                                        <Zap className="h-3 w-3 text-amber-600" aria-label="Voltage" />
                                        <span className="font-mono font-semibold tabular-nums">
                                          {v.status === "RUNNING" ? "13.8V" : v.status === "IDLE" ? "13.2V" : "12.4V"}
                                        </span>
                                      </span>
                                      <span className="flex items-center gap-1.5">
                                        <a href={`/reports?vehicle=${v.id}`} aria-label={`History for ${v.registrationNumber}`} className="text-slate-500 hover:text-[#1D4ED8]">
                                          <Calendar className="h-3 w-3" />
                                        </a>
                                        <button
                                          type="button"
                                          aria-label={`Device details for ${v.registrationNumber}`}
                                          onClick={() => onInspectCode?.(v)}
                                          className="text-slate-500 hover:text-[#1D4ED8] cursor-pointer"
                                        >
                                          <Code2 className="h-3 w-3" />
                                        </button>
                                      </span>
                                    </div>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
