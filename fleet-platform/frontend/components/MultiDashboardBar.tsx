"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Download, GripVertical, Plus, Settings, Settings2, Trash2, X } from "lucide-react";
import { API_BASE_URL, getAuthHeaders, type DashboardMetrics } from "@/lib/api";

export interface DashboardLayoutDto {
  id: string;
  name: string;
  userId: string | null;
  isDefault: boolean;
  orderJson: string[];
  visible: string[];
}

export const WIDGET_CATALOG: Array<{ id: string; label: string; category: string }> = [
  { id: "OBJECT_AVAILABILITY", label: "Object Availability", category: "KPI" },
  { id: "FLEET_STATUS", label: "Fleet Status Breakdown", category: "KPI" },
  { id: "IMMOBILIZE_STATUS", label: "Immobilize Status", category: "Security" },
  { id: "DATA_FREQUENCY", label: "Data Frequency", category: "Telemetry" },
  { id: "OBJECT_BRAND_MODEL", label: "Object Brand / Model", category: "Fleet" },
  { id: "IMMOBILIZE_CONFIG", label: "Immobilize Configured/Not", category: "Security" },
  { id: "INACTIVE_DEVICES", label: "Inactive Devices (7/30/90d)", category: "Health" },
  { id: "OBJECT_GROUP", label: "Object Group", category: "Fleet" },
  { id: "APPLICATION_USAGE", label: "Application Usage", category: "Usage" },
  { id: "TICKETS_BY_STATUS", label: "Tickets by Status", category: "CRM" },
  { id: "ALERTS", label: "Alerts Counter", category: "Safety" },
  { id: "FAULTY_DEVICES", label: "Faulty Devices", category: "Health" },
  { id: "MODEL_WISE_DEVICE", label: "Model-wise Device", category: "Hardware" },
  { id: "TODAY_ACTIVITY", label: "Today Activity", category: "Activity" },
  { id: "TODAY_DISTANCE", label: "Today Distance", category: "Activity" },
];

function SortableWidgetCard({
  id,
  metrics,
  onExport,
  onHide,
}: {
  id: string;
  metrics: DashboardMetrics;
  onExport: (id: string) => void;
  onHide: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const meta = WIDGET_CATALOG.find((w) => w.id === id) ?? { id, label: id, category: "Widget" };

  const valueText = (() => {
    switch (id) {
      case "OBJECT_AVAILABILITY": return `${metrics.availabilityPercentage.toFixed(2)}%`;
      case "FLEET_STATUS": return `${metrics.running} Run / ${metrics.idle} Idle / ${metrics.stopped} Stop`;
      case "IMMOBILIZE_STATUS": return `${metrics.immobilizedOn} ON`;
      case "INACTIVE_DEVICES": return `${metrics.inactiveBreakdown.over7Days} / ${metrics.inactiveBreakdown.over30Days} / ${metrics.inactiveBreakdown.over90Days}`;
      case "ALERTS": return `${metrics.alertsCount}`;
      case "FAULTY_DEVICES": return `${metrics.faultyDevices}`;
      case "IMMOBILIZE_CONFIG": return `${metrics.immobilizedOn} / ${metrics.immobilizedOff}`;
      case "TICKETS_BY_STATUS": return "0 Open / 94 Closed";
      case "TODAY_ACTIVITY": return `${metrics.availableVehicles} Active`;
      case "TODAY_DISTANCE": return `${(metrics.running * 184).toLocaleString()} km`;
      case "DATA_FREQUENCY": return "10s–300s+ spread";
      case "OBJECT_BRAND_MODEL": return `${metrics.totalVehicles} Objects`;
      case "OBJECT_GROUP": return "4 Fleet Groups";
      case "APPLICATION_USAGE": return "Web vs Mobile";
      case "MODEL_WISE_DEVICE": return "FMB920 / JM-LL01";
      default: return "Live";
    }
  })();

  return (
    <div ref={setNodeRef} style={style} className="fp-card flex flex-col justify-between p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="inline-flex cursor-grab items-center gap-1 font-semibold text-slate-700 active:cursor-grabbing dark:text-slate-200"
        >
          <GripVertical className="h-3.5 w-3.5 text-slate-400" />
          <span className="truncate">{meta.label}</span>
        </button>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onHide(id)}
            aria-label={`Configure ${meta.label}`}
            title="Hide widget from layout"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <Settings className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onExport(id)}
            aria-label={`Export ${meta.label}`}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <Download className="h-3 w-3" />
          </button>
        </div>
      </div>
      <div className="mt-2 flex items-end justify-between">
        <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-white">{valueText}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-500 dark:bg-[#10213A]">
          {meta.category}
        </span>
      </div>
    </div>
  );
}

