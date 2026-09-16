"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { EmptyPane } from "@/components/shell/screen";
import { ProbeTableWrap } from "@/components/probe-table";
import { useInfiniteScrollSentinel, usePagedList } from "@/components/use-paged-list";
import { SkeletonTable } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { backend, type FolderLibrary, type PlanSummary } from "@/lib/backend";
import { folderName } from "@/lib/folders/types";

export function RecentPlans() {
  const [library, setLibrary] = useState<FolderLibrary | null>(null);
  const loadPage = useCallback(
    (offset: number, limit: number) => backend().listPlansPage({ offset, limit }),
    [],
  );
  const { items, total, hasMore, loading, loadingMore, error, loadMore } =
    usePagedList<PlanSummary>({ loadPage });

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

  if (error) {
    return (
      <p className="px-3 py-2 text-[13px] text-destructive" role="alert">
        Could not load playbooks: {error}
      </p>
    );
  }

  if (loading) {
    return <SkeletonTable rows={4} columns={6} />;
  }

  if (items.length === 0) {
    return (
      <EmptyPane title="No playbooks">
        Name the app above and draft a release inspection.
      </EmptyPane>
    );
  }

  return (
    <PlanTable
      plans={items}
      library={library}
      total={total}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={() => void loadMore()}
    />
  );
}

function PlanTable({
  plans,
  library,
  total,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  plans: PlanSummary[];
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
          <col className="w-[28%]" />
          <col className="w-[14%]" />
          <col className="w-[14%]" />
          <col className="w-[18%]" />
          <col className="w-[10%]" />
          <col className="w-[16%]" />
        </colgroup>
        <thead>
          <tr>
            <th>App</th>
            <th>Folder</th>
            <th>Platform</th>
            <th>Kind</th>
            <th>Cases</th>
            <th>When</th>
          </tr>
        </thead>
        <tbody>
          {plans.map((plan) => (
            <tr
              key={plan.id}
              className="cursor-default"
              onClick={() => router.push(`/plans/view?id=${plan.id}`)}
            >
              <td className="truncate font-medium" title={plan.appName}>
                {plan.appName}
              </td>
              <td className="truncate text-muted-foreground">
                {library
                  ? folderName(library, library.assignments.plans[plan.id]) ?? "—"
                  : "—"}
              </td>
              <td className="truncate text-muted-foreground">{plan.platform}</td>
              <td className="truncate text-muted-foreground">{plan.kind}</td>
              <td>{plan.caseCount}</td>
              <td className="truncate text-muted-foreground">{formatDate(plan.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ProbeTableWrap>
    {hasMore ? (
      <div ref={sentinel} className="px-3 py-3 text-center text-[12px] text-muted-foreground">
        {loadingMore ? "Loading more…" : `Showing ${plans.length} of ${total}`}
      </div>
    ) : null}
    </>
  );
}
