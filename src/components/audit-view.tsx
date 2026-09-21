"use client";

import { Star } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Audit, AuditLiveSnapshot } from "@/lib/audit/types";
import { diffAudits, diffSummary, type AuditDiff } from "@/lib/audit/diff";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AuditEditForm } from "./audit-edit-form";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "./action-menu";
import { DeleteDialog } from "./confirm-delete";
import { FolderMenuItems } from "./folder-actions";
import { ExportMenuItems, useExportReport } from "./export-actions";
import { SaveRecipeDialog, useRecipeLibrary } from "./recipe-library";
import { EmptyPane, Screen } from "./shell/screen";
import { useToast } from "./shell/toast";
import { Skeleton, SkeletonLines } from "./ui/skeleton";

const POLL_MS = 1200;
const POLL_IDLE_MS = 2000;

/** Mirrors the report layout: summary strip, tab row, then a few table rows. */
function AuditSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading inspection" className="flex flex-col">
      <div className="border-b border-[var(--rule)] px-3 py-2">
        <Skeleton className="h-3 w-72" />
        <Skeleton className="mt-2 h-1 w-full" />
        <Skeleton className="mt-2 h-3 w-48" />
      </div>
      <div className="flex gap-3 border-b border-[var(--rule)] px-3 py-1.5">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-12" />
      </div>
      <div className="flex flex-col gap-2.5 px-3 py-3">
        <SkeletonLines lines={5} />
      </div>
    </div>
  );
}

const AuditReport = dynamic(
  () => import("./audit-report").then((mod) => ({ default: mod.AuditReport })),
  { loading: () => <AuditSkeleton /> },
);

function mergeLive(audit: Audit, live: AuditLiveSnapshot): Audit {
  return { ...audit, ...live };
}

type State =
  | { phase: "loading" }
  | { phase: "missing" }
  | { phase: "error"; message: string }
  | { phase: "ready"; audit: Audit };

export function AuditView() {
  const params = useSearchParams();
  const id = params.get("id");
  const editing = params.get("edit") === "1";
  if (!id) {
    return (
      <Screen title="Inspection">
        <EmptyPane title="No inspection selected">
          Choose one from the sidebar, or start a new run from Web audit.
        </EmptyPane>
      </Screen>
    );
  }
  // Keying on the id resets the loader when the URL changes.
  return <AuditLoader key={id} id={id} editing={editing} />;
}

function AuditLoader({ id, editing }: { id: string; editing: boolean }) {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let misses = 0;
    let last: Audit | null = null;

    function isLive(status: Audit["status"]) {
      return status === "queued" || status === "running" || status === "waiting";
    }

    async function tick() {
      try {
        if (last && isLive(last.status)) {
          const live = await backend().getAuditLive(id);
          if (cancelled) return;
          if (!live) {
            misses += 1;
            if (misses < 8) {
              timer = setTimeout(tick, POLL_MS);
              return;
            }
            setState({ phase: "missing" });
            return;
          }
          misses = 0;
          const unchanged = live.updatedAt === last.updatedAt;
          const audit = mergeLive(last, live);
          last = audit;
          if (!unchanged) {
            setState({ phase: "ready", audit });
          }
          if (isLive(live.status)) {
            timer = setTimeout(tick, unchanged ? POLL_IDLE_MS : POLL_MS);
          } else {
            const full = await backend().getAudit(id);
            if (full && !cancelled) {
              last = full;
              setState({ phase: "ready", audit: full });
            }
          }
          return;
        }

        const audit = await backend().getAudit(id);
        if (cancelled) return;
        if (!audit) {
          misses += 1;
          if (last && (isLive(last.status) || misses < 8)) {
            timer = setTimeout(tick, POLL_MS);
            return;
          }
          setState({ phase: "missing" });
          return;
        }
        misses = 0;
        last = audit;
        setState({ phase: "ready", audit });
        if (isLive(audit.status)) {
          timer = setTimeout(tick, POLL_MS);
        }
      } catch (caught) {
        if (cancelled) return;
        setState({
          phase: "error",
          message: caught instanceof Error ? caught.message : String(caught),
        });
      }
    }

    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  if (state.phase === "loading") {
    return (
      <Screen title={<Skeleton className="h-3.5 w-40" />}>
        <AuditSkeleton />
      </Screen>
    );
  }

  if (state.phase === "ready") {
    const { audit } = state;
    const meta =
      audit.status === "completed"
        ? `${audit.score}/100 · ${releaseCopy(audit.releaseCall)} · ${formatDate(audit.createdAt)}`
        : audit.status === "failed"
          ? "Failed"
          : audit.status === "stopped"
            ? "Stopped"
            : audit.progress;

    const live =
      audit.status === "queued" ||
      audit.status === "running" ||
      audit.status === "waiting";

    // Only the pin changes here; a live run's poll keeps the rest current.
    const setFavorite = (favorite: boolean) =>
      setState((current) =>
        current.phase === "ready"
          ? { phase: "ready", audit: { ...current.audit, favorite } }
          : current,
      );

    return (
      <AuditReadyScreen
        audit={audit}
        editing={editing}
        live={live}
        meta={meta}
        setFavorite={setFavorite}
        onSaved={(next) => setState({ phase: "ready", audit: next })}
      />
    );
  }

  return (
    <Screen title="Inspection">
      <EmptyPane title="Inspection unavailable">
        {state.phase === "error" ? state.message : "This inspection does not exist."}{" "}
        <Link href="/" className="text-foreground underline-offset-2 hover:underline">
          Back to Web audit
        </Link>
      </EmptyPane>
    </Screen>
  );
}

