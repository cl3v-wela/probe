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
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="probe-chrome flex min-h-9 shrink-0 items-start justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5">
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <div className="min-w-0 text-[13px] leading-5 font-semibold tracking-tight break-words">
            {title}
          </div>
          {description ? (
            <p className="min-w-0 text-[12px] leading-4 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
        ) : null}
      </div>
      <div
        className={cn(
          "probe-content probe-scroll min-h-0 min-w-0 flex-1 overflow-auto",
          bodyClassName,
        )}
      >
        {banner}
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
