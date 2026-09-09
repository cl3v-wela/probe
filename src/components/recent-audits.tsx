"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyPane } from "@/components/shell/screen";
import { SkeletonTable } from "@/components/ui/skeleton";
import { formatDate, releaseCopy } from "@/lib/format";
import { backend, pinnedFirst, type AuditSummary } from "@/lib/backend";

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
      <p className="px-3 py-2 text-[13px] text-destructive" role="alert">
        Could not load inspections: {error}
      </p>
    );
  }

  if (audits === null) {
    return <SkeletonTable rows={5} columns={5} />;
  }

  if (audits.length === 0) {
    return (
      <EmptyPane title="No inspections">
        Paste a product URL above, or run Demo to inspect Harbor.
      </EmptyPane>
    );
  }

  return (
    <AuditTable audits={audits} />
  );
}

function AuditTable({ audits }: { audits: AuditSummary[] }) {
  const router = useRouter();

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th>Inspection</th>
          <th>Status</th>
          <th>Score</th>
          <th>Findings</th>
          <th>When</th>
        </tr>
      </thead>
      <tbody>
        {pinnedFirst(audits).map((audit) => (
          <tr
            key={audit.id}
            className="cursor-default"
            onClick={() => router.push(`/audits?id=${audit.id}`)}
          >
            <td className="font-medium">
              <span className="inline-flex items-center gap-1.5">
                {audit.favorite ? (
                  <Star
                    aria-label="Favorite"
                    className="size-3 shrink-0 fill-amber-400 text-amber-500"
                    strokeWidth={1.75}
                  />
                ) : null}
                {audit.label}
              </span>
            </td>
            <td className="text-muted-foreground">
              {audit.status === "completed"
                ? releaseCopy(audit.releaseCall)
                : audit.status === "waiting"
                  ? "Waiting"
                  : audit.status === "queued" || audit.status === "running"
                    ? "Running"
                    : audit.status === "stopped"
                      ? "Stopped"
                      : "Failed"}
            </td>
            <td>{audit.status === "completed" ? audit.score : "—"}</td>
            <td>{audit.status === "completed" ? audit.findingCount : "—"}</td>
            <td className="text-muted-foreground">{formatDate(audit.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
