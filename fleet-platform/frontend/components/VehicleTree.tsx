"use client";

import { useMemo, useState } from "react";
import {
  Car,
  ChevronDown,
  ChevronRight,
  ChevronsLeft,
  Cog,
  KeyRound,
  Lock,
  Moon,
  Search,
  Settings,
  Wifi,
  Zap,
} from "lucide-react";
import type { TrackingVehicle, VehicleStatus } from "@/lib/api";
import { ListSkeleton } from "@/components/Skeleton";
import { StatusCounterBar, type StatusFilterValue } from "@/components/StatusCounterBar";
import { useApiResource } from "@/lib/use-api-resource";
import { getVehicleEmoji } from "@/lib/vehicle-type-registry";

interface RawApiVehicle {
  id: string;
  registrationNumber: string;
  name: string;
  companyName?: string | null;
  branchName?: string | null;
  vehicleGroup?: string | null;
  make?: string | null;
  model?: string | null;
  vehicleType?: string | null;
  vin?: string | null;
  status: VehicleStatus;
  isImmobilized?: boolean;
  isFaulty?: boolean;
  alertsCount?: number;
  lastSpeedKmh?: number;
  lastHeading?: number;
  lastLatitude?: number | null;
  lastLongitude?: number | null;
  lastPositionAt?: string | null;
  externalBatteryVoltage?: number | null;
  odometerKm?: number;
  gpsDevice?: {
    imei?: string | null;
    model?: string | null;
    protocol?: string | null;
    isOnline?: boolean;
    isFaulty?: boolean;
    hasElock?: boolean;
  } | null;
  simResources?: Array<{ iccid?: string | null }>;
  drivers?: Array<{ id: string; name: string }>;
}

interface VehiclesApiResponse {
  tenantId: string;
  total: number;
  statusCounts?: Array<{ status: VehicleStatus; _count: { _all: number } }>;
  vehicles: RawApiVehicle[];
}

export interface VehicleTreeProps {
  statusFilter: StatusFilterValue;
  onStatusFilterChange: (status: StatusFilterValue) => void;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  fallbackVehicles: TrackingVehicle[];
  checkedIds: Set<string>;
  onToggleChecked: (id: string) => void;
  onToggleGroupChecked: (ids: string[]) => void;
  selectedVehicleId: string | null;
  onSelectVehicle: (id: string) => void;
  open?: boolean;
  onCollapse?: () => void;
  onOpenSettings?: () => void;
  widthPx?: number;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return "No timestamp";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "No timestamp";
  const pad = (n: number) => String(n).padStart(2, "0");
  const hrs24 = d.getHours();
  const ampm = hrs24 >= 12 ? "PM" : "AM";
  const hrs12 = hrs24 % 12 === 0 ? 12 : hrs24 % 12;
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(hrs12)}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ampm}`;
}

function mapRawToTreeItem(v: RawApiVehicle): TrackingVehicle {
  return {
    id: v.id,
    registrationNumber: v.registrationNumber,
    name: v.name,
    companyName: v.companyName || "FleetPulse Operations",
    branchName: v.branchName || "Sydney Metro Hub",
    vehicleGroup: v.vehicleGroup || null,
    make: v.make ?? null,
    model: v.model ?? null,
    vehicleType: v.vehicleType ?? "UNKNOWN",
    vin: v.vin ?? null,
    odometerKm: v.odometerKm ?? 0,
    imei: v.gpsDevice?.imei ?? "UNASSIGNED",
    deviceModel: v.gpsDevice?.model ?? null,
    protocol: v.gpsDevice?.protocol ?? null,
    isOnline: Boolean(v.gpsDevice?.isOnline),
    externalBatteryVoltage: v.externalBatteryVoltage ?? null,
    hasElock: Boolean(v.gpsDevice?.hasElock),
    simMasked: v.simResources?.[0]?.iccid ? `••••${v.simResources[0].iccid.slice(-4)}` : null,
    assignedDriverId: v.drivers?.[0]?.id ?? null,
    assignedDriverName: v.drivers?.[0]?.name ?? null,
    status: v.status,
    isImmobilized: Boolean(v.isImmobilized),
    isFaulty: Boolean(v.isFaulty || v.gpsDevice?.isFaulty),
    alertsCount: v.alertsCount ?? 0,
    speedKmh: v.lastSpeedKmh ?? 0,
    heading: v.lastHeading ?? 0,
    latitude: v.lastLatitude ?? -33.8688,
    longitude: v.lastLongitude ?? 151.2093,
    lastPositionAt: v.lastPositionAt ?? null,
  };
}

function StatusIndicator({ status }: { status: VehicleStatus }) {
  if (status === "INACTIVE" || status === "NO_DATA") {
    return (
      <Moon
        className="h-3.5 w-3.5 shrink-0 text-purple-600"
        aria-label={status === "INACTIVE" ? "Inactive" : "No Data"}
      />
    );
  }
  const color = status === "STOPPED" ? "bg-red-500" : "bg-blue-500";
  return (
    <span
      className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${color}`}
      aria-label={status}
    />
  );
}

