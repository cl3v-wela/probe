"use client";

import Link from "next/link";
import type { Audit, Finding, Severity } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { ExportMarkdownButton } from "./export-markdown-button";

const SEVERITY_STYLES: Record<Severity, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-orange-100 text-orange-900 border-orange-200",
  medium: "bg-amber-100 text-amber-900 border-amber-200",
  low: "bg-stone-100 text-stone-700 border-stone-200",
  info: "bg-sky-100 text-sky-900 border-sky-200",
};

export function AuditReport({ audit }: { audit: Audit }) {
  if (audit.status === "queued" || audit.status === "running") {
    return (
      <div className="max-w-xl py-6">
        <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
          Live inspection
        </p>
        <h1 className="font-heading mt-2 text-4xl">{audit.label}</h1>
        <p className="mt-4 text-sm text-muted-foreground">{audit.targetUrl}</p>
        <div className="mt-8 overflow-hidden rounded-xl border border-[var(--rule)] bg-card p-6">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-1/2 rounded-full bg-[var(--seal)]" />
          </div>
          <p className="mt-4 font-medium">{audit.progress}</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Chromium is moving through the product the way a tired QA hire
            would on a Friday: load, listen, click, screenshot, then write it
            down. This page updates every two seconds.
          </p>
        </div>
      </div>
    );
  }

  if (audit.status === "failed") {
    return (
      <div className="max-w-xl py-6">
        <h1 className="font-heading text-3xl">Inspection failed</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Probe could not finish {audit.targetUrl}.
        </p>
        <p className="mt-4 rounded-lg bg-destructive/10 p-3 font-mono text-sm text-destructive">
          {audit.error || "Unknown error"}
        </p>
        <Link href="/" className="mt-6 inline-block text-sm underline">
          Try another URL
        </Link>
      </div>
    );
  }

  const counts = {
    critical: audit.findings.filter((f) => f.severity === "critical").length,
    high: audit.findings.filter((f) => f.severity === "high").length,
    medium: audit.findings.filter((f) => f.severity === "medium").length,
    low: audit.findings.filter((f) => f.severity === "low").length,
  };

  return (
    <div className="flex flex-col gap-10 pb-16">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
            Inspection report
          </p>
          <h1 className="font-heading mt-2 text-4xl leading-tight">{audit.label}</h1>
          <p className="mt-3 break-all text-sm text-muted-foreground">
            {audit.targetUrl}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {formatDate(audit.createdAt)} · {audit.pages.length} pages ·{" "}
            {Math.round((audit.durationMs ?? 0) / 1000)}s
          </p>
        </div>
        <div className="flex items-end gap-5">
          <div className="grid size-24 place-items-center rounded-full border-2 border-[var(--seal)] bg-card">
            <div className="text-center">
              <div className="font-heading text-3xl leading-none">{audit.score}</div>
              <div className="mt-1 text-[10px] tracking-[0.18em] uppercase">
                /100
              </div>
            </div>
          </div>
          <div>
            <div className="font-heading text-xl">{releaseCopy(audit.releaseCall)}</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {counts.critical} critical · {counts.high} high · {counts.medium}{" "}
              medium · {counts.low} low
            </p>
            <ExportMarkdownButton kind="audit" id={audit.id} className="mt-3">
              Download markdown report
            </ExportMarkdownButton>
          </div>
        </div>
      </div>

      {audit.summary ? (
        <section className="max-w-3xl whitespace-pre-wrap text-[1.05rem] leading-7">
          {audit.summary}
        </section>
      ) : null}

      <nav className="flex flex-wrap gap-4 text-sm">
        <a href="#findings" className="underline-offset-4 hover:underline">
          Findings ({audit.findings.length})
        </a>
        <a href="#pages" className="underline-offset-4 hover:underline">
          Pages ({audit.pages.length})
        </a>
        <a href="#tests" className="underline-offset-4 hover:underline">
          Tests ({audit.tests.length})
        </a>
      </nav>

      <section id="findings">
        <h2 className="font-heading text-2xl">Findings</h2>
        {audit.findings.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No defects recorded. If this is a real product, add a second URL
            with a form or a logged-out error state and run Probe again.
          </p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            {audit.findings.map((finding) => (
              <FindingCard key={finding.id} finding={finding} />
            ))}
          </div>
        )}
      </section>

      <section id="pages">
        <h2 className="font-heading text-2xl">Pages</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          {audit.pages.map((page) => (
            <article
              key={page.url}
              className="overflow-hidden rounded-xl border border-[var(--rule)] bg-card"
            >
              {page.screenshotDesktop ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={backend().screenshotSrc(audit.id, page.screenshotDesktop)}
                  alt={`Desktop screenshot of ${page.url}`}
                  className="h-44 w-full object-cover object-top"
                />
              ) : (
                <div className="grid h-44 place-items-center text-sm text-muted-foreground">
                  No screenshot
                </div>
              )}
              <div className="space-y-1 p-4">
                <h3 className="font-medium leading-snug">
                  {page.title || "Untitled page"}
                </h3>
                <p className="break-all text-xs text-muted-foreground">
                  {page.url}
                </p>
                <p className="text-xs text-muted-foreground">
                  HTTP {page.status ?? "—"} · {page.loadMs}ms ·{" "}
                  {page.consoleErrors.length} console errors
                </p>
                {page.screenshotMobile ? (
                  <details className="text-xs">
                    <summary className="cursor-pointer underline">
                      Mobile screenshot
                    </summary>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={backend().screenshotSrc(audit.id, page.screenshotMobile)}
                      alt={`Mobile screenshot of ${page.url}`}
                      className="mt-2 w-48 rounded-md border border-[var(--rule)]"
                    />
                  </details>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="tests">
        <h2 className="font-heading text-2xl">Tests to keep</h2>
        <div className="mt-4 flex flex-col gap-4">
          {audit.tests.map((test) => (
            <article
              key={test.id}
              className="rounded-xl border border-[var(--rule)] bg-card p-4"
            >
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {test.area}
              </p>
              <h3 className="mt-1 font-medium">{test.title}</h3>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-6">
                {test.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="mt-3 text-sm">
                <span className="font-medium">Expected: </span>
                {test.expected}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  return (
    <article className="rounded-xl border border-[var(--rule)] bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex h-5 items-center rounded-full border px-2 text-xs font-medium ${SEVERITY_STYLES[finding.severity]}`}
        >
          {finding.severity}
        </span>
        <span className="inline-flex h-5 items-center rounded-full border border-border px-2 text-xs">
          {finding.category}
        </span>
      </div>
      <h3 className="mt-3 text-base font-medium">{finding.title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {finding.description}
      </p>
      <p className="mt-3 break-all font-mono text-xs text-muted-foreground">
        {finding.pageUrl}
        {finding.selector ? ` · ${finding.selector}` : ""}
      </p>
      {finding.evidence ? (
        <pre className="mt-3 overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs leading-5">
          {finding.evidence}
        </pre>
      ) : null}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <h4 className="text-xs font-medium tracking-wider uppercase">
            Reproduce
          </h4>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-sm leading-6">
            {finding.reproduction.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <div>
          <h4 className="text-xs font-medium tracking-wider uppercase">Fix</h4>
          <p className="mt-2 text-sm leading-6">{finding.suggestedFix}</p>
        </div>
      </div>
    </article>
  );
}
