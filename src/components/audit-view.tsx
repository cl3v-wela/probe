"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Audit } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { AuditReport } from "./audit-report";
import { ExportMarkdownButton } from "./export-markdown-button";
import { EmptyPane, Screen } from "./shell/screen";

const POLL_MS = 2000;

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
        if (audit.status === "queued" || audit.status === "running") {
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
          : audit.progress;

    return (
      <Screen
        title={audit.label}
        description={meta}
        actions={
          audit.status === "completed" ? (
            <ExportMarkdownButton kind="audit" id={audit.id}>
              Export
            </ExportMarkdownButton>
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
