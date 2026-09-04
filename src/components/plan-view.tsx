"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { backend } from "@/lib/backend";
import { formatDate } from "@/lib/format";
import type { DesktopPlan } from "@/lib/plans/types";
import { ExportMarkdownButton } from "./export-markdown-button";

type State =
  | { phase: "loading" }
  | { phase: "missing"; message?: string }
  | { phase: "ready"; plan: DesktopPlan };

export function PlanView() {
  const id = useSearchParams().get("id");
  if (!id) return <Unavailable />;
  return <PlanLoader key={id} id={id} />;
}

function Unavailable({ message }: { message?: string }) {
  return (
    <>
      <h1 className="font-heading text-3xl">Playbook unavailable</h1>
      <p className="mt-3 text-sm text-destructive">
        {message ?? "Plan not found."}
      </p>
      <Link href="/plans" className="mt-4 inline-block text-sm underline">
        Draft another
      </Link>
    </>
  );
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
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }

  if (state.phase === "missing") {
    return <Unavailable message={state.message} />;
  }

  const { plan } = state;
  return (
    <>
      <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
        Desktop playbook
      </p>
      <h1 className="font-heading mt-2 text-4xl">{plan.appName}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {plan.platform} · {plan.kind} · {plan.cases.length} cases ·{" "}
        {formatDate(plan.createdAt)}
      </p>
      <p className="mt-5 text-[1.05rem] leading-7">{plan.summary}</p>
      <ExportMarkdownButton kind="plan" id={plan.id} className="mt-6">
        Download markdown playbook
      </ExportMarkdownButton>
      <ol className="mt-10 flex flex-col gap-5">
        {plan.cases.map((item, index) => (
          <li
            key={item.id}
            className="rounded-xl border border-[var(--rule)] bg-card p-5"
          >
            <p className="text-xs uppercase tracking-wider text-muted-foreground">
              {String(index + 1).padStart(2, "0")} · {item.area}
            </p>
            <h2 className="mt-1 text-lg font-medium">{item.title}</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {item.why}
            </p>
            <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-6">
              {item.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 text-sm">
              <span className="font-medium">Expected: </span>
              {item.expected}
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}
