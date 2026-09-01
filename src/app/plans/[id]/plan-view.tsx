"use client";

import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import type { DesktopPlan } from "@/lib/plans/types";
import Link from "next/link";
import { useEffect, useState } from "react";

export function PlanView({ id }: { id: string }) {
  const [plan, setPlan] = useState<DesktopPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch(`/api/plans/${id}`)
      .then(async (response) => {
        if (response.status === 404) throw new Error("Plan not found.");
        if (!response.ok) throw new Error("Could not load the playbook.");
        return (await response.json()) as DesktopPlan;
      })
      .then(setPlan)
      .catch((err: unknown) =>
        setError(err instanceof Error ? err.message : "Could not load the playbook."),
      );
  }, [id]);

  if (error) {
    return (
      <div className="flex min-h-full flex-col">
        <AppHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
          <h1 className="font-heading text-3xl">Playbook unavailable</h1>
          <p className="mt-3 text-sm text-destructive">{error}</p>
          <Link href="/plans" className="mt-4 inline-block text-sm underline">
            Draft another
          </Link>
        </main>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="flex min-h-full flex-col">
        <AppHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-16 text-sm text-muted-foreground">
          Opening the playbook…
        </main>
      </div>
    );
  }

  const markdown = toMarkdown(plan);

  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
          Desktop playbook
        </p>
        <h1 className="font-heading mt-2 text-4xl">{plan.appName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {plan.platform} · {plan.kind} · {plan.cases.length} cases ·{" "}
          {formatDate(plan.createdAt)}
        </p>
        <p className="mt-5 text-[1.05rem] leading-7">{plan.summary}</p>
        <Button
          type="button"
          variant="outline"
          className="mt-6"
          onClick={async () => {
            await navigator.clipboard.writeText(markdown);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1600);
          }}
        >
          {copied ? "Copied" : "Copy markdown playbook"}
        </Button>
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
      </main>
    </div>
  );
}

function toMarkdown(plan: DesktopPlan) {
  const lines = [
    `# Probe desktop playbook — ${plan.appName}`,
    "",
    plan.summary,
    "",
  ];
  plan.cases.forEach((item, index) => {
    lines.push(`## ${index + 1}. ${item.title}`);
    lines.push("");
    lines.push(`Area: ${item.area}`);
    lines.push(`Why: ${item.why}`);
    lines.push("");
    item.steps.forEach((step, stepIndex) => {
      lines.push(`${stepIndex + 1}. ${step}`);
    });
    lines.push(`- Expected: ${item.expected}`);
    lines.push("");
  });
  return lines.join("\n");
}
