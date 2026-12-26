export function SkeletonCard({ className = "h-28" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl border border-slate-200 bg-slate-100/80 dark:border-[#1E3354] dark:bg-[#10213A] ${className}`}
    />
  );
}

export function SkeletonTableRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-label="Loading records">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-9 animate-pulse rounded-lg bg-slate-100 dark:bg-[#10213A]"
        />
      ))}
    </div>
  );
}
