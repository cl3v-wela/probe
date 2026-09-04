import type { Audit } from "./types";
import { releaseCopy } from "../format";

export function auditToMarkdown(audit: Audit) {
  const lines: string[] = [];
  lines.push(`# Probe report — ${audit.label}`);
  lines.push("");
  lines.push(`- Target: ${audit.targetUrl}`);
  lines.push(`- Date: ${audit.createdAt}`);
  lines.push(`- Score: ${audit.score ?? "—"}/100`);
  lines.push(`- Call: ${releaseCopy(audit.releaseCall)}`);
  lines.push(`- Pages: ${audit.pages.length}`);
  lines.push("");
  if (audit.script) {
    lines.push("## Steps");
    lines.push("");
    lines.push("```");
    lines.push(audit.script);
    lines.push("```");
    lines.push("");
  }
  if (audit.summary) {
    lines.push("## Summary");
    lines.push("");
    lines.push(audit.summary);
    lines.push("");
  }
  lines.push("## Findings");
  lines.push("");
  if (audit.findings.length === 0) {
    lines.push("No findings.");
  }
  for (const finding of audit.findings) {
    lines.push(`### [${finding.severity}] ${finding.title}`);
    lines.push("");
    lines.push(finding.description);
    lines.push("");
    lines.push(`- Page: ${finding.pageUrl}`);
    if (finding.selector) lines.push(`- Selector: \`${finding.selector}\``);
    if (finding.evidence) lines.push(`- Evidence: ${finding.evidence}`);
    lines.push("- Reproduction:");
    for (const step of finding.reproduction) lines.push(`  1. ${step}`);
    lines.push(`- Fix: ${finding.suggestedFix}`);
    lines.push("");
  }
  lines.push("## Tests to keep");
  lines.push("");
  for (const test of audit.tests) {
    lines.push(`### ${test.title}`);
    lines.push("");
    for (const step of test.steps) lines.push(`1. ${step}`);
    lines.push(`- Expected: ${test.expected}`);
    lines.push("");
  }
  return lines.join("\n");
}
