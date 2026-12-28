"use client";

import Link from "next/link";
import { useState } from "react";
import {
  BatteryCharging,
  Building2,
  Calendar,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns3,
  DoorClosed,
  FolderKanban,
  FolderTree,
  KeyRound,
  Lock,
  PanelLeftClose,
  Signal,
  UserCheck,
  Users,
  Wrench,
  Zap,
} from "lucide-react";
import type { TrackingVehicle, VehicleStatus } from "@/lib/api";
import { DEFAULT_TREE_COLS, type TreeColumnPrefs } from "@/components/TrackingPreferencesModal";

const STATUS_DOT: Record<VehicleStatus, string> = {
  RUNNING: "bg-[#22c55e]",
  IDLE: "bg-[#f59e0b]",
  STOPPED: "bg-[#ef4444]",
  INACTIVE: "bg-[#64748b]",
  NO_DATA: "bg-[#94a3b8]",
};

export interface TreeVehicleGroup {
  groupName: string;
  vehicles: TrackingVehicle[];
}

export interface TreeHierarchyGroup {
  companyName: string;
  count: number;
  branches: Array<{
    branchName: string;
    groups: TreeVehicleGroup[];
    count: number;
  }>;
}

export type TrackingSortBy = "registration" | "lastUpdate" | "speed" | "distance" | "status";

function isTelemetryStale(lastPositionAt: string | null, status: VehicleStatus): boolean {
  if (status === "NO_DATA" || !lastPositionAt) return true;
  const ts = new Date(lastPositionAt).getTime();
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts > 15 * 60_000;
}

