"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { EmptyPane } from "@/components/shell/screen";
import { ProbeTableWrap } from "@/components/probe-table";
import { SkeletonTable } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { backend, type FolderLibrary, type PlanSummary } from "@/lib/backend";
import { folderName } from "@/lib/folders/types";

export function RecentPlans() {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  const [library, setLibrary] = useState<FolderLibrary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([backend().listPlans(), backend().listFolders()])
      .then(([list, folders]) => {
        if (!cancelled) {
          setPlans(list);
          setLibrary(folders);
        }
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
        Could not load playbooks: {error}
      </p>
    );
  }

  if (plans === null) {
    return <SkeletonTable rows={4} columns={6} />;
  }

  if (plans.length === 0) {
    return (
      <EmptyPane title="No playbooks">
        Name the app above and draft a release inspection.
      </EmptyPane>
    );
  }

  return <PlanTable plans={plans} library={library} />;
}

function PlanTable({
  plans,
  library,
}: {
  plans: PlanSummary[];
  library: FolderLibrary | null;
}) {
  const router = useRouter();

  return (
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
  );
}
