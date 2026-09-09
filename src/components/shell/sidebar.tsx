"use client";

import { AppWindow, ExternalLink, Globe, Settings, Star } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { DemoProductLink } from "@/components/demo-product-link";
import { ProbeMark } from "@/components/shell/probe-mark";
import { Skeleton } from "@/components/ui/skeleton";
import {
  backend,
  IS_TAURI,
  pinnedFirst,
  type AuditSummary,
  type PlanSummary,
} from "@/lib/backend";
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
  // Until the first load lands, show placeholders instead of "None yet".
  const [loaded, setLoaded] = useState(false);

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
      setLoaded(true);
      const busy = a?.some(
        (audit) =>
          audit.status === "queued" ||
          audit.status === "running" ||
          audit.status === "waiting",
      );
      if (busy) timer = setTimeout(load, POLL_MS);
    }

    void load();
    function refresh() {
      void load();
    }
    window.addEventListener("probe-records", refresh);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("probe-records", refresh);
    };
  }, [route]);

  const onWeb = pathname === "/" || pathname === "/audits";
  const onDesktop = pathname.startsWith("/plans");
  const onSettings = pathname === "/settings";

  return (
    <aside className="probe-chrome flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {IS_TAURI ? null : (
        <div className="flex h-9 items-center gap-2 border-b border-sidebar-border px-2.5">
          <ProbeMark className="size-4 rounded-[3px]" />
          <span className="text-xs font-medium tracking-tight">Probe</span>
        </div>
      )}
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
        <Group title="Inspections" empty="None yet" loading={!loaded}>
          {pinnedFirst(audits)
            .slice(0, RECENT_LIMIT)
            .map((audit) => {
              const row = inspectionRow(audit);
              return (
                <RecentLink
                  key={audit.id}
                  href={`/audits?id=${audit.id}`}
                  active={pathname === "/audits" && activeId === audit.id}
                  title={audit.label}
                  pinned={audit.favorite}
                  mark={row.mark}
                  meta={row.meta}
                  rail={row.rail}
                />
              );
            })}
        </Group>
        <Group title="Playbooks" empty="None yet" loading={!loaded}>
          {plans.slice(0, RECENT_LIMIT).map((plan) => (
            <RecentLink
              key={plan.id}
              href={`/plans/view?id=${plan.id}`}
              active={pathname === "/plans/view" && activeId === plan.id}
              title={plan.appName}
              mark={String(plan.caseCount)}
              meta={plan.platform}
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
  loading = false,
  children,
}: {
  title: string;
  empty: string;
  loading?: boolean;
  children: ReactNode[];
}) {
  return (
    <section>
      <h2 className="px-2 pb-0.5 pt-1.5 text-[11px] font-medium tracking-[0.06em] text-sidebar-foreground/50 uppercase">
        {title}
      </h2>
      {loading && children.length === 0 ? (
        <ul aria-busy="true" className="flex flex-col gap-1 px-2 py-1">
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex flex-col gap-1 py-0.5">
              <Skeleton className="h-3 w-4/5 bg-sidebar-accent" />
              <Skeleton className="h-2.5 w-2/5 bg-sidebar-accent" />
            </li>
          ))}
        </ul>
      ) : children.length === 0 ? (
        <p className="px-2 py-1 text-[12px] text-sidebar-foreground/45">{empty}</p>
      ) : (
        <ul className="flex flex-col">{children}</ul>
      )}
    </section>
  );
}

function inspectionRow(audit: AuditSummary) {
  if (audit.status === "completed") {
    const rail: Rail =
      audit.releaseCall === "ship"
        ? "ship"
        : audit.releaseCall === "caution"
          ? "caution"
          : "block";
    return {
      mark: String(audit.score ?? "—"),
      meta: formatDate(audit.createdAt),
      rail,
    };
  }
  if (audit.status === "failed" || audit.status === "stopped") {
    return {
      mark: audit.status === "stopped" ? "Stopped" : "Failed",
      meta: formatDate(audit.createdAt),
      rail: "fail" as const,
    };
  }
  if (audit.status === "waiting") {
    return { mark: "…", meta: "Waiting", rail: "live" as const };
  }
  return { mark: "…", meta: "Running", rail: "live" as const };
}

const RAIL = {
  done: "border-l-transparent",
  live: "border-l-[var(--seal)]",
  fail: "border-l-red-400",
  block: "border-l-red-400",
  caution: "border-l-amber-400",
  ship: "border-l-emerald-500",
} as const;

type Rail = keyof typeof RAIL;

function RecentLink({
  href,
  active,
  title,
  pinned = false,
  mark,
  meta,
  rail = "done",
}: {
  href: string;
  active: boolean;
  title: string;
  pinned?: boolean;
  mark: string;
  meta: string;
  rail?: Rail;
}) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_2.75rem] items-baseline gap-x-2 border-l-2 py-1 pr-2 pl-1.5 hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent",
          RAIL[rail],
        )}
      >
        <span className="flex min-w-0 items-center gap-1 text-[13px] leading-4">
          {pinned ? (
            <Star
              aria-label="Favorite"
              className="size-3 shrink-0 fill-amber-400 text-amber-500"
              strokeWidth={1.75}
            />
          ) : null}
          <span className="truncate">{title}</span>
        </span>
        <span className="text-right text-[11px] leading-4 tabular-nums text-sidebar-foreground/55">
          {mark}
        </span>
        <span className="col-span-2 truncate text-[11px] leading-4 text-sidebar-foreground/50">
          {meta}
        </span>
      </Link>
    </li>
  );
}
