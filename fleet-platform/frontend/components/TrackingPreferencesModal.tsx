"use client";

import { useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

export interface TreeColumnPrefs {
  showCheckbox: boolean;
  showStatusDot: boolean;
  showTimestamp: boolean;
  showSpeed: boolean;
  showIconStrip: boolean;
  showAddress: boolean;
  showDriver: boolean;
  showActions: boolean;
}

export const ALL_TOOLTIP_OPTIONS: Array<{ key: string; label: string }> = [
  { key: "status", label: "Status" },
  { key: "driverInfo", label: "Driver Info" },
  { key: "workHour", label: "Work Hour" },
  { key: "odometer", label: "Odometer" },
  { key: "liveNavigation", label: "Live Navigation" },
  { key: "networkParam", label: "Network Param" },
  { key: "securityState", label: "Security / Immobilize" },
  { key: "locationAddress", label: "Location / Address" },
  { key: "geofence", label: "Geofence" },
  { key: "objectInfo", label: "Object Info" },
  { key: "alert", label: "Alert" },
  { key: "fuel", label: "Fuel" },
  { key: "gpsDeviceInfo", label: "GPS Device Info" },
  { key: "todayActivity", label: "Today Activity" },
  { key: "gpsDeviceParams", label: "GPS Device Params" },
  { key: "fuelConsumption", label: "Fuel Consumption" },
  { key: "speed", label: "Speed" },
  { key: "temperature", label: "Temperature" },
  { key: "nearby", label: "Nearby" },
  { key: "documents", label: "Documents" },
  { key: "driver", label: "Driver" },
  { key: "streetView", label: "Street View" },
  { key: "odometerLevel", label: "Odometer Level" },
  { key: "passengerDetails", label: "Passenger Details" },
  { key: "reminder", label: "Reminder" },
  { key: "cng", label: "CNG" },
];

export const DEFAULT_TREE_COLS: TreeColumnPrefs = {
  showCheckbox: true,
  showStatusDot: true,
  showTimestamp: true,
  showSpeed: true,
  showIconStrip: true,
  showAddress: true,
  showDriver: true,
  showActions: true,
};

interface TrackingPreferencesModalProps {
  open: boolean;
  initialTab?: "tooltip" | "columns";
  tooltipWidgets: string[];
  treeColumns: TreeColumnPrefs;
  maxTooltipWidgets?: number;
  onClose: () => void;
  onSave: (next: { tooltipWidgets: string[]; treeColumns: TreeColumnPrefs }) => Promise<void> | void;
}

export function TrackingPreferencesModal({
  open,
  initialTab = "tooltip",
  tooltipWidgets,
  treeColumns,
  maxTooltipWidgets = 12,
  onClose,
  onSave,
}: TrackingPreferencesModalProps) {
  const [tab, setTab] = useState<"tooltip" | "columns">(initialTab);
  const [selectedTips, setSelectedTips] = useState<string[]>(tooltipWidgets);
  const [cols, setCols] = useState<TreeColumnPrefs>(treeColumns);
  const [saving, setSaving] = useState(false);
  const [warn, setWarn] = useState<string | null>(null);

  if (!open) return null;

  const toggleTip = (key: string) => {
    setWarn(null);
    setSelectedTips((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= maxTooltipWidgets) {
        setWarn(`If no space, remove widgets to add new (max ${maxTooltipWidgets} selected).`);
        return prev;
      }
      return [...prev, key];
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({ tooltipWidgets: selectedTips, treeColumns: cols });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Tracking Workspace Configuration"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-xs shadow-2xl dark:border-[#1E3354] dark:bg-[#0B182C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between bg-[#0B1E3B] px-4 py-3 text-white">
          <span className="flex items-center gap-2 text-sm font-bold">
            <SlidersHorizontal className="h-4 w-4 text-[#38BDF8]" /> Object Display Preferences
          </span>
          <button type="button" aria-label="Close preferences modal" onClick={onClose} className="rounded p-1 hover:bg-white/15 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-[#1E3354] dark:bg-[#10213A]">
          <button
            type="button"
            onClick={() => setTab("tooltip")}
            className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${tab === "tooltip" ? "bg-[#0B1E3B] text-white" : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300"}`}
          >
            Tooltip Widget ({selectedTips.length}/{maxTooltipWidgets})
          </button>
          <button
            type="button"
            onClick={() => setTab("columns")}
            className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${tab === "columns" ? "bg-[#0B1E3B] text-white" : "text-slate-600 hover:bg-slate-200/70 dark:text-slate-300"}`}
          >
            Choose Columns
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === "tooltip" ? (
            <div className="space-y-3">
              <p className="text-slate-600 dark:text-slate-300">
                Choose up to <strong>{maxTooltipWidgets}</strong> fields shown inside map hover tooltips. Persisted per user.
              </p>
              {warn && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
                  {warn}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ALL_TOOLTIP_OPTIONS.map((opt) => (
                  <label
                    key={opt.key}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 cursor-pointer ${
                      selectedTips.includes(opt.key)
                        ? "border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/30"
                        : "border-slate-200 dark:border-[#1E3354]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedTips.includes(opt.key)}
                      onChange={() => toggleTip(opt.key)}
                    />
                    <span className="truncate font-medium">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-slate-600 dark:text-slate-300">
                Toggle which telemetry elements appear in every row of the Object hierarchy tree.
              </p>
              {([
                ["showCheckbox", "Selection Checkbox"],
                ["showStatusDot", "Status Dot (Live Pulse)"],
                ["showTimestamp", "Last Update Timestamp"],
                ["showSpeed", "Speed (km/h)"],
                ["showIconStrip", "Telemetry Icon Strip (Ign/GPS/Door/Lock/V/Engine)"],
                ["showAddress", "Branch / Location Line"],
                ["showDriver", "Assigned Driver Name"],
                ["showActions", "Playback & Details Action Icons"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 cursor-pointer dark:border-[#1E3354]">
                  <span className="font-medium">{label}</span>
                  <input
                    type="checkbox"
                    checked={cols[key]}
                    onChange={(e) => setCols((prev) => ({ ...prev, [key]: e.target.checked }))}
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#1E3354] dark:bg-[#10213A]">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 font-semibold cursor-pointer dark:border-[#1E3354] dark:bg-[#0B182C]">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-lg bg-[#0B1E3B] px-4 py-1.5 font-semibold text-white hover:bg-[#16335F] disabled:opacity-50 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
