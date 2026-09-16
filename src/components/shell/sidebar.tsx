"use client";

import {
  AppWindow,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Globe,
  Plus,
  Settings,
  Star,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog, NameDialog } from "@/components/confirm-delete";
import { ProbeMark } from "@/components/shell/probe-mark";
import { useToast } from "@/components/shell/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useInfiniteScrollSentinel } from "@/components/use-paged-list";
import {
  backend,
  IS_TAURI,
  type AuditSummary,
  type Folder,
  type FolderLibrary,
  type PlanSummary,
} from "@/lib/backend";
import { DEFAULT_PAGE_SIZE } from "@/lib/paging";
import { foldersForKind, groupByFolder } from "@/lib/folders/types";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;
const COLLAPSED_KEY = "probe-folder-collapsed";

const navItem =
  "flex h-7 items-center gap-2 rounded-[3px] px-2 text-[13px] text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-sidebar-foreground";

export function Sidebar() {
  const pathname = usePathname();
  const params = useSearchParams();
  const activeId = params.get("id");
  const route = `${pathname}?${params.toString()}`;

  const [audits, setAudits] = useState<AuditSummary[]>([]);
  const [plans, setPlans] = useState<PlanSummary[]>([]);
  const [auditHasMore, setAuditHasMore] = useState(false);
  const [planHasMore, setPlanHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const auditsRef = useRef(audits);
  const plansRef = useRef(plans);
  auditsRef.current = audits;
  plansRef.current = plans;
  const [library, setLibrary] = useState<FolderLibrary>({
    folders: [],
    assignments: { audits: {}, plans: {} },
  });
  // Until the first load lands, show placeholders instead of "None yet".
  const [loaded, setLoaded] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [creating, setCreating] = useState(false);
  const [rename, setRename] = useState<Folder | null>(null);
  const [remove, setRemove] = useState<Folder | null>(null);
  const [folderBusy, setFolderBusy] = useState(false);
  const toast = useToast();

  // The shell never remounts, so refresh whenever the route changes (a new
  // inspection or playbook always lands on its own URL) and keep polling
  // while a crawl is still running.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load() {
      const auditLimit = Math.max(auditsRef.current.length, DEFAULT_PAGE_SIZE);
      const planLimit = Math.max(plansRef.current.length, DEFAULT_PAGE_SIZE);
      const [a, p, f] = await Promise.all([
        backend().listAuditsPage({ offset: 0, limit: auditLimit }).catch(() => null),
        backend().listPlansPage({ offset: 0, limit: planLimit }).catch(() => null),
        backend().listFolders().catch(() => null),
      ]);
      if (cancelled) return;
      if (a) {
        setAudits(a.items);
        setAuditHasMore(a.hasMore);
      }
      if (p) {
        setPlans(p.items);
        setPlanHasMore(p.hasMore);
      }
      if (f) setLibrary(f);
      setLoaded(true);
      const busy = a?.items.some(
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

  useEffect(() => {
    setCollapsed(readCollapsed());
  }, []);

  const onWeb = pathname === "/" || pathname === "/audits";
  const onDesktop = pathname.startsWith("/plans");
  const onSettings = pathname === "/settings";
  const sidebarHasMore = auditHasMore || planHasMore;

  async function loadMoreSidebar() {
    if (loadingMore || !sidebarHasMore) return;
    setLoadingMore(true);
    try {
      if (auditHasMore) {
        const page = await backend().listAuditsPage({
          offset: auditsRef.current.length,
          limit: DEFAULT_PAGE_SIZE,
        });
        setAudits((current) => [...current, ...page.items]);
        setAuditHasMore(page.hasMore);
      } else if (planHasMore) {
        const page = await backend().listPlansPage({
          offset: plansRef.current.length,
          limit: DEFAULT_PAGE_SIZE,
        });
        setPlans((current) => [...current, ...page.items]);
        setPlanHasMore(page.hasMore);
      }
    } finally {
      setLoadingMore(false);
    }
  }

  const sidebarSentinel = useInfiniteScrollSentinel(
    () => void loadMoreSidebar(),
    sidebarHasMore && !loadingMore,
  );

  return (
    <aside className="probe-chrome probe-sidebar relative z-10 flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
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
      </nav>

      <div className="probe-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1.5 pb-2">
        <Group
          title="Inspections"
          empty="None yet"
          loading={!loaded}
          action={
            <NewFolderButton onClick={() => setCreating(true)} />
          }
        >
          {groupedLinks(
            groupByFolder(
              audits,
              foldersForKind(
                library.folders,
                library.assignments.audits,
                library.assignments.plans,
              ),
              library.assignments.audits,
            ),
            collapsed,
            (folder) => toggleCollapsed(folder.id, collapsed, setCollapsed),
            (folder) => setRename(folder),
            (folder) => setRemove(folder),
            (audit) => {
              const row = inspectionRow(audit);
              return (
                <RecentLink
                  key={audit.id}
                  href={`/audits?id=${audit.id}`}
                  active={pathname === "/audits" && activeId === audit.id}
                  title={audit.label}
                  pinned={audit.favorite}
                  mark={row.mark}
                  meta={audit.description?.trim() || row.meta}
                  hint={
                    audit.description
                      ? `${audit.label} — ${audit.description}`
                      : audit.label
                  }
                  rail={row.rail}
                />
              );
            },
          )}
        </Group>
        <Group
          title="Playbooks"
          empty="None yet"
          loading={!loaded}
          action={<NewFolderButton onClick={() => setCreating(true)} />}
        >
          {groupedLinks(
            groupByFolder(
              plans,
              foldersForKind(
                library.folders,
                library.assignments.plans,
                library.assignments.audits,
              ),
              library.assignments.plans,
            ),
            collapsed,
            (folder) => toggleCollapsed(folder.id, collapsed, setCollapsed),
            (folder) => setRename(folder),
            (folder) => setRemove(folder),
            (plan) => (
              <RecentLink
                key={plan.id}
                href={`/plans/view?id=${plan.id}`}
                active={pathname === "/plans/view" && activeId === plan.id}
                title={plan.appName}
                mark={String(plan.caseCount)}
                meta={plan.platform}
              />
            ),
          )}
        </Group>
        {sidebarHasMore ? (
          <div ref={sidebarSentinel} className="px-2 py-1 text-center text-[11px] text-sidebar-foreground/45">
            {loadingMore ? "Loading more…" : "Scroll for more"}
          </div>
        ) : null}
      </div>

      <NameDialog
        title="New folder"
        confirmLabel={folderBusy ? "Creating…" : "Create"}
        open={creating}
        busy={folderBusy}
        onOpenChange={setCreating}
        onConfirm={async (name) => {
          setFolderBusy(true);
          try {
            await backend().createFolder(name);
            setCreating(false);
            window.dispatchEvent(new Event("probe-records"));
          } catch (error) {
            toast(error instanceof Error ? error.message : String(error));
          } finally {
            setFolderBusy(false);
          }
        }}
      />
      <NameDialog
        title="Rename folder"
        confirmLabel={folderBusy ? "Saving…" : "Save"}
        initial={rename?.name ?? ""}
        open={rename !== null}
        busy={folderBusy}
        onOpenChange={(open) => {
          if (!open) setRename(null);
        }}
        onConfirm={async (name) => {
          if (!rename) return;
          setFolderBusy(true);
          try {
            await backend().renameFolder(rename.id, name);
            setRename(null);
            window.dispatchEvent(new Event("probe-records"));
          } catch (error) {
            toast(error instanceof Error ? error.message : String(error));
          } finally {
            setFolderBusy(false);
          }
        }}
      />
      <ConfirmDialog
        title={remove ? `Delete “${remove.name}”?` : "Delete folder?"}
        body="Inspections and playbooks in it stay. They just leave the folder."
        confirmLabel={folderBusy ? "Deleting…" : "Delete folder"}
        open={remove !== null}
        busy={folderBusy}
        onOpenChange={(open) => {
          if (!open) setRemove(null);
        }}
        onConfirm={async () => {
          if (!remove) return;
          setFolderBusy(true);
          try {
            await backend().deleteFolder(remove.id);
            setRemove(null);
            window.dispatchEvent(new Event("probe-records"));
          } catch (error) {
            toast(error instanceof Error ? error.message : String(error));
          } finally {
            setFolderBusy(false);
          }
        }}
      />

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

function NewFolderButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="flex size-5 items-center justify-center rounded-[3px] text-sidebar-foreground/45 hover:bg-sidebar-accent hover:text-sidebar-foreground"
      aria-label="New folder"
      title="New folder"
      onClick={onClick}
    >
      <Plus className="size-3" strokeWidth={1.75} />
    </button>
  );
}

function readCollapsed(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(COLLAPSED_KEY);
    const ids = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(ids) ? ids : []);
  } catch {
    return new Set();
  }
}

