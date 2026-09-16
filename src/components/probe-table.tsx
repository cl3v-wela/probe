import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/**
 * Keeps wide tables inside the main pane. Horizontal scroll stays here — never
 * under the sidebar. Pair with probe-table and a colgroup for column widths.
 */
export function ProbeTableWrap({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("probe-table-wrap probe-scroll", className)}>{children}</div>
  );
}