export function MultiDashboardBar({ metrics }: { metrics: DashboardMetrics }) {
  const [layouts, setLayouts] = useState<DashboardLayoutDto[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newWidgets, setNewWidgets] = useState<string[]>(["OBJECT_AVAILABILITY", "FLEET_STATUS", "ALERTS"]);
  const [tenantWide, setTenantWide] = useState(false);
  const [showCustomGrid, setShowCustomGrid] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const load = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/dashboard/layouts`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      if (res.ok) {
        const list = (await res.json()) as DashboardLayoutDto[];
        setLayouts(list);
        if (list.length > 0 && !activeId) setActiveId(list[0].id);
      }
    } catch {
      // Ignore offline
    }
  };

  useEffect(() => {
    void Promise.resolve().then(() => load());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeLayout = layouts.find((l) => l.id === activeId) ?? layouts[0];
  const widgetIds: string[] = activeLayout
    ? (Array.isArray(activeLayout.orderJson) ? activeLayout.orderJson : activeLayout.visible)
    : [];

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!activeLayout || !over || active.id === over.id) return;
    const oldIndex = widgetIds.indexOf(String(active.id));
    const newIndex = widgetIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const nextOrder = arrayMove(widgetIds, oldIndex, newIndex);
    setLayouts((prev) =>
      prev.map((l) => (l.id === activeLayout.id ? { ...l, orderJson: nextOrder, visible: nextOrder } : l)),
    );
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    await fetch(`${API_BASE_URL}/api/dashboard/layouts/${activeLayout.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ orderJson: nextOrder, visible: nextOrder }),
    });
  };

  const createLayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || newWidgets.length === 0) return;
    const headers = getAuthHeaders();
    headers.set("Content-Type", "application/json");
    const res = await fetch(`${API_BASE_URL}/api/dashboard/layouts`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: newName.trim(), visible: newWidgets, orderJson: newWidgets, tenantWide }),
    });
    if (res.ok) {
      const created = (await res.json()) as DashboardLayoutDto;
      setLayouts((prev) => [...prev, created]);
      setActiveId(created.id);
      setShowCustomGrid(true);
      setNewName("");
      setPickerOpen(false);
    }
  };

  const deleteLayout = async (id: string) => {
    await fetch(`${API_BASE_URL}/api/dashboard/layouts/${id}`, { method: "DELETE", headers: getAuthHeaders() });
    const next = layouts.filter((l) => l.id !== id);
    setLayouts(next);
    if (next[0]) setActiveId(next[0].id);
  };

  const exportWidgetCsv = (widgetId: string) => {
    const csv = `widget,value,exportedAt\n${widgetId},${metrics.totalVehicles},${new Date().toISOString()}\n`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fleetpulse-widget-${widgetId.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {layouts.map((l) => {
            const count = Array.isArray(l.visible) ? l.visible.length : 0;
            const isActive = l.id === activeLayout?.id;
            return (
              <div key={l.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(l.id);
                    if (!l.isDefault) setShowCustomGrid(true);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isActive
                      ? "bg-[#0B1E3B] text-white"
                      : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-300"
                  }`}
                >
                  {l.name} ({count})
                </button>
                {!l.isDefault && isActive && (
                  <button
                    type="button"
                    onClick={() => void deleteLayout(l.id)}
                    aria-label="Delete layout"
                    className="ml-1 rounded p-1 text-rose-500 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label="Add dashboard layout"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#0F1E35]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowCustomGrid((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-[#1E3354] dark:bg-[#0F1E35] dark:text-slate-200"
        >
          <Settings2 className="h-3.5 w-3.5" /> {showCustomGrid ? "Hide Drag Grid" : "Drag-Reorder Widgets"}
        </button>
      </div>

      {showCustomGrid && activeLayout && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-3 dark:border-[#1E3354] dark:bg-[#0B182C]/60">
          <div className="mb-2 text-[11px] font-medium text-slate-500">
            Drag any widget handle to reorder and persist <strong>{activeLayout.name}</strong> layout per user.
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={widgetIds} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                {widgetIds.map((wid) => (
                  <SortableWidgetCard
                    key={wid}
                    id={wid}
                    metrics={metrics}
                    onExport={exportWidgetCsv}
                    onHide={async (hideId) => {
                      const next = widgetIds.filter((x) => x !== hideId);
                      setLayouts((prev) =>
                        prev.map((l) => (l.id === activeLayout.id ? { ...l, orderJson: next, visible: next } : l)),
                      );
                      const headers = getAuthHeaders();
                      headers.set("Content-Type", "application/json");
                      await fetch(`${API_BASE_URL}/api/dashboard/layouts/${activeLayout.id}`, {
                        method: "PATCH",
                        headers,
                        body: JSON.stringify({ orderJson: next, visible: next }),
                      });
                    }}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </div>
      )}

      {pickerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-[#1E3354] dark:bg-[#0F1E35]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Create Custom Dashboard Layout</h3>
              <button type="button" onClick={() => setPickerOpen(false)} className="text-slate-400 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={createLayout} className="mt-4 space-y-3 text-xs">
              <input required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Layout name (e.g., Dispatch Focus)" className="w-full rounded-lg border border-slate-200 px-3 py-2 dark:border-[#1E3354] dark:bg-[#10213A]" />
              <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
                {WIDGET_CATALOG.map((w) => {
                  const checked = newWidgets.includes(w.id);
                  return (
                    <label key={w.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 cursor-pointer dark:border-[#1E3354]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewWidgets((prev) =>
                            checked ? prev.filter((x) => x !== w.id) : [...prev, w.id],
                          )
                        }
                      />
                      <span className="truncate">{w.label}</span>
                    </label>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-600">
                <input type="checkbox" checked={tenantWide} onChange={(e) => setTenantWide(e.target.checked)} />
                Share tenant-wide (Admin layout)
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setPickerOpen(false)} className="rounded-lg border px-3 py-1.5 cursor-pointer">Cancel</button>
                <button type="submit" className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white cursor-pointer">Save Layout</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