function toggleCollapsed(
  id: string,
  current: Set<string>,
  setCollapsed: (next: Set<string>) => void,
) {
  const next = new Set(current);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  setCollapsed(next);
  try {
    window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
  } catch {
    // ignore quota / private mode
  }
}

function groupedLinks<T extends { id: string }>(
  groups: { folder: Folder | null; items: T[] }[],
  collapsed: Set<string>,
  onToggle: (folder: Folder) => void,
  onRename: (folder: Folder) => void,
  onDelete: (folder: Folder) => void,
  render: (item: T) => ReactNode,
): ReactNode[] {
  const nodes: ReactNode[] = [];
  for (const group of groups) {
    if (group.folder) {
      const open = !collapsed.has(group.folder.id);
      nodes.push(
        <li key={`folder-${group.folder.id}`} className="mb-1">
          <FolderHeader
            folder={group.folder}
            count={group.items.length}
            open={open}
            onToggle={() => onToggle(group.folder!)}
            onRename={() => onRename(group.folder!)}
            onDelete={() => onDelete(group.folder!)}
          />
          {open ? (
            <ul className="ml-3 border-l border-sidebar-foreground/15 pb-0.5">
              {group.items.length === 0 ? (
                <li className="px-2 py-1 text-[12px] text-sidebar-foreground/40">
                  Empty
                </li>
              ) : (
                group.items.map(render)
              )}
            </ul>
          ) : null}
        </li>,
      );
    } else {
      nodes.push(...group.items.map(render));
    }
  }
  return nodes;
}