function AuditReadyScreen({
  audit,
  editing,
  live,
  meta,
  setFavorite,
  onSaved,
}: {
  audit: Audit;
  editing: boolean;
  live: boolean;
  meta: string;
  setFavorite: (favorite: boolean) => void;
  onSaved: (audit: Audit) => void;
}) {
  const router = useRouter();
  const [baseline, setBaseline] = useState<Audit | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadBaseline() {
      const comparable =
        audit.status === "completed" ||
        (audit.status === "stopped" && audit.pages.length > 0);
      if (!comparable) {
        if (!cancelled) setBaseline(null);
        return;
      }
      const compareId = await backend().resolveCompareAuditId(audit.id);
      if (!compareId) {
        if (!cancelled) setBaseline(null);
        return;
      }
      const other = await backend().getAudit(compareId);
      if (!cancelled) setBaseline(other);
    }

    void loadBaseline();
    const onBaseline = () => void loadBaseline();
    window.addEventListener("probe-baseline", onBaseline);
    return () => {
      cancelled = true;
      window.removeEventListener("probe-baseline", onBaseline);
    };
  }, [audit.id, audit.status, audit.updatedAt, audit.pages.length]);

  const diff: AuditDiff | null = baseline ? diffAudits(baseline, audit) : null;
  const compareMeta =
    diff && diff.scoreDelta !== null
      ? `${diff.scoreDelta > 0 ? "+" : ""}${diff.scoreDelta} vs baseline · ${diffSummary(diff)}`
      : diff
        ? diffSummary(diff)
        : null;
  const tail = compareMeta ? `${compareMeta} · ${meta}` : meta;
  const description = editing
    ? "Edit"
    : audit.description
      ? `${audit.description} · ${tail}`
      : tail;

  return (
    <Screen
      title={audit.label}
      description={description}
      actions={
        <span className="flex items-center gap-1.5">
          <FavoriteButton audit={audit} onChange={setFavorite} />
          {live ? (
            <LiveActions id={audit.id} waiting={audit.status === "waiting"} />
          ) : editing ? (
            <button
              type="button"
              className="probe-btn"
              onClick={() => router.push(`/audits?id=${audit.id}`)}
            >
              Cancel
            </button>
          ) : audit.status === "completed" ||
            audit.status === "failed" ||
            audit.status === "stopped" ? (
            <AuditActions audit={audit} canExport={canExportAudit(audit)} />
          ) : null}
        </span>
      }
    >
      {editing && !live ? (
        <AuditEditForm audit={audit} onSaved={onSaved} />
      ) : (
        <AuditReport audit={audit} diff={diff} />
      )}
    </Screen>
  );
}

function canExportAudit(audit: Audit) {
  return (
    audit.status === "completed" ||
    (audit.status === "stopped" && audit.pages.length > 0)
  );
}

