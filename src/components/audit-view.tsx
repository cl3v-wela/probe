"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Audit } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { AuditReport } from "./audit-report";

const POLL_MS = 2000;

type State =
  | { phase: "loading" }
  | { phase: "missing" }
  | { phase: "error"; message: string }
  | { phase: "ready"; audit: Audit };

export function AuditView() {
  const id = useSearchParams().get("id");
  if (!id) return <Unavailable message="This inspection does not exist." />;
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
    return <p className="py-6 text-sm text-muted-foreground">Loading…</p>;
  }

  if (state.phase === "ready") {
    return <AuditReport audit={state.audit} />;
  }

  return (
    <Unavailable
      message={
        state.phase === "error" ? state.message : "This inspection does not exist."
      }
    />
  );
}

function Unavailable({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6">
      <h1 className="font-heading text-2xl">Inspection unavailable</h1>
      <p className="mt-2 text-sm text-destructive">{message}</p>
      <Link href="/" className="mt-4 inline-block text-sm underline">
        Back to Probe
      </Link>
    </div>
  );
}