function FolderHeader({
  folder,
  count,
  open,
  onToggle,
  onRename,
  onDelete,
}: {
  folder: Folder;
  count: number;
  open: boolean;
  onToggle: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className="flex items-center gap-0.5 px-0.5">
      <button
        type="button"
        className="flex min-w-0 flex-1 items-center gap-0.5 rounded-[3px] px-1 py-0.5 text-left hover:bg-sidebar-accent"
        aria-expanded={open}
        onClick={onToggle}
      >
        <Chevron className="size-3 shrink-0 text-sidebar-foreground/45" strokeWidth={1.75} />
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-sidebar-foreground/70">
          {folder.name}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-sidebar-foreground/40">
          {count}
        </span>
      </button>
      <FolderBitMenu onRename={onRename} onDelete={onDelete} />
    </div>
  );
}

function FolderBitMenu({
  onRename,
  onDelete,
}: {
  onRename: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  return (
    <span ref={root} className="relative shrink-0">
      <button
        type="button"
        className="flex size-5 items-center justify-center rounded-[3px] text-sidebar-foreground/40 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        aria-label="Folder actions"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis className="size-3" strokeWidth={1.75} />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-0.5 min-w-28 border border-sidebar-border bg-sidebar py-0.5 shadow-sm"
        >
          <button
            type="button"
            role="menuitem"
            className="flex w-full px-2 py-1 text-left text-[12px] hover:bg-sidebar-accent"
            onClick={() => {
              setOpen(false);
              onRename();
            }}
          >
            Rename
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full px-2 py-1 text-left text-[12px] hover:bg-sidebar-accent"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            Delete
          </button>
        </div>
      ) : null}
    </span>
  );
}

function Group({
  title,
  empty,
  loading = false,
  action,
  children,
}: {
  title: string;
  empty: string;
  loading?: boolean;
  action?: ReactNode;
  children: ReactNode[];
}) {
  return (
    <section>
      <div className="flex items-center gap-1 px-2 pb-0.5 pt-1.5">
        <h2 className="min-w-0 flex-1 text-[11px] font-medium tracking-[0.06em] text-sidebar-foreground/50 uppercase">
          {title}
        </h2>
        {action}
      </div>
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
  hint,
  rail = "done",
}: {
  href: string;
  active: boolean;
  title: string;
  pinned?: boolean;
  mark: string;
  meta: string;
  hint?: string;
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
          <span className="min-w-0 flex-1 truncate" title={hint ?? title}>
            {title}
          </span>
        </span>
        <span className="text-right text-[11px] leading-4 tabular-nums text-sidebar-foreground/55">
          {mark}
        </span>
        <span
          className="col-span-2 truncate text-[11px] leading-4 text-sidebar-foreground/50"
          title={hint ?? meta}
        >
          {meta}
        </span>
      </Link>
    </li>
  );
}
