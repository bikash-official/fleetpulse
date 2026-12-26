"use client";

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: TooltipPayloadItem[];
  unit?: string;
}

export function GlassChartTooltip({
  active,
  label,
  payload,
  unit = "",
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="fp-glass-tooltip min-w-[140px] px-3 py-2 text-xs">
      {label !== undefined && (
        <div className="mb-1.5 border-b border-slate-200/70 pb-1 font-semibold text-slate-900 dark:border-slate-700 dark:text-white">
          {String(label)}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? "#1D4ED8" }}
              />
              {entry.name}
            </span>
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {typeof entry.value === "number"
                ? entry.value.toLocaleString()
                : entry.value}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
