import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One screen of the workspace: a fixed toolbar, an optional pinned command
 * strip, and a pane that fills whatever is left.
 */
export function Screen({
  title,
  description,
  actions,
  banner,
  children,
  bodyClassName,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="probe-chrome flex h-9 shrink-0 items-center justify-between gap-4 border-b border-[var(--rule)] bg-[var(--paper)] px-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="shrink-0 text-[13px] font-semibold tracking-tight">
            {title}
          </h1>
          {description ? (
            <p className="truncate text-[12px] text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
        ) : null}
      </div>
      {banner}
      <div className={cn("probe-content min-h-0 flex-1 overflow-auto", bodyClassName)}>
        {children}
      </div>
    </div>
  );
}

export function EmptyPane({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="grid h-full place-items-center px-6 text-center">
      <div className="max-w-sm">
        <p className="text-[13px] font-medium">{title}</p>
        <p className="mt-1 text-[12px] leading-5 text-muted-foreground">
          {children}
        </p>
      </div>
    </div>
  );
}
