import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

/** Bordered form strip under the screen title. */
export function ProbeFormPanel({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("probe-form-panel", className)}>
      {title ? (
        <header className="mb-4">
          <h2 className="text-[13px] font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {description ? (
            <p className="mt-1 max-w-prose text-[12px] leading-5 text-muted-foreground">
              {description}
            </p>
          ) : null}
        </header>
      ) : null}
      <div className="space-y-5">{children}</div>
    </div>
  );
}

export function ProbeFormSection({
  title,
  hint,
  actions,
  children,
  className,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("probe-form-section", className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="probe-field-label">{title}</h3>
          {hint ? <p className="probe-field-hint">{hint}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

/** Top-level block on the settings page (standalone section with border). */
export function ProbeSettingsSection({
  title,
  description,
  children,
  className,
  first,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  className?: string;
  first?: boolean;
}) {
  return (
    <section className={cn("probe-settings-section", first && "border-t-0", className)}>
      <h2 className="probe-settings-title">{title}</h2>
      {description ? (
        <p className="probe-field-hint mt-1 max-w-prose">{description}</p>
      ) : null}
      {children ? <div className="mt-4 space-y-3">{children}</div> : null}
    </section>
  );
}

/** Groups related settings under one heading. */
export function ProbeSettingsGroup({
  title,
  description,
  children,
  className,
  first,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  first?: boolean;
}) {
  return (
    <section className={cn("probe-settings-group", first && "border-t-0", className)}>
      <header className="probe-settings-group-header">
        <h2 className="probe-settings-group-title">{title}</h2>
        {description ? <p className="probe-field-hint mt-1 max-w-prose">{description}</p> : null}
      </header>
      <div className="probe-settings-group-body">{children}</div>
    </section>
  );
}

/** One item inside a ProbeSettingsGroup. */
export function ProbeSettingsItem({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("probe-settings-item", className)}>
      <h3 className="probe-field-label">{title}</h3>
      {description ? <p className="probe-field-hint">{description}</p> : null}
      {children ? <div className="mt-3 space-y-3">{children}</div> : null}
    </section>
  );
}

export function ProbeFieldGrid({
  children,
  cols = 2,
}: {
  children: ReactNode;
  cols?: 1 | 2;
}) {
  return (
    <div
      className={cn(
        "grid gap-3",
        cols === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
      )}
    >
      {children}
    </div>
  );
}

export function ProbeField({
  label,
  htmlFor,
  hint,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={htmlFor} className="probe-field-label">
        {label}
      </label>
      {hint ? <p className="probe-field-hint">{hint}</p> : null}
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export function ProbeCheckboxOption({
  label,
  children,
  className,
}: {
  label: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex items-start gap-2.5 rounded-[3px] border border-[var(--rule)] bg-muted/20 px-3 py-2.5 text-[12px] leading-5 text-muted-foreground",
        className,
      )}
    >
      {children}
      <span className="min-w-0 pt-px">{label}</span>
    </label>
  );
}

export function ProbeFormActions({ children }: { children: ReactNode }) {
  return (
    <div className="probe-form-actions flex flex-wrap items-center justify-end gap-2">
      {children}
    </div>
  );
}
