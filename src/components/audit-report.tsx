"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  AcceptanceCriterion,
  Audit,
  CriterionResult,
  Finding,
  ReleaseCall,
  Severity,
} from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { formatDate, releaseCopy } from "@/lib/format";
import { cn } from "@/lib/utils";

const SEVERITY_INK: Record<Severity, string> = {
  critical: "text-red-600",
  high: "text-orange-600",
  medium: "text-amber-600",
  low: "text-muted-foreground",
  info: "text-sky-700",
};

const CALL_INK: Record<ReleaseCall, string> = {
  block: "text-red-600",
  caution: "text-amber-600",
  ship: "text-emerald-600",
};

type Tab = "criteria" | "findings" | "pages" | "tests";

const RESULT_INK: Record<CriterionResult, string> = {
  pass: "text-emerald-600",
  fail: "text-red-600",
  skipped: "text-muted-foreground",
  pending: "text-muted-foreground/50",
  running: "text-[var(--seal)]",
};

export function AuditReport({ audit }: { audit: Audit }) {
  const criteria = audit.criteria ?? [];
  const [tab, setTab] = useState<Tab>(criteria.length ? "criteria" : "findings");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const previousStatus = useRef(audit.status);

  useEffect(() => {
    const wasLive =
      previousStatus.current === "queued" ||
      previousStatus.current === "running" ||
      previousStatus.current === "waiting";
    previousStatus.current = audit.status;
    if (
      wasLive &&
      (audit.status === "completed" || audit.status === "stopped") &&
      (audit.criteria?.length ?? 0) > 0
    ) {
      setTab("criteria");
    }
  }, [audit.status, audit.criteria?.length]);

  if (
    audit.status === "queued" ||
    audit.status === "running" ||
    audit.status === "waiting"
  ) {
    return <LiveRun audit={audit} />;
  }

  if (
    audit.status === "stopped" &&
    audit.pages.length === 0 &&
    audit.findings.length === 0
  ) {
    return (
      <div className="flex flex-col">
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] text-muted-foreground">
          Stopped {audit.targetUrl} before any pages were recorded.
        </p>
        {audit.script ? (
          <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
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
  const visible = severity
    ? audit.findings.filter((finding) => finding.severity === severity)
    : audit.findings;
  const call = audit.releaseCall ?? "caution";
  const { urgent, next } = summaryBits(audit.summary);
  const passed = criteria.filter((item) => item.result === "pass").length;

  return (
    <div className="flex min-h-full flex-col">
      {audit.status === "stopped" ? (
        <p className="border-b border-[var(--rule)] px-3 py-1.5 text-[12px] text-muted-foreground">
          Stopped early. This is what Probe had so far.
        </p>
      ) : null}

      <div className="border-b border-[var(--rule)] px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            className={cn(
              "text-[20px] font-semibold tabular-nums leading-none",
              CALL_INK[call],
            )}
          >
            {criteria.length ? (
              <>
                {passed}
                <span className="text-[12px] font-medium text-muted-foreground">
                  /{criteria.length}
                </span>
              </>
            ) : (
              <>
                {audit.score}
                <span className="text-[12px] font-medium text-muted-foreground">/100</span>
              </>
            )}
          </span>
          <span className={cn("text-[13px] font-medium", CALL_INK[call])}>
            {criteria.length ? `${passed} steps passed` : null}
            {criteria.length ? " · " : null}
            {releaseCopy(audit.releaseCall)}
          </span>
          <span className="min-w-0 truncate text-[12px] text-muted-foreground">
            {audit.targetUrl}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {audit.pages.length} pages · {Math.round((audit.durationMs ?? 0) / 1000)}s ·{" "}
            {formatDate(audit.createdAt)}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
          <Count
            n={counts.critical}
            label="critical"
            ink={SEVERITY_INK.critical}
            active={severity === "critical"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("critical", severity, setSeverity);
            }}
          />
          <Count
            n={counts.high}
            label="high"
            ink={SEVERITY_INK.high}
            active={severity === "high"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("high", severity, setSeverity);
            }}
          />
          <Count
            n={counts.medium}
            label="medium"
            ink={SEVERITY_INK.medium}
            active={severity === "medium"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("medium", severity, setSeverity);
            }}
          />
          <Count
            n={counts.low}
            label="low"
            ink={SEVERITY_INK.low}
            active={severity === "low"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("low", severity, setSeverity);
            }}
          />
        </div>
        {urgent ? (
          <p className="mt-1.5 text-[13px] leading-5 text-foreground/85">{urgent}</p>
        ) : null}
        {next ? (
          <p className="mt-1 text-[12px] leading-5 text-muted-foreground">{next}</p>
        ) : null}
      </div>

      <div className="probe-chrome flex items-center gap-2 border-b border-[var(--rule)] px-3 py-1.5">
        <div className="probe-seg" role="tablist">
          {criteria.length ? (
            <TabButton current={tab} id="criteria" onSelect={setTab}>
              Acceptance ({passed}/{criteria.length})
            </TabButton>
          ) : null}
          <TabButton current={tab} id="findings" onSelect={setTab}>
            Findings ({visible.length}
            {severity ? `/${audit.findings.length}` : ""})
          </TabButton>
          <TabButton current={tab} id="pages" onSelect={setTab}>
            Pages ({audit.pages.length})
          </TabButton>
          <TabButton current={tab} id="tests" onSelect={setTab}>
            Tests ({audit.tests.length})
          </TabButton>
        </div>
      </div>

      {tab === "criteria" ? <CriteriaTable criteria={criteria} /> : null}
      {tab === "findings" ? <FindingsTable findings={visible} /> : null}
      {tab === "pages" ? <PagesTable audit={audit} /> : null}
      {tab === "tests" ? <TestsTable tests={audit.tests} /> : null}
    </div>
  );
}

