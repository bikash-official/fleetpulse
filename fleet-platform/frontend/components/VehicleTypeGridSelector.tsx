"use client";

import { VEHICLE_TYPES, VEHICLE_TYPE_GROUPS, normalizeVehicleType, type VehicleTypeCode } from "@/lib/vehicle-types";

interface VehicleTypeGridSelectorProps {
  value: string;
  onChange: (next: VehicleTypeCode) => void;
  label?: string;
}

export function VehicleTypeGridSelector({
  value,
  onChange,
  label = "Vehicle Type",
}: VehicleTypeGridSelectorProps) {
  const selected = normalizeVehicleType(value);

  return (
    <fieldset className="space-y-2.5">
      <legend className="text-xs font-semibold text-slate-800 dark:text-slate-100">
        {label}
      </legend>
      <div role="radiogroup" aria-label={label} className="space-y-3">
        {VEHICLE_TYPE_GROUPS.map((group) => {
          const items = VEHICLE_TYPES.filter((t) => t.group === group);
          return (
            <div key={group} className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {group}
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = selected === item.code;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-vehicle-type-option={item.code}
                      onClick={() => onChange(item.code)}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-colors cursor-pointer ${
                        active
                          ? "border-blue-500 bg-blue-50 text-blue-700 ring-2 ring-blue-500 dark:bg-blue-950/50 dark:text-blue-200"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#1E3354] dark:bg-[#10213A] dark:text-slate-200 dark:hover:bg-[#162C4D]"
                      }`}
                    >
                      <Icon className={`h-5 w-5 ${active ? "text-blue-600 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`} aria-hidden="true" />
                      <span className="text-[10.5px] font-semibold leading-tight">{item.label}</span>
                      {item.note && (
                        <span className="text-[9px] text-slate-400 leading-none">{item.note}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
