"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import {
  VEHICLE_TYPE_CATEGORIES,
  VEHICLE_TYPE_REGISTRY,
  getVehicleTypeEntry,
  type VehicleTypeRegistryEntry,
} from "@/lib/vehicle-type-registry";

interface VehicleTypeSearchSelectProps {
  value: string;
  onChange: (nextId: string) => void;
  label?: string;
  placeholder?: string;
}

function normalizeQuery(s: string): string {
  return s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

export function VehicleTypeSearchSelect({
  value,
  onChange,
  label = "Vehicle Type",
  placeholder = "Search vehicle type...",
}: VehicleTypeSearchSelectProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const hasSelection = Boolean(value && value !== "UNKNOWN");
  const selectedEntry = hasSelection ? getVehicleTypeEntry(value) : null;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = normalizeQuery(query);
    if (!q) return VEHICLE_TYPE_REGISTRY;
    return VEHICLE_TYPE_REGISTRY.filter((entry) => {
      const hay = normalizeQuery(`${entry.id} ${entry.label} ${entry.category}`);
      return hay.includes(q);
    });
  }, [query]);

  const grouped = useMemo(() => {
    const groups: Array<{ category: string; items: VehicleTypeRegistryEntry[] }> = [];
    for (const cat of VEHICLE_TYPE_CATEGORIES) {
      const items = filtered.filter((i) => i.category === cat);
      if (items.length > 0) groups.push({ category: cat, items });
    }
    return groups;
  }, [filtered]);

  const selectEntry = (entry: VehicleTypeRegistryEntry) => {
    onChange(entry.id);
    setQuery("");
    setOpen(false);
  };

  const clearSelection = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setQuery("");
    setOpen(true);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  };

  return (
    <div ref={rootRef} className="relative space-y-1 text-xs">
      <label className="block font-semibold text-slate-800 dark:text-slate-100">
        {label}
      </label>

      <div
        className={`flex items-center gap-2 rounded-lg border bg-white px-2.5 py-2 transition-colors dark:bg-[#10213A] ${
          open
            ? "border-blue-500 ring-2 ring-blue-500/20"
            : "border-slate-300 dark:border-[#1E3354]"
        }`}
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
        {!open && selectedEntry ? (
          <span className="flex flex-1 items-center gap-2 truncate text-slate-900 dark:text-white" data-selected-vehicle-type={selectedEntry.id}>
            <span className="text-base leading-none" aria-hidden="true">{selectedEntry.emoji}</span>
            <span className="font-medium">{selectedEntry.label}</span>
          </span>
        ) : (
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="vehicle-type-listbox"
            aria-label={label}
            value={query}
            placeholder={selectedEntry ? `${selectedEntry.emoji} ${selectedEntry.label}` : placeholder}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            className="w-full bg-transparent font-normal text-slate-900 outline-none placeholder:text-slate-400 dark:text-white"
          />
        )}

        {(hasSelection || query) && (
          <button
            type="button"
            aria-label="Clear vehicle type"
            onClick={clearSelection}
            className="rounded p-0.5 text-slate-400 hover:bg-gray-100 hover:text-slate-700 cursor-pointer dark:hover:bg-[#162C4D]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </div>

      {open && (
        <div
          id="vehicle-type-listbox"
          role="listbox"
          aria-label={`${label} options`}
          className="absolute left-0 right-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-[#1E3354] dark:bg-[#0F1E35]"
        >
          {grouped.length === 0 ? (
            <div className="px-3 py-4 text-center text-slate-500">
              No vehicle types match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.category}>
                <div className="sticky top-0 bg-slate-50 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-[#0B182C] dark:text-slate-400">
                  {group.category}
                </div>
                {group.items.map((entry) => {
                  const isSelected = value === entry.id;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-vehicle-type-option={entry.id}
                      onClick={() => selectEntry(entry)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-200"
                          : "text-slate-800 hover:bg-gray-50 dark:text-slate-100 dark:hover:bg-[#162C4D]"
                      }`}
                    >
                      <span className="text-lg leading-none" aria-hidden="true">{entry.emoji}</span>
                      <span className="truncate">{entry.label}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
