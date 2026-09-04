"use client";

import { useState, type ReactNode } from "react";
import type { Audit, Finding, Severity } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";

const SEVERITY_STYLES: Record<Severity, string> = {
  critical: "bg-red-100 text-red-800",
  high: "bg-orange-100 text-orange-900",
  medium: "bg-amber-100 text-amber-900",
  low: "bg-stone-100 text-stone-700",
  info: "bg-sky-100 text-sky-900",
};

type Tab = "findings" | "pages" | "tests";

export function AuditReport({ audit }: { audit: Audit }) {
  const [tab, setTab] = useState<Tab>("findings");

  if (
    audit.status === "queued" ||
    audit.status === "running" ||
    audit.status === "waiting"
  ) {
    return (
      <div className="flex flex-col gap-2 px-3 py-3">
        <p className="break-all text-[12px] text-muted-foreground">{audit.targetUrl}</p>
        <div className="h-1 overflow-hidden rounded-[2px] bg-muted">
          <div className="h-full w-1/2 bg-[var(--seal)]" />
        </div>
        <p className="text-[13px]">{audit.progress}</p>
        {audit.status === "waiting" ? (
          <p className="text-[12px] text-muted-foreground">
            A Chromium window is open. Complete password and OTP there, then
            press Continue. Probe does not read your phone or authenticator.
          </p>
        ) : null}
        {audit.script ? (
          <pre className="mt-1 overflow-x-auto bg-muted px-2 py-1.5 font-mono text-[12px] leading-4">
            {audit.script}
          </pre>
        ) : null}
      </div>
    );
  }

  if (audit.status === "failed") {
    return (
      <div className="flex flex-col">
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] text-muted-foreground">
          Could not finish {audit.targetUrl}.
        </p>
        <pre className="whitespace-pre-wrap border-b border-[var(--rule)] bg-destructive/10 px-3 py-2 font-mono text-[12px] leading-5 text-destructive">
          {audit.error || "Unknown error"}
        </pre>
        {audit.script ? (
          <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
            {audit.script}
          </pre>
        ) : null}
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
    <div className="flex min-h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--rule)] px-3 py-1.5 text-[12px] text-muted-foreground">
        <span className="break-all text-foreground">{audit.targetUrl}</span>
        <span>
          {audit.pages.length} pages · {Math.round((audit.durationMs ?? 0) / 1000)}s ·{" "}
          {formatDate(audit.createdAt)}
        </span>
        <span>
          {counts.critical}c · {counts.high}h · {counts.medium}m · {counts.low}l
        </span>
        <span className="ml-auto font-medium text-foreground">
          {audit.score}/100 · {releaseCopy(audit.releaseCall)}
        </span>
      </div>

      {audit.summary ? (
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] leading-5">
          {audit.summary}
        </p>
      ) : null}

      {audit.script ? (
        <pre className="border-b border-[var(--rule)] bg-muted/40 px-3 py-2 font-mono text-[12px] leading-4">
          {audit.script}
        </pre>
      ) : null}

      <div className="probe-chrome flex items-center gap-2 border-b border-[var(--rule)] px-3 py-1.5">
        <div className="probe-seg" role="tablist">
          <TabButton current={tab} id="findings" onSelect={setTab}>
            Findings ({audit.findings.length})
          </TabButton>
          <TabButton current={tab} id="pages" onSelect={setTab}>
            Pages ({audit.pages.length})
          </TabButton>
          <TabButton current={tab} id="tests" onSelect={setTab}>
            Tests ({audit.tests.length})
          </TabButton>
        </div>
      </div>

      {tab === "findings" ? <FindingsTable findings={audit.findings} /> : null}
      {tab === "pages" ? <PagesTable audit={audit} /> : null}
      {tab === "tests" ? <TestsTable tests={audit.tests} /> : null}
    </div>
  );
}

function TabButton({
  current,
  id,
  onSelect,
  children,
}: {
  current: Tab;
  id: Tab;
  onSelect: (tab: Tab) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={current === id}
      aria-pressed={current === id}
      onClick={() => onSelect(id)}
    >
      {children}
    </button>
  );
}

function FindingsTable({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        No defects recorded.
      </p>
    );
  }

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-24">Severity</th>
          <th>Title</th>
          <th className="w-32">Category</th>
          <th>Page</th>
        </tr>
      </thead>
      <tbody>
        {findings.map((finding) => (
          <FindingRow key={finding.id} finding={finding} />
        ))}
      </tbody>
    </table>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr
        className="cursor-default"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <td>
          <span
            className={`inline-flex h-5 items-center rounded-[2px] px-1.5 text-[11px] font-medium ${SEVERITY_STYLES[finding.severity]}`}
          >
            {finding.severity}
          </span>
        </td>
        <td className="font-medium">{finding.title}</td>
        <td className="text-muted-foreground">{finding.category}</td>
        <td className="max-w-xs truncate font-mono text-[12px] text-muted-foreground">
          {finding.pageUrl}
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={4} className="bg-foreground/[0.02]">
            <div className="grid gap-3 py-1 sm:grid-cols-2">
              <div>
                <p className="text-[13px] leading-5">{finding.description}</p>
                {finding.selector ? (
                  <p className="mt-1 font-mono text-[12px] text-muted-foreground">
                    {finding.selector}
                  </p>
                ) : null}
                {finding.evidence ? (
                  <pre className="mt-2 overflow-x-auto bg-muted px-2 py-1.5 font-mono text-[12px] leading-4">
                    {finding.evidence}
                  </pre>
                ) : null}
              </div>
              <div className="grid gap-2">
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Reproduce
                  </p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[13px] leading-5">
                    {finding.reproduction.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Fix
                  </p>
                  <p className="mt-1 text-[13px] leading-5">{finding.suggestedFix}</p>
                </div>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function PagesTable({ audit }: { audit: Audit }) {
  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-28">Preview</th>
          <th>Page</th>
          <th className="w-20">HTTP</th>
          <th className="w-20">Load</th>
          <th className="w-24">Console</th>
        </tr>
      </thead>
      <tbody>
        {audit.pages.map((page) => (
          <tr key={page.url}>
            <td>
              {page.screenshotDesktop ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={backend().screenshotSrc(audit.id, page.screenshotDesktop)}
                  alt=""
                  className="h-12 w-20 rounded-[2px] border border-[var(--rule)] object-cover object-top"
                />
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </td>
            <td>
              <div className="font-medium">{page.title || "Untitled"}</div>
              <div className="max-w-md truncate font-mono text-[12px] text-muted-foreground">
                {page.url}
              </div>
            </td>
            <td>{page.status ?? "—"}</td>
            <td>{page.loadMs}ms</td>
            <td>{page.consoleErrors.length}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TestsTable({ tests }: { tests: Audit["tests"] }) {
  if (tests.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">No tests generated.</p>
    );
  }

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-32">Area</th>
          <th>Title</th>
          <th>Expected</th>
        </tr>
      </thead>
      <tbody>
        {tests.map((test) => (
          <TestRow key={test.id} test={test} />
        ))}
      </tbody>
    </table>
  );
}

function TestRow({ test }: { test: Audit["tests"][number] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr className="cursor-default" onClick={() => setOpen((value) => !value)}>
        <td className="text-muted-foreground">{test.area}</td>
        <td className="font-medium">{test.title}</td>
        <td className="text-muted-foreground">{test.expected}</td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={3} className="bg-foreground/[0.02]">
            <ol className="list-decimal space-y-0.5 py-1 pl-4 text-[13px] leading-5">
              {test.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </td>
        </tr>
      ) : null}
    </>
  );
}
