"use client";

import { AppWindow, ExternalLink, Globe, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { DemoProductLink } from "@/components/demo-product-link";
import { backend, type AuditSummary, type PlanSummary } from "@/lib/backend";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const RECENT_LIMIT = 8;
const POLL_MS = 4000;

const navItem =
  "flex h-7 items-center gap-2 rounded-[3px] px-2 text-[13px] text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground";

export function Sidebar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const activeId = params.get("id");
  const route = `${pathname}?${params.toString()}`;

  const [audits, setAudits] = useState<AuditSummary[]>([]);
  const [plans, setPlans] = useState<PlanSummary[]>([]);

  // The shell never remounts, so refresh whenever the route changes (a new
  // inspection or playbook always lands on its own URL) and keep polling
  // while a crawl is still running.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      const [a, p] = await Promise.all([
        backend().listAudits().catch(() => null),
        backend().listPlans().catch(() => null),
      ]);
      if (cancelled) return;
      if (a) setAudits(a);
      if (p) setPlans(p);
      const busy = a?.some(
        (audit) => audit.status === "queued" || audit.status === "running",
      );
      if (busy) timer = setTimeout(load, POLL_MS);
    }

    void load();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [route]);

  const onWeb = pathname === "/" || pathname === "/audits";
  const onDesktop = pathname.startsWith("/plans");
  const onSettings = pathname === "/settings";

  return (
    <aside className="probe-chrome flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <nav className="flex flex-col gap-px p-1.5" aria-label="Sections">
        <Link href="/" className={navItem} aria-current={onWeb ? "page" : undefined}>
          <Globe className="size-3.5 text-[var(--seal)]" strokeWidth={1.75} />
          Web audit
        </Link>
        <Link
          href="/plans"
          className={navItem}
          aria-current={onDesktop ? "page" : undefined}
        >
          <AppWindow className="size-3.5 text-[var(--seal)]" strokeWidth={1.75} />
          Desktop plan
        </Link>
        <DemoProductLink className={cn(navItem, "w-full text-left")}>
          <ExternalLink className="size-3.5 text-sidebar-foreground/55" strokeWidth={1.75} />
          Demo product
        </DemoProductLink>
      </nav>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1.5 pb-2">
        <Group title="Inspections" empty="None yet">
          {audits.slice(0, RECENT_LIMIT).map((audit) => (
            <RecentLink
              key={audit.id}
              href={`/audits?id=${audit.id}`}
              active={pathname === "/audits" && activeId === audit.id}
              title={audit.label}
              meta={
                audit.status === "completed"
                  ? `${audit.score} · ${formatDate(audit.createdAt)}`
                  : audit.status === "failed"
                    ? "Failed"
                    : "Running…"
              }
              dot={<AuditDot audit={audit} />}
            />
          ))}
        </Group>
        <Group title="Playbooks" empty="None yet">
          {plans.slice(0, RECENT_LIMIT).map((plan) => (
            <RecentLink
              key={plan.id}
              href={`/plans/view?id=${plan.id}`}
              active={pathname === "/plans/view" && activeId === plan.id}
              title={plan.appName}
              meta={`${plan.platform} · ${plan.caseCount} cases`}
            />
          ))}
        </Group>
      </div>

      <div className="border-t border-sidebar-border p-1.5">
        <Link
          href="/settings"
          className={navItem}
          aria-current={onSettings ? "page" : undefined}
        >
          <Settings className="size-3.5 text-sidebar-foreground/55" strokeWidth={1.75} />
          Settings
        </Link>
      </div>
    </aside>
  );
}

function Group({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <section>
      <h2 className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium tracking-[0.06em] text-sidebar-foreground/50 uppercase">
        {title}
      </h2>
      {children.length === 0 ? (
        <p className="px-2 py-1 text-[12px] text-sidebar-foreground/45">{empty}</p>
      ) : (
        <ul className="flex flex-col">{children}</ul>
      )}
    </section>
  );
}

function RecentLink({
  href,
  active,
  title,
  meta,
  dot,
}: {
  href: string;
  active: boolean;
  title: string;
  meta: string;
  dot?: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className="flex items-center gap-2 rounded-[3px] px-2 py-1 hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent"
      >
        {dot ?? <span className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground/30" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-4">{title}</span>
          <span className="block truncate text-[11px] leading-4 text-sidebar-foreground/50">
            {meta}
          </span>
        </span>
      </Link>
    </li>
  );
}

function AuditDot({ audit }: { audit: AuditSummary }) {
  if (audit.status === "queued" || audit.status === "running") {
    return <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-[var(--seal)]" />;
  }
  if (audit.status === "failed") {
    return <span className="size-1.5 shrink-0 rounded-full bg-sidebar-foreground/30" />;
  }
  const color =
    audit.releaseCall === "ship"
      ? "bg-emerald-600"
      : audit.releaseCall === "caution"
        ? "bg-amber-500"
        : "bg-red-600";
  return <span className={cn("size-1.5 shrink-0 rounded-full", color)} />;
}
