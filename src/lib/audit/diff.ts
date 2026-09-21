import type {
  AcceptanceCriterion,
  Audit,
  CriterionResult,
  Finding,
  ReleaseCall,
} from "./types";
import { auditRunKeyInput, runKeyOf } from "./run-key";

export type FindingDiffKind = "new" | "fixed" | "unchanged";

export type FindingDiff = {
  kind: FindingDiffKind;
  finding: Finding;
  /** Present for fixed/unchanged — the matching finding in the other run. */
  match?: Finding;
};

export type CriterionDiffKind = "improved" | "regressed" | "unchanged";

export type CriterionDiff = {
  kind: CriterionDiffKind;
  step: string;
  before: CriterionResult;
  after: CriterionResult;
};

export type AuditDiff = {
  /** False when target or script changed between runs. */
  comparable: boolean;
  compareNote?: string;
  scoreBefore: number | null;
  scoreAfter: number | null;
  scoreDelta: number | null;
  releaseBefore: ReleaseCall | null;
  releaseAfter: ReleaseCall | null;
  findings: {
    new: Finding[];
    fixed: Finding[];
    unchanged: Finding[];
  };
  criteria: CriterionDiff[];
};

export function findingFingerprint(finding: Finding): string {
  const selector = finding.selector ?? "";
  const detail = finding.description.split("\n")[0]?.trim() ?? "";
  return [
    finding.category,
    finding.title,
    finding.pageUrl,
    selector,
    detail,
  ].join("|");
}

export function criterionStepKey(item: AcceptanceCriterion): string {
  return item.step.trim();
}

function scoreOf(audit: Audit): number | null {
  if (typeof audit.score === "number") return audit.score;
  const criteria = audit.criteria ?? [];
  if (!criteria.length) return null;
  const counted = criteria.filter(
    (item) => item.result !== "pending" && item.result !== "running",
  );
  const passed = counted.filter((item) => item.result === "pass").length;
  return Math.round((passed / Math.max(counted.length, 1)) * 100);
}

function resultRank(result: CriterionResult): number {
  switch (result) {
    case "pass":
      return 3;
    case "fail":
      return 1;
    case "skipped":
      return 2;
    default:
      return 0;
  }
}

function diffCriteria(
  before: AcceptanceCriterion[],
  after: AcceptanceCriterion[],
): CriterionDiff[] {
  const beforeByStep = new Map(before.map((item) => [criterionStepKey(item), item]));
  const diffs: CriterionDiff[] = [];
  for (const item of after) {
    const key = criterionStepKey(item);
    const prev = beforeByStep.get(key);
    if (!prev) continue;
    if (prev.result === item.result) {
      diffs.push({
        kind: "unchanged",
        step: key,
        before: prev.result,
        after: item.result,
      });
      continue;
    }
    const improved = resultRank(item.result) > resultRank(prev.result);
    diffs.push({
      kind: improved ? "improved" : "regressed",
      step: key,
      before: prev.result,
      after: item.result,
    });
  }
  return diffs;
}

function diffFindings(before: Finding[], after: Finding[]) {
  const beforeByKey = new Map<string, Finding>();
  for (const finding of before) {
    beforeByKey.set(findingFingerprint(finding), finding);
  }
  const afterByKey = new Map<string, Finding>();
  for (const finding of after) {
    afterByKey.set(findingFingerprint(finding), finding);
  }

  const unchanged: Finding[] = [];
  const fixed: Finding[] = [];
  const newOnes: Finding[] = [];

  for (const [key, finding] of afterByKey) {
    if (beforeByKey.has(key)) unchanged.push(finding);
    else newOnes.push(finding);
  }
  for (const [key, finding] of beforeByKey) {
    if (!afterByKey.has(key)) fixed.push(finding);
  }

  return { new: newOnes, fixed, unchanged };
}

/** Compare `current` against an earlier `baseline` inspection. */
export function diffAudits(baseline: Audit, current: Audit): AuditDiff {
  const sameRunKey = runKeyOf(baseline) === runKeyOf(current);
  const sameInput =
    auditRunKeyInput(baseline) === auditRunKeyInput(current);
  const comparable = sameRunKey || sameInput;

  const scoreBefore = scoreOf(baseline);
  const scoreAfter = scoreOf(current);
  const scoreDelta =
    scoreBefore !== null && scoreAfter !== null ? scoreAfter - scoreBefore : null;

  const findings = diffFindings(baseline.findings, current.findings);
  const criteria = diffCriteria(baseline.criteria ?? [], current.criteria ?? []);

  return {
    comparable,
    compareNote: comparable
      ? undefined
      : "Target or script changed — comparison is approximate.",
    scoreBefore,
    scoreAfter,
    scoreDelta,
    releaseBefore: baseline.releaseCall ?? null,
    releaseAfter: current.releaseCall ?? null,
    findings,
    criteria,
  };
}

export function diffSummary(diff: AuditDiff): string {
  const parts: string[] = [];
  if (diff.findings.fixed.length) parts.push(`${diff.findings.fixed.length} fixed`);
  if (diff.findings.new.length) parts.push(`${diff.findings.new.length} new`);
  if (diff.findings.unchanged.length) {
    parts.push(`${diff.findings.unchanged.length} unchanged`);
  }
  if (!parts.length) return "No findings to compare";
  return parts.join(" · ");
}
