export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-md bg-slate-200/85 dark:bg-[#163055] ${className}`}
    />
  );
}

export function CardSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading card"
      className={`fp-card space-y-3 p-5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-4 w-4 rounded-full" />
      </div>
      <Skeleton className="h-9 w-16" />
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-1.5 w-full rounded-full" />
    </div>
  );
}

export function TableRowSkeleton({
  columns = 6,
  rows = 6,
}: {
  columns?: number;
  rows?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={rowIdx} aria-busy="true" aria-label="Loading table row">
          {Array.from({ length: columns }).map((__, colIdx) => (
            <td key={colIdx} className="px-3 py-3">
              <Skeleton className={`h-4 ${colIdx === 0 ? "w-20" : "w-full max-w-[140px]"}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

export function ChartSkeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading chart"
      className={`fp-card flex flex-col gap-4 p-5 ${className}`}
    >
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-3.5 w-16" />
      </div>
      <div className="flex h-44 items-end gap-3 pt-2">
        {[40, 72, 56, 88, 64, 50, 78].map((pct, i) => (
          <div key={i} className="w-full rounded-t-md bg-slate-200/85 animate-pulse dark:bg-[#163055]" style={{ height: `${pct}%` }} aria-hidden="true" />
        ))}
      </div>
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="divide-y divide-slate-100 p-4 dark:divide-[#1E3354]" aria-busy="true" aria-label="Loading list">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="h-4 w-20 shrink-0" />
            <Skeleton className="h-4 w-16 shrink-0 rounded-full" />
            <Skeleton className="h-4 w-full max-w-sm" />
          </div>
          <Skeleton className="h-7 w-20 shrink-0 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function MapSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading live fleet map"
      className="relative flex h-full min-h-[380px] w-full flex-col justify-between overflow-hidden bg-slate-100 p-5 dark:bg-[#0B182C]"
    >
      <div className="flex justify-center">
        <Skeleton className="h-8 w-28 rounded-full" />
      </div>
      <div className="grid grid-cols-3 gap-6 opacity-70">
        <Skeleton className="h-10 w-10 justify-self-end rounded-full" />
        <Skeleton className="h-12 w-12 justify-self-center rounded-full" />
        <Skeleton className="h-9 w-9 justify-self-start rounded-full" />
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-7 w-64 rounded-lg" />
        <Skeleton className="h-24 w-9 rounded-lg" />
      </div>
    </div>
  );
}
