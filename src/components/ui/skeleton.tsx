import { cn } from "@/lib/utils";

/** A placeholder block that pulses while real content loads. */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn("animate-pulse rounded-[2px] bg-muted", className)}
      {...props}
    />
  );
}

/** Rows of a table that has not arrived yet. */
export function SkeletonTable({
  rows = 4,
  columns = 4,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div aria-busy="true" className={cn("px-3 py-2", className)}>
      <div className="flex gap-4 border-b border-[var(--rule)] pb-1.5">
        {Array.from({ length: columns }, (_, index) => (
          <Skeleton key={index} className="h-2.5 w-16" />
        ))}
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex gap-4 border-b border-[var(--rule)] py-2.5">
          {Array.from({ length: columns }, (_, column) => (
            <Skeleton
              key={column}
              className={cn("h-3", column === 0 ? "w-40" : "w-20")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Several text-like lines of varying width. */
export function SkeletonLines({
  lines = 3,
  className,
}: {
  lines?: number;
  className?: string;
}) {
  const widths = ["w-11/12", "w-2/3", "w-3/4", "w-1/2", "w-5/6"];
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton key={index} className={cn("h-3", widths[index % widths.length])} />
      ))}
    </div>
  );
}