function formatCommTime(iso: string | null): string {
  if (!iso) return "No comm";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "No comm";
  const min = Math.floor((Date.now() - ts) / 60_000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;
}

interface TrackingTreeProps {
  loading?: boolean;
  widthPx?: number;
  columnPrefs?: TreeColumnPrefs;
  onOpenColumns?: () => void;
  onCollapse?: () => void;
  sortBy: TrackingSortBy;
  onSortByChange: (s: TrackingSortBy) => void;
  showSelectedOnly: boolean;
  onShowSelectedOnlyChange: (v: boolean) => void;
  checkedIds: Set<string>;
  onToggleChecked: (id: string) => void;
  onToggleGroupChecked: (ids: string[], checked: boolean) => void;
  onSelectAllFiltered: () => void;
  onClearAllChecked: () => void;
  filteredCount: number;
  hierarchy: TreeHierarchyGroup[];
  selectedVehicleId: string | null;
  onSelectVehicle: (id: string) => void;
  onOpenPlayback: (vehicleId: string) => void;
  onInspectCode?: (v: TrackingVehicle) => void;
}

export function TrackingTree({
  loading = false,
  widthPx,
  columnPrefs = DEFAULT_TREE_COLS,
  onOpenColumns,
  onCollapse,
  sortBy,
  onSortByChange,
  showSelectedOnly,
  onShowSelectedOnlyChange,
  checkedIds,
  onToggleChecked,
  onToggleGroupChecked,
  onSelectAllFiltered,
  onClearAllChecked,
  filteredCount,
  hierarchy,
  selectedVehicleId,
  onSelectVehicle,
  onOpenPlayback,
  onInspectCode,
}: TrackingTreeProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [expandedGroups, setExpandedGroups] = useState<Record<string, number>>({});

  return (
    <section
      aria-label="Fleet vehicle hierarchy"
      style={widthPx ? { width: `${widthPx}px` } : undefined}
      className="flex h-[38vh] w-full flex-col border-b border-slate-200 bg-white dark:border-[#1E3354] dark:bg-[#0B182C] lg:h-full lg:w-[340px] lg:shrink-0 lg:border-r lg:border-b-0"
    >
      <div className="space-y-2 border-b border-slate-200 px-3 py-2 dark:border-[#1E3354]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
            Objects ({filteredCount})
          </span>
          <div className="flex items-center gap-1">
            <Link href="/settings/general" title="Users" aria-label="Manage users" className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#10213A]">
              <Users className="h-3.5 w-3.5" />
            </Link>
            <Link href="/drivers" title="Drivers" aria-label="Manage drivers" className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#10213A]">
              <UserCheck className="h-3.5 w-3.5" />
            </Link>
            {onOpenColumns && (
              <button
                type="button"
                title="Choose Columns"
                aria-label="Choose columns"
                onClick={onOpenColumns}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#10213A] cursor-pointer"
              >
                <Columns3 className="h-3.5 w-3.5" />
              </button>
            )}
            <select
              aria-label="Sort vehicles"
              value={sortBy}
              onChange={(e) => onSortByChange(e.target.value as TrackingSortBy)}
              className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10.5px] dark:border-[#1E3354] dark:bg-[#10213A]"
            >
              <option value="registration">Sort: Plate</option>
              <option value="status">Sort: Status</option>
              <option value="lastUpdate">Sort: Last Update</option>
              <option value="speed">Sort: Speed</option>
              <option value="distance">Sort: Distance</option>
            </select>
            {onCollapse && (
              <button
                type="button"
                title="Collapse vehicle panel"
                aria-label="Collapse vehicle panel"
                onClick={onCollapse}
                className="hidden rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex dark:hover:bg-[#10213A] cursor-pointer"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSelectAllFiltered}
              className="font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
            >
              Select all
            </button>
            {checkedIds.size > 0 && (
              <button
                type="button"
                onClick={onClearAllChecked}
                className="font-semibold text-slate-500 hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          <label className="flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showSelectedOnly}
              onChange={(e) => onShowSelectedOnlyChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded"
            />
            Selected only {checkedIds.size > 0 ? `(${checkedIds.size})` : ""}
          </label>
        </div>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2" tabIndex={0}>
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
            const companyIds = company.branches.flatMap((b) => b.groups.flatMap((g) => g.vehicles.map((v) => v.id)));
            const allCompanyChecked = companyIds.length > 0 && companyIds.every((id) => checkedIds.has(id));

            return (
              <div
                key={company.companyName}
                className="rounded-lg border border-slate-200/80 bg-slate-50/50 dark:border-[#1E3354] dark:bg-[#0F1E35]"
              >
                <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <input
                      type="checkbox"
                      aria-label={`Select company ${company.companyName}`}
                      checked={allCompanyChecked}
                      onChange={(e) => onToggleGroupChecked(companyIds, e.target.checked)}
                      className="h-3.5 w-3.5 rounded cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setCollapsed((p) => ({ ...p, [cKey]: !cClosed }))}
                      className="flex min-w-0 items-center gap-1 cursor-pointer"
                    >
                      {cClosed ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-[#1D4ED8]" />
                      <span className="truncate">{company.companyName}</span>
                    </button>
                  </div>
                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] tabular-nums dark:bg-[#1A3356]">
                    {company.count}
                  </span>
                </div>

                {!cClosed && (
                  <div className="space-y-1 px-1.5 pb-1.5">
                    {company.branches.map((branch) => {
                      const bKey = `${cKey}:${branch.branchName}`;
                      const bClosed = Boolean(collapsed[bKey]);
                      const branchIds = branch.groups.flatMap((g) => g.vehicles.map((v) => v.id));
                      const allBranchChecked = branchIds.length > 0 && branchIds.every((id) => checkedIds.has(id));

                      return (
                        <div key={branch.branchName} className="pl-1.5">
                          <div className="flex items-center justify-between gap-1 rounded px-1 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            <div className="flex min-w-0 items-center gap-1">
                              <input
                                type="checkbox"
                                aria-label={`Select branch ${branch.branchName}`}
                                checked={allBranchChecked}
                                onChange={(e) => onToggleGroupChecked(branchIds, e.target.checked)}
                                className="h-4 w-4 shrink-0 rounded cursor-pointer"
                              />
                              <button
                                type="button"
                                onClick={() => setCollapsed((p) => ({ ...p, [bKey]: !bClosed }))}
                                className="flex min-h-[24px] min-w-[24px] items-center gap-1 cursor-pointer"
                              >
                                {bClosed ? <ChevronRight className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}
                                <FolderTree className="h-3 w-3 shrink-0" />
                                <span className="truncate">{branch.branchName}</span>
                              </button>
                            </div>
                            <span className="text-[10px] text-slate-500 tabular-nums">{branch.count}</span>
                          </div>

                          {!bClosed && (
                            <div className="space-y-1 pl-2">
                              {branch.groups.map((grp) => {
                                const gKey = `${bKey}:${grp.groupName}`;
                                const gClosed = Boolean(collapsed[gKey]);
                                const groupIds = grp.vehicles.map((v) => v.id);
                                const allGroupChecked = groupIds.length > 0 && groupIds.every((id) => checkedIds.has(id));
                                const limit = expandedGroups[gKey] ?? 60;
                                const visible = grp.vehicles.slice(0, limit);

                                return (
                                  <div key={grp.groupName}>
                                    <div className="flex items-center justify-between rounded px-1 py-0.5 text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                                      <div className="flex min-w-0 items-center gap-1">
                                        <input
                                          type="checkbox"
                                          aria-label={`Select group ${grp.groupName}`}
                                          checked={allGroupChecked}
                                          onChange={(e) => onToggleGroupChecked(groupIds, e.target.checked)}
                                          className="h-4 w-4 shrink-0 rounded cursor-pointer"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => setCollapsed((p) => ({ ...p, [gKey]: !gClosed }))}
                                          className="flex min-h-[24px] min-w-[24px] items-center gap-1 cursor-pointer"
                                        >
                                          {gClosed ? <ChevronRight className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}
                                          <FolderKanban className="h-3 w-3 shrink-0 text-[#0EA5E9]" />
                                          <span className="truncate">{grp.groupName}</span>
                                        </button>
                                      </div>
                                      <span className="text-[9.5px] font-medium text-slate-600 tabular-nums dark:text-slate-300">{grp.vehicles.length}</span>
                                    </div>

                                    {!gClosed && (
                                      <ul className="mt-1 space-y-1 pl-0.5">
                                        {visible.map((v) => {
                                          const stale = isTelemetryStale(v.lastPositionAt, v.status);
                                          return (
                                            <li
                                              key={v.id}
                                              className={`flex items-start gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors ${
                                                v.id === selectedVehicleId
                                                  ? "border-[#1D4ED8] bg-blue-50 dark:bg-blue-950/40"
                                                  : "border-transparent bg-white hover:border-slate-200 dark:bg-[#0B182C]"
                                              }`}
                                            >
                                              {columnPrefs.showCheckbox && (
                                                <input
                                                  type="checkbox"
                                                  checked={checkedIds.has(v.id)}
                                                  onChange={() => onToggleChecked(v.id)}
                                                  aria-label={`Select ${v.registrationNumber}`}
                                                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 cursor-pointer"
                                                />
                                              )}
                                              <div className="min-w-0 flex-1 space-y-0.5">
                                                <button
                                                  type="button"
                                                  onClick={() => onSelectVehicle(v.id)}
                                                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                                                >
                                                  <span className="flex min-w-0 items-center gap-1.5">
                                                    {columnPrefs.showStatusDot && (
                                                      <span className="relative flex h-2.5 w-2.5 shrink-0">
                                                        {!stale && v.status === "RUNNING" && (
                                                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                                                        )}
                                                        <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${STATUS_DOT[v.status]}`} />
                                                      </span>
                                                    )}
                                                    <span className="truncate font-mono text-[11px] font-bold text-slate-900 dark:text-white">
                                                      {v.registrationNumber}
                                                    </span>
                                                    {v.isImmobilized && <Lock className="h-3 w-3 shrink-0 text-[#dc2626]" aria-label="Immobilized" />}
                                                    {v.isFaulty && <Wrench className="h-3 w-3 shrink-0 text-[#b91c1c]" aria-label="Faulty device" />}
                                                  </span>
                                                  {columnPrefs.showSpeed && (
                                                    <span className="shrink-0 text-[10.5px] font-bold tabular-nums text-slate-800 dark:text-slate-100">
                                                      {v.speedKmh.toFixed(0)} km/h
                                                    </span>
                                                  )}
                                                </button>
                                                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                                                  <span className="truncate">{v.name}</span>
                                                  {columnPrefs.showTimestamp && (
                                                    <span className={`shrink-0 text-[9.5px] font-medium ${stale ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
                                                      {formatCommTime(v.lastCommunicationAt ?? v.lastPositionAt)}
                                                    </span>
                                                  )}
                                                </div>
                                                {columnPrefs.showAddress && (
                                                  <div className="truncate text-[9.5px] text-slate-600 dark:text-slate-400">
                                                    {v.branchName}, Sydney NSW
                                                  </div>
                                                )}
                                                {columnPrefs.showDriver && v.assignedDriverName && (
                                                  <div className="flex items-center gap-1 truncate text-[9.5px] font-medium text-slate-700 dark:text-slate-300">
                                                    <UserCheck className="h-2.5 w-2.5 shrink-0" />
                                                    <span className="truncate">{v.assignedDriverName}</span>
                                                  </div>
                                                )}
                                                <div className="flex items-center justify-between pt-0.5 text-[9px] text-slate-500">
                                                  {columnPrefs.showIconStrip ? (
                                                    <span className="flex items-center gap-1.5">
                                                      <span title={v.status === "RUNNING" || v.status === "IDLE" ? "Ignition ON" : v.status === "NO_DATA" ? "Ignition unknown" : "Ignition OFF"}>
                                                        <KeyRound className={`h-3 w-3 ${v.status === "RUNNING" || v.status === "IDLE" ? "text-[#15803d]" : "text-slate-400"}`} />
                                                      </span>
                                                      <span title={v.isOnline ? "GPS / Device online" : "Offline / stale"}>
                                                        <Signal className={`h-3 w-3 ${v.isOnline && v.status !== "NO_DATA" ? "text-[#1D4ED8]" : "text-slate-400"}`} />
                                                      </span>
                                                      <span title="Door sensor status">
                                                        <DoorClosed className="h-3 w-3 text-slate-400" />
                                                      </span>
                                                      <span title={v.isImmobilized ? "Immobilized" : "Normal"}>
                                                        <Lock className={`h-3 w-3 ${v.isImmobilized ? "text-[#dc2626]" : "text-slate-400"}`} />
                                                      </span>
                                                      <span title={v.externalBatteryVoltage != null ? `${v.externalBatteryVoltage}V` : "Voltage not reported"} className="inline-flex items-center gap-0.5">
                                                        <Zap className={`h-3 w-3 ${v.isOnline ? "text-amber-600" : "text-slate-300"}`} />
                                                        {v.externalBatteryVoltage != null && <span className="font-mono text-[8.5px]">{v.externalBatteryVoltage}V</span>}
                                                      </span>
                                                      <span title={v.isEv ? "EV BMS unit" : "Engine"}>
                                                        <BatteryCharging className={`h-3 w-3 ${v.isEv ? "text-[#0EA5E9]" : v.isOnline ? "text-slate-500" : "text-slate-300"}`} />
                                                      </span>
                                                    </span>
                                                  ) : <span />}
                                                  {columnPrefs.showActions && (
                                                    <span className="flex items-center gap-0.5">
                                                      <button
                                                        type="button"
                                                        title="History playback inside workspace"
                                                        aria-label={`Playback for ${v.registrationNumber}`}
                                                        onClick={() => onOpenPlayback(v.id)}
                                                        className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-[#1D4ED8] dark:hover:bg-[#10213A] cursor-pointer"
                                                      >
                                                        <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                                      </button>
                                                      <button
                                                        type="button"
                                                        title="Inspect vehicle details"
                                                        aria-label={`Device details for ${v.registrationNumber}`}
                                                        onClick={() => onInspectCode?.(v)}
                                                        className="inline-flex min-h-[24px] min-w-[24px] items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-[#1D4ED8] dark:hover:bg-[#10213A] cursor-pointer"
                                                      >
                                                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                                                      </button>
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                            </li>
                                          );
                                        })}
                                        {grp.vehicles.length > visible.length && (
                                          <li>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setExpandedGroups((p) => ({
                                                  ...p,
                                                  [gKey]: limit + 120,
                                                }))
                                              }
                                              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1 text-[10px] font-semibold text-[#1D4ED8] hover:bg-slate-100 cursor-pointer"
                                            >
                                              Showing {visible.length} of {grp.vehicles.length} — Load 120 more
                                            </button>
                                          </li>
                                        )}
                                      </ul>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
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
