"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { EmptyPane } from "@/components/shell/screen";
import { ProbeTableWrap } from "@/components/probe-table";
import { useInfiniteScrollSentinel, usePagedList } from "@/components/use-paged-list";
import { SkeletonTable } from "@/components/ui/skeleton";
import { formatDate, releaseCopy } from "@/lib/format";
import {
  backend,
  type AuditSummary,
  type FolderLibrary,
} from "@/lib/backend";
import { folderName } from "@/lib/folders/types";

export function RecentAudits() {
  const [library, setLibrary] = useState<FolderLibrary | null>(null);
  const loadPage = useCallback(
    (offset: number, limit: number) => backend().listAuditsPage({ offset, limit }),
    [],
  );
  const { items, total, hasMore, loading, loadingMore, error, loadMore, refresh } =
    usePagedList<AuditSummary>({ loadPage });

  useEffect(() => {
    let cancelled = false;
    backend()
      .listFolders()
      .then((folders) => {
        if (!cancelled) setLibrary(folders);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onRecords() {
      void refresh();
    }
    window.addEventListener("probe-records", onRecords);
    return () => window.removeEventListener("probe-records", onRecords);
  }, [refresh]);

  if (error) {
    return (
      <p className="px-3 py-2 text-[13px] text-destructive" role="alert">
        Could not load inspections: {error}
      </p>
    );
  }

  if (loading) {
    return <SkeletonTable rows={5} columns={6} />;
  }

  if (items.length === 0) {
    return (
      <EmptyPane title="No inspections">
        Paste a product URL above to start an inspection.
      </EmptyPane>
    );
  }

  return (
    <AuditTable
      audits={items}
      library={library}
      total={total}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
    />
  );
}

function AuditTable({
  audits,
  library,
  total,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  audits: AuditSummary[];
  library: FolderLibrary | null;
  total: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const router = useRouter();
  const sentinel = useInfiniteScrollSentinel(onLoadMore, hasMore && !loadingMore);

  return (
    <>
    <ProbeTableWrap>
      <table className="probe-table">
        <colgroup>
          <col className="w-[38%]" />
          <col className="w-[12%]" />
          <col className="w-[14%]" />
          <col className="w-[8%]" />
          <col className="w-[10%]" />
          <col className="w-[18%]" />
        </colgroup>
        <thead>
          <tr>
            <th>Inspection</th>
            <th>Folder</th>
            <th>Status</th>
            <th>Score</th>
            <th>Findings</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {audits.map((audit) => (
            <tr
              key={audit.id}
              className="cursor-default"
              onClick={() => router.push(`/audits?id=${audit.id}`)}
            >
              <td className="font-medium">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  {audit.favorite ? (
                    <Star
                      aria-label="Favorite"
                      className="size-3 shrink-0 fill-amber-400 text-amber-500"
                      strokeWidth={1.75}
                    />
                  ) : null}
                  <span className="min-w-0">
                    <span className="block truncate" title={audit.label}>
                      {audit.label}
                    </span>
                    {audit.description ? (
                      <span
                        className="block truncate text-[12px] font-normal text-muted-foreground"
                        title={audit.description}
                      >
                        {audit.description}
                      </span>
                    ) : null}
                  </span>
                </span>
              </td>
              <td
                className="truncate text-muted-foreground"
                title={
                  library
                    ? folderName(library, library.assignments.audits[audit.id]) ?? undefined
                    : undefined
                }
              >
                {library
                  ? folderName(library, library.assignments.audits[audit.id]) ?? "—"
                  : "—"}
              </td>
              <td className="truncate text-muted-foreground">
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
              <td className="truncate text-muted-foreground">{formatDate(audit.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ProbeTableWrap>
    {hasMore ? (
      <div ref={sentinel} className="px-3 py-3 text-center text-[12px] text-muted-foreground">
        {loadingMore ? "Loading more…" : `Showing ${audits.length} of ${total}`}
      </div>
    ) : null}
    </>
  );
}
