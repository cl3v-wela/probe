"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { formatDate } from "@/lib/format";
import type { DesktopPlan, PlanCase } from "@/lib/plans/types";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "./action-menu";
import { DeleteDialog } from "./confirm-delete";
import { FolderMenuItems } from "./folder-actions";
import { ExportMenuItems, useExportReport } from "./export-actions";
import { RenameTitle } from "./rename-title";
import { EmptyPane, Screen } from "./shell/screen";
import { useToast } from "./shell/toast";
import { Skeleton, SkeletonLines, SkeletonTable } from "./ui/skeleton";

type State =
  | { phase: "loading" }
  | { phase: "missing"; message?: string }
  | { phase: "ready"; plan: DesktopPlan };

export function PlanView() {
  const id = useSearchParams().get("id");
  if (!id) {
    return (
      <Screen title="Playbook">
        <EmptyPane title="No playbook selected">
          Choose one from the sidebar, or draft a new one from Desktop plan.
        </EmptyPane>
      </Screen>
    );
  }
  return <PlanLoader key={id} id={id} />;
}

function PlanLoader({ id }: { id: string }) {
  const [state, setState] = useState<State>({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    backend()
      .getPlan(id)
      .then((plan) => {
        if (cancelled) return;
        setState(plan ? { phase: "ready", plan } : { phase: "missing" });
      })
      .catch((caught) => {
        if (cancelled) return;
        setState({
          phase: "missing",
          message: caught instanceof Error ? caught.message : String(caught),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.phase === "loading") {
    return (
      <Screen title={<Skeleton className="h-3.5 w-40" />}>
        <div aria-busy="true" aria-label="Loading playbook" className="px-3 py-3">
          <SkeletonLines lines={3} className="max-w-md" />
          <SkeletonTable rows={5} columns={4} className="mt-3 px-0" />
        </div>
      </Screen>
    );
  }

  if (state.phase === "missing") {
    return (
      <Screen title="Playbook">
        <EmptyPane title="Playbook unavailable">
          {state.message ?? "Plan not found."}{" "}
          <Link
            href="/plans"
            className="text-foreground underline-offset-2 hover:underline"
          >
            Draft another
          </Link>
        </EmptyPane>
      </Screen>
    );
  }

  const { plan } = state;
  return (
    <Screen
      title={
          <RenameTitle
            value={plan.appName}
            onSave={async (appName) => {
              const next = await backend().renamePlan(plan.id, appName);
              setState({ phase: "ready", plan: next });
              window.dispatchEvent(new Event("probe-records"));
            }}
          />
        }
      description={`${plan.platform} · ${plan.kind} · ${plan.cases.length} cases · ${formatDate(plan.createdAt)}`}
      actions={<PlanActions plan={plan} />}
    >
      {plan.summary ? (
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] leading-5">
          {plan.summary}
        </p>
      ) : null}
      <CasesTable cases={plan.cases} />
    </Screen>
  );
}

function PlanActions({ plan }: { plan: DesktopPlan }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const exported = useExportReport("plan", plan.id);
  const locked = busy || exported.busy;
  const message = error ?? exported.error;

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await backend().deletePlan(plan.id);
      window.dispatchEvent(new Event("probe-records"));
      toast(`Deleted “${plan.appName}”.`);
      router.push("/plans");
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
        <ExportMenuItems
          disabled={locked}
          onExport={(format) => void exported.exportAs(format)}
          onPdf={() => void exported.printPdf()}
        />
        <ActionMenuSeparator />
        <FolderMenuItems kind="plans" itemId={plan.id} disabled={locked} />
        <ActionMenuItem disabled={locked} onSelect={() => setDeleteOpen(true)}>
          Delete
        </ActionMenuItem>
      </ActionMenu>
      <DeleteDialog
        name={plan.appName}
        open={deleteOpen}
        busy={locked}
        onOpenChange={setDeleteOpen}
        onConfirm={remove}
      />
    </span>
  );
}

function CasesTable({ cases }: { cases: PlanCase[] }) {
  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-10">#</th>
          <th className="w-32">Area</th>
          <th>Case</th>
          <th>Expected</th>
        </tr>
      </thead>
      <tbody>
        {cases.map((item, index) => (
          <CaseRow key={item.id} item={item} index={index} />
        ))}
      </tbody>
    </table>
  );
}

function CaseRow({ item, index }: { item: PlanCase; index: number }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr className="cursor-default" onClick={() => setOpen((value) => !value)}>
        <td className="text-muted-foreground">{index + 1}</td>
        <td className="text-muted-foreground">{item.area}</td>
        <td className="font-medium">{item.title}</td>
        <td className="text-muted-foreground">{item.expected}</td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={4} className="bg-foreground/[0.02]">
            <p className="text-[13px] leading-5">{item.why}</p>
            <ol className="mt-2 list-decimal space-y-0.5 pl-4 text-[13px] leading-5">
              {item.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </td>
        </tr>
      ) : null}
    </>
  );
}