function FavoriteButton({
  audit,
  onChange,
}: {
  audit: Audit;
  onChange: (favorite: boolean) => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const pinned = Boolean(audit.favorite);

  async function toggle() {
    setBusy(true);
    try {
      const next = await backend().favoriteAudit(audit.id, !pinned);
      onChange(Boolean(next.favorite));
      // Lists pin favorites first, so let the sidebar reload.
      window.dispatchEvent(new Event("probe-records"));
    } catch (caught) {
      toast(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className="probe-btn px-1.5"
      aria-pressed={pinned}
      aria-label={pinned ? "Remove from favorites" : "Add to favorites"}
      title={pinned ? "Remove from favorites" : "Add to favorites"}
      disabled={busy}
      onClick={() => void toggle()}
    >
      <Star
        className={cn("size-3.5", pinned && "fill-amber-400 text-amber-500")}
        strokeWidth={1.75}
      />
    </button>
  );
}

function AuditActions({
  audit,
  canExport,
}: {
  audit: Audit;
  canExport: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [saveRecipeOpen, setSaveRecipeOpen] = useState(false);
  const library = useRecipeLibrary();
  const exported = useExportReport("audit", audit.id);
  const locked = busy || exported.busy;
  const message = error ?? exported.error;

  function edit() {
    router.push(`/audits?id=${audit.id}&edit=1`);
  }

  async function runAgain() {
    setBusy(true);
    setError(null);
    try {
      const next = await backend().rerunAudit(audit.id);
      router.push(`/audits?id=${next.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  async function markBaseline() {
    setBusy(true);
    setError(null);
    try {
      await backend().setBaseline(audit.id);
      window.dispatchEvent(new Event("probe-baseline"));
      toast("Baseline saved for this target and script.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await backend().deleteAudit(audit.id);
      window.dispatchEvent(new Event("probe-records"));
      toast(`Deleted “${audit.label}”.`);
      router.push("/");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      {message ? (
        <span className="max-w-56 truncate text-[12px] text-destructive">{message}</span>
      ) : null}
      <ActionMenu disabled={locked}>
        <ActionMenuItem disabled={locked} onSelect={edit}>
          Edit
        </ActionMenuItem>
        {canExport ? (
          <>
            <ActionMenuSeparator />
            <ActionMenuItem disabled={locked} onSelect={() => void markBaseline()}>
              Set as baseline
            </ActionMenuItem>
            {library.available && audit.script?.trim() ? (
              <ActionMenuItem disabled={locked} onSelect={() => setSaveRecipeOpen(true)}>
                Save steps to library
              </ActionMenuItem>
            ) : null}
            <ExportMenuItems
              kind="audit"
              disabled={locked}
              onExport={(format, scope) => void exported.exportAs(format, scope)}
              onPdf={(scope) => void exported.printPdf(scope)}
            />
          </>
        ) : null}
        <ActionMenuSeparator />
        <FolderMenuItems kind="audits" itemId={audit.id} disabled={locked} />
        <ActionMenuItem disabled={locked} onSelect={() => setDeleteOpen(true)}>
          Delete
        </ActionMenuItem>
      </ActionMenu>
      <DeleteDialog
        name={audit.label}
        open={deleteOpen}
        busy={locked}
        onOpenChange={setDeleteOpen}
        onConfirm={remove}
      />
      <SaveRecipeDialog
        open={saveRecipeOpen}
        title={audit.label}
        note={audit.description}
        targetUrl={audit.targetUrl}
        script={audit.script ?? ""}
        onOpenChange={setSaveRecipeOpen}
        onPublished={() => toast("Steps published to the shared library.")}
      />
      <button type="button" className="probe-btn-primary" disabled={locked} onClick={() => void runAgain()}>
        {busy ? "Starting…" : "Run again"}
      </button>
    </span>
  );
}

function LiveActions({ id, waiting }: { id: string; waiting: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      {waiting ? <ContinueButton id={id} /> : null}
      <StopButton id={id} />
    </span>
  );
}

const STOP_GRACE_MS = 10_000;

function StopButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A stop is only a request; the run acknowledges it by changing status,
  // which unmounts this button. If that never comes, hand the button back.
  useEffect(() => {
    if (!busy) return;
    const timer = window.setTimeout(() => {
      setBusy(false);
      setError("Run did not respond. Try again.");
    }, STOP_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [busy]);

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await backend().stopAudit(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      {error ? (
        <span className="max-w-40 truncate text-[12px] text-destructive">{error}</span>
      ) : null}
      <button type="button" className="probe-btn" disabled={busy} onClick={() => void stop()}>
        {busy ? "Stopping…" : "Stop"}
      </button>
    </span>
  );
}

function ContinueButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resume() {
    setBusy(true);
    setError(null);
    try {
      await backend().continueAudit(id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-2">
      {error ? (
        <span className="text-[12px] text-destructive">{error}</span>
      ) : null}
      <button type="button" className="probe-btn-primary" disabled={busy} onClick={() => void resume()}>
        {busy ? "Resuming…" : "Continue"}
      </button>
    </span>
  );
}
