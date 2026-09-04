"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Audit } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { AuditEditForm } from "./audit-edit-form";
import { AuditReport } from "./audit-report";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "./action-menu";
import { DeleteDialog } from "./confirm-delete";
import { ExportMenuItems, useExportReport } from "./export-actions";
import { EmptyPane, Screen } from "./shell/screen";
import { useToast } from "./shell/toast";

const POLL_MS = 800;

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
  const router = useRouter();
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
      <Screen title="Inspection">
        <p className="px-3 py-2 text-[13px] text-muted-foreground">Loading…</p>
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

    return (
      <Screen
        title={audit.label}
        description={editing ? "Edit" : meta}
        actions={
          live ? (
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
            <AuditActions audit={audit} />
          ) : null
        }
      >
        {editing && !live ? (
          <AuditEditForm
            audit={audit}
            onSaved={(next) => setState({ phase: "ready", audit: next })}
          />
        ) : (
          <AuditReport audit={audit} />
        )}
      </Screen>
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

function AuditActions({ audit }: { audit: Audit }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const canExport =
    audit.status === "completed" ||
    (audit.status === "stopped" && audit.pages.length > 0);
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
            <ExportMenuItems
              kind="audit"
              disabled={locked}
              onExport={(format, scope) => void exported.exportAs(format, scope)}
              onPdf={(scope) => void exported.printPdf(scope)}
            />
          </>
        ) : null}
        <ActionMenuSeparator />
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

function StopButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