export function VehicleTree({
  statusFilter,
  onStatusFilterChange,
  searchQuery,
  onSearchQueryChange,
  fallbackVehicles,
  checkedIds,
  onToggleChecked,
  onToggleGroupChecked,
  selectedVehicleId,
  onSelectVehicle,
  open = true,
  onCollapse,
  onOpenSettings,
  widthPx,
}: VehicleTreeProps) {
  const [collapsedCompanies, setCollapsedCompanies] = useState<Set<string>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());

  const apiPath = useMemo(() => {
    const params = new URLSearchParams({ pageSize: "200" });
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    return `/api/vehicles?${params.toString()}`;
  }, [statusFilter]);

  const vehiclesRes = useApiResource<VehiclesApiResponse>(apiPath, {
    refreshInterval: 10000,
    revalidateOnFocus: false,
  });

  const baseVehicles = useMemo<TrackingVehicle[]>(() => {
    if (vehiclesRes.data?.vehicles) {
      return vehiclesRes.data.vehicles.map(mapRawToTreeItem);
    }
    return statusFilter === "ALL"
      ? fallbackVehicles
      : fallbackVehicles.filter((v) => v.status === statusFilter);
  }, [vehiclesRes.data, fallbackVehicles, statusFilter]);

  const fallbackCounts = useMemo(() => {
    const c: Partial<Record<StatusFilterValue, number>> = {
      RUNNING: 0,
      IDLE: 0,
      STOPPED: 0,
      INACTIVE: 0,
      NO_DATA: 0,
      ALL: fallbackVehicles.length,
    };
    for (const v of fallbackVehicles) {
      c[v.status] = (c[v.status] ?? 0) + 1;
    }
    return c;
  }, [fallbackVehicles]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseVehicles;
    return baseVehicles.filter((v) =>
      [
        v.registrationNumber,
        v.name,
        v.companyName,
        v.branchName,
        v.vehicleGroup,
        v.imei,
        v.vin,
        v.deviceModel,
        v.make,
        v.model,
        v.simMasked,
        v.assignedDriverName,
      ]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q)),
    );
  }, [baseVehicles, searchQuery]);

  const companyTree = useMemo(() => {
    const map = new Map<string, Map<string, TrackingVehicle[]>>();
    for (const v of filteredVehicles) {
      const comp = v.companyName || "FleetPulse Operations";
      const grp = v.vehicleGroup || v.branchName || "General Fleet";
      if (!map.has(comp)) map.set(comp, new Map());
      const grpMap = map.get(comp)!;
      if (!grpMap.has(grp)) grpMap.set(grp, []);
      grpMap.get(grp)!.push(v);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([company, grpMap]) => ({
        company,
        groups: Array.from(grpMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([group, items]) => ({ group, items })),
        allIds: Array.from(grpMap.values()).flatMap((items) => items.map((v) => v.id)),
      }));
  }, [filteredVehicles]);

  const singleCompany = companyTree.length === 1;

  const toggleCompany = (name: string) => {
    setCollapsedCompanies((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderVehicleRow = (v: TrackingVehicle) => {
    const isSelected = selectedVehicleId === v.id;
    const isChecked = checkedIds.has(v.id);
    const speedLabel = v.speedKmh > 0 ? `${Math.round(v.speedKmh)} km/h` : "0";
    const voltageLabel =
      typeof v.externalBatteryVoltage === "number"
        ? `${v.externalBatteryVoltage.toFixed(1)}V`
        : "—V";
    const addr = v.branchName
      ? `${v.branchName}, Sydney...`
      : `${v.latitude.toFixed(4)}, ${v.longitude.toFixed(4)}`;

    return (
      <div
        key={v.id}
        data-vehicle-row={v.registrationNumber}
        data-vehicle-status={v.status}
        onClick={() => onSelectVehicle(v.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectVehicle(v.id);
          }
        }}
        className={`flex min-h-[64px] cursor-pointer items-center gap-3 border-b border-gray-100 px-3 py-3 text-xs transition-colors dark:border-[#1E3354]/60 ${
          isSelected
            ? "bg-blue-50 ring-1 ring-inset ring-blue-300 dark:bg-blue-950/40 dark:ring-blue-700"
            : "hover:bg-gray-50 dark:hover:bg-[#10213A]"
        }`}
      >
        {/* Left: Checkbox + Status Dot + Vehicle Name (bold text-sm) & Timestamp below */}
        <div className="flex w-[198px] min-w-0 shrink-0 items-center gap-2">
          <input
            type="checkbox"
            checked={isChecked}
            onClick={(e) => e.stopPropagation()}
            onChange={() => onToggleChecked(v.id)}
            aria-label={`Select ${v.registrationNumber}`}
            className="shrink-0 cursor-pointer rounded border-slate-300"
          />
          <StatusIndicator status={v.status} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold leading-snug text-blue-700 dark:text-sky-300">
              <span className="mr-1" aria-hidden="true">
                {getVehicleEmoji(v.vehicleType)}
              </span>
              {v.registrationNumber}
            </div>
            <div className="truncate text-xs leading-tight text-gray-500 tabular-nums dark:text-slate-400">
              {formatTimestamp(v.lastPositionAt)}
            </div>
          </div>
        </div>

        {/* Right: Speed + Address on top line, 6-icon status row below */}
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap font-mono text-xs font-medium text-gray-700 tabular-nums dark:text-slate-200">
              {speedLabel}
            </span>
            <span
              className="max-w-[150px] truncate text-right text-xs text-gray-600 dark:text-slate-400"
              title={addr}
            >
              {addr}
            </span>
          </div>

          <div className="flex items-center gap-2 text-gray-500 dark:text-slate-400">
            <KeyRound
              className={`h-3.5 w-3.5 shrink-0 ${v.status === "RUNNING" || v.status === "IDLE" ? "text-emerald-600" : "text-red-500"}`}
              aria-hidden="true"
            />
            <Wifi
              className={`h-3.5 w-3.5 shrink-0 ${v.isOnline || v.status === "RUNNING" ? "text-emerald-600" : "text-slate-400"}`}
              aria-hidden="true"
            />
            <Car className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <Lock
              className={`h-3.5 w-3.5 shrink-0 ${v.isImmobilized ? "text-red-600" : "text-slate-400"}`}
              aria-hidden="true"
            />
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-300">
              <Zap className="h-3 w-3 text-emerald-600" aria-hidden="true" />
              {voltageLabel}
            </span>
            <Cog
              className={`h-3.5 w-3.5 shrink-0 ${v.status === "RUNNING" ? "text-emerald-600" : "text-slate-400"}`}
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      data-testid="vehicle-tree-panel"
      style={widthPx ? { width: `${widthPx}px` } : undefined}
      className={`absolute inset-y-0 left-0 z-20 flex h-full w-full max-w-full flex-col overflow-x-hidden border-r border-slate-200 bg-white shadow-lg transition-transform duration-300 ease-in-out lg:w-[500px] dark:border-[#1E3354] dark:bg-[#0B182C] ${
        open ? "translate-x-0" : "-translate-x-full pointer-events-none"
      }`}
      aria-label="Fleet view panel"
      aria-hidden={!open}
    >
      {/* Distinct Blue Header Bar */}
      <div
        data-testid="vehicle-tree-header"
        className="flex shrink-0 items-center justify-between bg-blue-600 px-4 py-3 text-sm font-semibold text-white"
      >
        <span className="truncate">Fleet View</span>
        <div className="flex items-center gap-1.5">
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Tracking settings"
              aria-label="Tracking settings"
              className="flex h-7 w-7 items-center justify-center rounded text-white/90 transition-colors hover:bg-blue-700 hover:text-white cursor-pointer"
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          {onCollapse && (
            <button
              type="button"
              data-testid="left-panel-collapse"
              onClick={onCollapse}
              title="Collapse fleet panel"
              aria-label="Collapse fleet panel"
              aria-expanded={open}
              className="flex h-7 w-7 items-center justify-center rounded text-white/90 transition-colors hover:bg-blue-700 hover:text-white cursor-pointer"
            >
              <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Top Container: Single-Row Status Counter Bar + Full-Width Search Bar */}
      <div className="shrink-0 space-y-2.5 border-b border-slate-200 p-4 dark:border-[#1E3354]">
        <StatusCounterBar
          activeStatus={statusFilter}
          onSelectStatus={onStatusFilterChange}
          fallbackCounts={fallbackCounts}
        />

        <div className="relative w-full">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            aria-label="Search vehicles"
            placeholder="Search by IMEI, VIN, Registration, Object Model, SIM Number, etc."
            className="w-full rounded border border-gray-200 bg-gray-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100"
          />
        </div>
      </div>

      {/* Hierarchical Vehicle List */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto" data-testid="vehicle-tree-list">
        {vehiclesRes.isInitialLoad && baseVehicles.length === 0 ? (
          <ListSkeleton rows={6} />
        ) : companyTree.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No vehicles match this filter.
          </div>
        ) : (
          companyTree.map(({ company, groups, allIds }) => {
            const compCollapsed = collapsedCompanies.has(company);
            const allCompChecked =
              allIds.length > 0 && allIds.every((id) => checkedIds.has(id));
            return (
              <div key={company}>
                {/* Level 1: Company */}
                <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-800 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-100">
                  <button
                    type="button"
                    aria-label={`${compCollapsed ? "Expand" : "Collapse"} ${company}`}
                    onClick={() => toggleCompany(company)}
                    className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-[#1E3354] cursor-pointer"
                  >
                    {compCollapsed ? (
                      <ChevronRight className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <input
                    type="checkbox"
                    checked={allCompChecked}
                    onChange={() => onToggleGroupChecked(allIds)}
                    aria-label={`Select all in ${company}`}
                    className="cursor-pointer rounded border-slate-300"
                  />
                  <span className="min-w-0 flex-1 truncate">{company}</span>
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-[#0B182C] dark:text-slate-300">
                    {allIds.length}
                  </span>
                </div>

                {!compCollapsed &&
                  (singleCompany
                    ? groups.flatMap((g) => g.items).map(renderVehicleRow)
                    : groups.map(({ group, items }) => {
                        const grpKey = `${company}::${group}`;
                        const grpCollapsed = collapsedGroups.has(grpKey);
                        const grpIds = items.map((v) => v.id);
                        const allGrpChecked =
                          grpIds.length > 0 &&
                          grpIds.every((id) => checkedIds.has(id));
                        return (
                          <div key={grpKey}>
                            {/* Level 2: Sub-group / Fleet */}
                            <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50 py-1 pl-5 pr-2 text-[10.5px] font-semibold text-slate-700 dark:border-[#1E3354]/60 dark:bg-[#0F1E35] dark:text-slate-200">
                              <button
                                type="button"
                                aria-label={`${grpCollapsed ? "Expand" : "Collapse"} ${group}`}
                                onClick={() => toggleGroup(grpKey)}
                                className="rounded p-0.5 hover:bg-slate-200 dark:hover:bg-[#1E3354] cursor-pointer"
                              >
                                {grpCollapsed ? (
                                  <ChevronRight className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                              <input
                                type="checkbox"
                                checked={allGrpChecked}
                                onChange={() => onToggleGroupChecked(grpIds)}
                                aria-label={`Select all in ${group}`}
                                className="cursor-pointer rounded border-slate-300"
                              />
                              <span className="min-w-0 flex-1 truncate">{group}</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {items.length}
                              </span>
                            </div>
                            {/* Level 3: Vehicle rows */}
                            {!grpCollapsed && items.map(renderVehicleRow)}
                          </div>
                        );
                      }))}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