function LiveRun({ audit }: { audit: Audit }) {
  const criteria = audit.criteria ?? [];
  const waiting = audit.status === "waiting";
  const current = criteria.find((item) => item.result === "running");
  const finished = criteria.filter(
    (item) =>
      item.result === "pass" ||
      item.result === "fail" ||
      item.result === "skipped",
  ).length;
  const href = audit.currentUrl || audit.targetUrl;
  const stuckOnLogin = stillOnLogin(href, current);

  return (
    <div className="flex flex-col">
      <div className="border-b border-[var(--rule)] px-3 py-2">
        <p className="truncate font-mono text-[12px] text-muted-foreground">{href}</p>
        <div className="mt-1.5 h-1 overflow-hidden bg-muted">
          <div
            className="h-full bg-[var(--seal)] transition-[width] duration-300"
            style={{ width: `${livePercent(audit, finished, Boolean(current))}%` }}
          />
        </div>
        <p className="mt-1.5 text-[13px]">{audit.progress}</p>
        {waiting ? (
          <p className="mt-1 text-[12px] text-muted-foreground">
            A Chromium window is open. Finish password and OTP there, then press
            Continue. Probe does not read your phone or authenticator.
          </p>
        ) : null}
        {stuckOnLogin ? (
          <p className="mt-1 text-[12px] text-amber-700">
            Still on the sign-in page. This step is not a login field — finish
            sign-in, or add a pause after Login.
          </p>
        ) : null}
      </div>
      {criteria.length ? (
        <ol className="divide-y divide-[var(--rule)]">
          {criteria.map((item, index) => (
            <li
              key={item.id}
              className={cn(
                "flex items-start gap-3 px-3 py-1.5",
                item.result === "running" && "bg-muted/60",
              )}
            >
              <span className="w-5 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <span
                className={cn(
                  "w-12 shrink-0 text-[12px] font-medium capitalize",
                  RESULT_INK[item.result],
                )}
              >
                {liveResult(item.result, waiting)}
              </span>
              <span className="min-w-0 font-mono text-[12px] leading-5">
                {item.step}
                {item.detail && item.result === "fail" ? (
                  <span className="mt-0.5 block text-[12px] text-muted-foreground">
                    {item.detail}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : audit.script ? (
        <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
          {audit.script}
        </pre>
      ) : null}
    </div>
  );
}

function livePercent(audit: Audit, finished: number, current: boolean) {
  const total = audit.criteria?.length ?? 0;
  if (total > 0) {
    return Math.min(100, ((finished + (current ? 0.4 : 0)) / total) * 100);
  }
  if (audit.status === "queued") return 6;
  if (audit.pages.length && audit.maxPages) {
    return Math.min(92, (audit.pages.length / audit.maxPages) * 100);
  }
  return 22;
}

function liveResult(result: CriterionResult, waiting: boolean) {
  if (result === "running") return waiting ? "wait" : "now";
  if (result === "pending") return "";
  return result;
}

function stillOnLogin(url: string, current?: AcceptanceCriterion) {
  if (!current || !/\/login\b/i.test(url)) return false;
  const step = current.step.toLowerCase();
  if (/^fill (email|password|username|user|id number)\b/.test(step)) return false;
  if (/^click (sign in|signin|log in|login)\b/.test(step)) return false;
  if (/^(goto|wait|pause)\b/.test(step)) return false;
  return true;
}

function toggleSeverity(
  next: Severity,
  current: Severity | null,
  set: (value: Severity | null) => void,
) {
  set(current === next ? null : next);
}

function summaryBits(summary?: string) {
  const parts = (summary ?? "").split(/\n\n/).map((part) => part.trim()).filter(Boolean);
  return { urgent: parts[2] ?? null, next: parts[3] ?? null };
}

function Count({
  n,
  label,
  ink,
  active,
  onClick,
}: {
  n: number;
  label: string;
  ink: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "tabular-nums",
        n === 0 ? "text-muted-foreground/50" : ink,
        active && "underline underline-offset-2",
      )}
    >
      {n} {label}
    </button>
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

function CriteriaTable({ criteria }: { criteria: AcceptanceCriterion[] }) {
  if (criteria.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        No acceptance steps were recorded.
      </p>
    );
  }

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-20">Result</th>
          <th>Step</th>
          <th>Expected</th>
          <th>Page</th>
        </tr>
      </thead>
      <tbody>
        {criteria.map((item) => (
          <tr key={item.id}>
            <td>
              <span className={cn("text-[12px] font-medium capitalize", RESULT_INK[item.result])}>
                {item.result}
              </span>
            </td>
            <td className="font-mono text-[12px]">{item.step}</td>
            <td>
              <span className="text-[13px]">{item.expected}</span>
              {item.detail ? (
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {item.detail}
                </span>
              ) : null}
            </td>
            <td className="max-w-xs truncate font-mono text-[12px] text-muted-foreground">
              {item.pageUrl || "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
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
          <span className={cn("text-[12px] font-medium", SEVERITY_INK[finding.severity])}>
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
