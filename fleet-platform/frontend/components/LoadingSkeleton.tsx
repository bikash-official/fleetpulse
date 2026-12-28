export function LoadingSkeleton({ rows = 6, columns = 5 }: { rows?: number; columns?: number }) {
  return (
    <div className="space-y-2.5 p-4" aria-busy="true" aria-label="Loading records">
      <div className="grid gap-3 pb-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))` }}>
        {Array.from({ length: columns }).map((_, idx) => (
          <div key={idx} className="h-3.5 animate-pulse rounded bg-slate-200 dark:bg-[#163055]" />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid gap-3 rounded-lg bg-slate-50 px-1 py-2 dark:bg-[#0D1C33]"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, columns)}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, colIdx) => (
            <div key={colIdx} className="h-4 animate-pulse rounded bg-slate-200/80 dark:bg-[#152B4C]" />
          ))}
        </div>
      ))}
    </div>
  );
}
