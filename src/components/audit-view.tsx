"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Audit } from "@/lib/audit/types";
import { writeAuditDraft } from "@/lib/audit-draft";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { AuditReport } from "./audit-report";
import { RenameTitle } from "./rename-title";
import { ExportMarkdownButton } from "./export-markdown-button";
import { EmptyPane, Screen } from "./shell/screen";

const POLL_MS = 800;

type State =
  | { phase: "loading" }
  | { phase: "missing" }
  | { phase: "error"; message: string }
  | { phase: "ready"; audit: Audit };

export function AuditView() {
  const id = useSearchParams().get("id");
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
  return <AuditLoader key={id} id={id} />;
}

function AuditLoader({ id }: { id: string }) {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const audit = await backend().getAudit(id);
        if (cancelled) return;
        if (!audit) {
          setState({ phase: "missing" });
          return;
        }
        setState({ phase: "ready", audit });
        // The crawler writes progress to disk; keep re-reading until it settles.
        if (
          audit.status === "queued" ||
          audit.status === "running" ||
          audit.status === "waiting"
        ) {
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
        title={
          <RenameTitle
            value={audit.label}
            disabled={live}
            onSave={async (label) => {
              const next = await backend().renameAudit(audit.id, label);
              setState({ phase: "ready", audit: next });
              window.dispatchEvent(new Event("probe-records"));
            }}
          />
        }
        description={meta}
        actions={
          live ? (
            <LiveActions id={audit.id} waiting={audit.status === "waiting"} />
          ) : audit.status === "completed" ||
            audit.status === "failed" ||
            audit.status === "stopped" ? (
            <AuditActions audit={audit} />
          ) : null
        }
      >
        <AuditReport audit={audit} />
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function edit() {
    writeAuditDraft({
      id: audit.id,
      url: audit.targetUrl,
      name: audit.label,
      script: audit.script ?? "",
      headed: Boolean(audit.headed),
    });
    router.push("/");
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

  return (
    <span className="flex items-center gap-1.5">
      {error ? (
        <span className="max-w-56 truncate text-[12px] text-destructive">{error}</span>
      ) : null}
      {audit.status === "completed" ||
      (audit.status === "stopped" && audit.pages.length > 0) ? (
        <ExportMarkdownButton kind="audit" id={audit.id}>
          Export
        </ExportMarkdownButton>
      ) : null}
      <button type="button" className="probe-btn" onClick={edit}>
        Edit
      </button>
      <button type="button" className="probe-btn-primary" disabled={busy} onClick={() => void runAgain()}>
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
