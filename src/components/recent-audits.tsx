"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatDate, releaseCopy } from "@/lib/format";

type AuditListItem = {
  id: string;
  createdAt: string;
  targetUrl: string;
  label: string;
  status: string;
  score?: number;
  releaseCall?: string;
  findingCount: number;
};

export function RecentAudits() {
  const [audits, setAudits] = useState<AuditListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/audits")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load previous runs.");
        return (await response.json()) as AuditListItem[];
      })
      .then((data) => {
        if (!cancelled) setAudits(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load runs.");
          setAudits([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (audits === null) {
    return (
      <p className="text-sm text-muted-foreground">Loading previous runs…</p>
    );
  }

  if (error) {
    return (
      <p className="text-sm text-destructive" role="alert">
        {error}
      </p>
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
            href={`/audits/${audit.id}`}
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
