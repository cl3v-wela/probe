"use client";

import type { AuditDiff } from "@/lib/audit/diff";
import { diffSummary } from "@/lib/audit/diff";
import type { Finding, ReleaseCall } from "@/lib/audit/types";
import { releaseCopy } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useState } from "react";

const CALL_INK: Record<ReleaseCall, string> = {
  block: "text-red-600",
  caution: "text-amber-600",
  ship: "text-emerald-600",
};

const SEVERITY_INK: Record<Finding["severity"], string> = {
  critical: "text-red-600",
  high: "text-orange-600",
  medium: "text-amber-600",
  low: "text-muted-foreground",
  info: "text-sky-700",
};

export function CompareSummaryStrip({ diff }: { diff: AuditDiff }) {
  const delta = diff.scoreDelta;
  return (
    <div className="border-b border-[var(--rule)] px-3 py-2 text-[12px]">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {diff.scoreBefore !== null && diff.scoreAfter !== null ? (
          <span className="text-[13px] font-medium tabular-nums text-foreground">
            {diff.scoreBefore}
            <span className="text-muted-foreground"> → </span>
            {diff.scoreAfter}
            {delta !== null ? (
              <span
                className={cn(
                  "ml-1.5 font-semibold",
                  delta > 0 ? "text-emerald-600" : delta < 0 ? "text-red-600" : "text-muted-foreground",
                )}
              >
                ({delta > 0 ? "+" : ""}
                {delta})
              </span>
            ) : null}
          </span>
        ) : null}
        {diff.releaseBefore && diff.releaseAfter ? (
          <span className="text-muted-foreground">
            <span className={CALL_INK[diff.releaseBefore]}>
              {releaseCopy(diff.releaseBefore)}
            </span>
            {" → "}
            <span className={CALL_INK[diff.releaseAfter]}>
              {releaseCopy(diff.releaseAfter)}
            </span>
          </span>
        ) : null}
        <span className="text-muted-foreground">{diffSummary(diff)}</span>
      </div>
      {diff.compareNote ? (
        <p className="mt-1 text-amber-700">{diff.compareNote}</p>
      ) : null}
    </div>
  );
}

export function CompareView({ diff }: { diff: AuditDiff }) {
  const [showUnchanged, setShowUnchanged] = useState(false);
  const improved = diff.criteria.filter((item) => item.kind === "improved");
  const regressed = diff.criteria.filter((item) => item.kind === "regressed");

  if (
    !diff.findings.new.length &&
    !diff.findings.fixed.length &&
    !diff.findings.unchanged.length &&
    !improved.length &&
    !regressed.length
  ) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        Nothing to compare yet.
      </p>
    );
  }

  return (
    <div className="divide-y divide-[var(--rule)]">
      {improved.length || regressed.length ? (
        <section className="px-3 py-3">
          <h3 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
            Acceptance steps
          </h3>
          <ul className="mt-2 space-y-1.5">
            {improved.map((item) => (
              <li key={`up-${item.step}`} className="text-[13px] text-emerald-700">
                ✓ {item.step}{" "}
                <span className="text-muted-foreground">
                  ({item.before} → {item.after})
                </span>
              </li>
            ))}
            {regressed.map((item) => (
              <li key={`down-${item.step}`} className="text-[13px] text-red-600">
                ✗ {item.step}{" "}
                <span className="text-muted-foreground">
                  ({item.before} → {item.after})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <CompareFindingSection kind="fixed" title="Fixed" findings={diff.findings.fixed} />
      <CompareFindingSection kind="new" title="New" findings={diff.findings.new} />

      {diff.findings.unchanged.length ? (
        <section className="px-3 py-3">
          <button
            type="button"
            className="text-[13px] text-muted-foreground hover:text-foreground"
            onClick={() => setShowUnchanged((value) => !value)}
          >
            {showUnchanged ? "Hide" : "Show"} unchanged ({diff.findings.unchanged.length})
          </button>
          {showUnchanged ? (
            <ul className="mt-2 space-y-1.5">
              {diff.findings.unchanged.map((finding) => (
                <CompareFindingRow key={finding.id} kind="unchanged" finding={finding} />
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function CompareFindingSection({
  kind,
  title,
  findings,
}: {
  kind: "fixed" | "new";
  title: string;
  findings: Finding[];
}) {
  if (!findings.length) return null;
  const ink = kind === "fixed" ? "text-emerald-700" : "text-red-600";
  const mark = kind === "fixed" ? "✓" : "✗";
  return (
    <section className="px-3 py-3">
      <h3 className={cn("text-[13px] font-medium", ink)}>
        {mark} {title} ({findings.length})
      </h3>
      <ul className="mt-2 space-y-1.5">
        {findings.map((finding) => (
          <CompareFindingRow key={finding.id} kind={kind} finding={finding} />
        ))}
      </ul>
    </section>
  );
}

function CompareFindingRow({
  kind,
  finding,
}: {
  kind: "fixed" | "new" | "unchanged";
  finding: Finding;
}) {
  return (
    <li className="text-[13px] leading-5">
      <span className={cn("font-medium", SEVERITY_INK[finding.severity])}>
        {finding.severity}
      </span>
      <span className="text-muted-foreground"> · </span>
      <span className="font-medium">{finding.title}</span>
      {kind !== "fixed" ? (
        <span className="text-muted-foreground"> — {finding.description.split("\n")[0]}</span>
      ) : null}
      <span className="block truncate font-mono text-[12px] text-muted-foreground">
        {finding.pageUrl}
      </span>
    </li>
  );
}
