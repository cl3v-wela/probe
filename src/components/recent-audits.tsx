"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDate, releaseCopy } from "@/lib/format";
import { backend, type AuditSummary } from "@/lib/backend";

export function RecentAudits() {
  const [audits, setAudits] = useState<AuditSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    backend()
      .listAudits()
      .then((list) => {
        if (!cancelled) setAudits(list);
      })
      .catch((caught) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : String(caught));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p className="text-sm text-destructive" role="alert">
        Could not load previous inspections: {error}
      </p>
    );
  }

  if (audits === null) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">Loading…</p>
    );
  }

  if (audits.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No runs yet. Inspect Harbor to see Probe find planted defects, or paste
        a URL you actually ship.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--rule)]">
      {audits.map((audit) => (
        <li key={audit.id}>
          <Link
            href={`/audits?id=${audit.id}`}
            className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between"
          >
            <span className="font-medium">{audit.label}</span>
            <span className="text-sm text-muted-foreground">
              {audit.status === "completed"
                ? `${audit.score}/100 · ${releaseCopy(audit.releaseCall)} · ${audit.findingCount} findings`
                : audit.status}
              {" · "}
              {formatDate(audit.createdAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
