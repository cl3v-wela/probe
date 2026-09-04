import type {
  AcceptanceCriterion,
  Audit,
  CriterionResult,
  Finding,
} from "./types";
import { APP_BYLINE, APP_CREDIT, APP_NAME } from "../app";
import {
  fileSlug,
  formatDuration,
  formatReportDate,
  releaseCopy,
} from "../format";
import { EXPORT_META, type ExportFormat } from "../export/formats";

export function auditFileName(audit: Audit, format: ExportFormat) {
  return `QA-Report-${fileSlug(audit.label)}.${EXPORT_META[format].extension}`;
}

export function renderAuditExport(audit: Audit, format: ExportFormat) {
  return format === "html" ? auditToHtml(audit) : auditToMarkdown(audit);
}

export function auditToMarkdown(audit: Audit) {
  const report = buildReport(audit);
  const lines: string[] = [];
  lines.push(`# Software Test Report`);
  lines.push("");
  lines.push(`**${report.title}**`);
  lines.push("");
  lines.push("## 1. Document control");
  lines.push("");
  lines.push(`| Field | Value |`);
  lines.push(`| --- | --- |`);
  for (const row of report.control) {
    lines.push(`| ${row.label} | ${escapeTable(row.value)} |`);
  }
  lines.push("");
  lines.push("## 2. Executive summary");
  lines.push("");
  lines.push(report.headline);
  lines.push("");
  lines.push(report.inventory);
  if (report.urgent) {
    lines.push("");
    lines.push(report.urgent);
  }
  if (report.next) {
    lines.push("");
    lines.push(report.next);
  }
  lines.push("");
  lines.push("## 3. Test environment");
  lines.push("");
  for (const row of report.environment) {
    lines.push(`- **${row.label}:** ${row.value}`);
  }
  if (report.script) {
    lines.push("");
    lines.push("### Script under test");
    lines.push("");
    lines.push("```");
    lines.push(report.script);
    lines.push("```");
  }
  lines.push("");
  lines.push("## 4. Test execution results");
  lines.push("");
  if (report.criteria.length === 0) {
    lines.push(report.unscripted);
  } else {
    lines.push(`| # | Step | Expected | Result | Remarks | Page |`);
    lines.push(`| --- | --- | --- | --- | --- | --- |`);
    for (const item of report.criteria) {
      lines.push(
        `| ${item.index} | ${escapeTable(item.step)} | ${escapeTable(item.expected)} | ${item.result} | ${escapeTable(item.remarks || "—")} | ${escapeTable(item.page || "—")} |`,
      );
    }
    lines.push("");
    lines.push(
      `**Totals:** ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped of ${report.criteria.length}.`,
    );
  }
  lines.push("");
  lines.push("## 5. Defects");
  lines.push("");
  if (report.findings.length === 0) {
    lines.push("No defects were recorded.");
  } else {
    lines.push(`| ID | Severity | Title | Category | Page |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const finding of report.findings) {
      lines.push(
        `| ${finding.id} | ${finding.severity} | ${escapeTable(finding.title)} | ${finding.category} | ${escapeTable(finding.page)} |`,
      );
    }
    lines.push("");
    for (const finding of report.findings) {
      lines.push(`### ${finding.id} — ${finding.title}`);
      lines.push("");
      lines.push(`- **Severity:** ${finding.severity}`);
      lines.push(`- **Category:** ${finding.category}`);
      lines.push(`- **Page:** ${finding.page}`);
      lines.push(`- **Description:** ${finding.description}`);
      if (finding.selector) lines.push(`- **Locator:** \`${finding.selector}\``);
      if (finding.evidence) lines.push(`- **Actual / evidence:** ${finding.evidence}`);
      lines.push("- **Steps to reproduce:**");
      for (const step of finding.reproduction) lines.push(`  1. ${step}`);
      lines.push(`- **Suggested fix:** ${finding.fix}`);
      if (finding.testCase) lines.push(`- **Regression check:** ${finding.testCase}`);
      lines.push("");
    }
  }
  lines.push("## 6. Coverage");
  lines.push("");
  if (report.pages.length === 0) {
    lines.push("No pages were recorded.");
  } else {
    lines.push(`| Page | Title | HTTP | Load | Console errors |`);
    lines.push(`| --- | --- | --- | --- | --- |`);
    for (const page of report.pages) {
      lines.push(
        `| ${escapeTable(page.url)} | ${escapeTable(page.title)} | ${page.status} | ${page.load} | ${page.console} |`,
      );
    }
  }
  lines.push("");
  lines.push("## 7. Tests to retain");
  lines.push("");
  if (report.tests.length === 0) {
    lines.push("No follow-up tests were generated.");
  }
  for (const test of report.tests) {
    lines.push(`### ${test.area}: ${test.title}`);
    lines.push("");
    for (const step of test.steps) lines.push(`1. ${step}`);
    lines.push(`- **Expected:** ${test.expected}`);
    lines.push("");
  }
  lines.push("## 8. Sign-off");
  lines.push("");
  lines.push("| Role | Name | Date | Signature |");
  lines.push("| --- | --- | --- | --- |");
  lines.push(`| Prepared by | ${APP_BYLINE} | ` + report.executed + " | Automated run |");
  lines.push("| Reviewed by |  |  |  |");
  lines.push("| Approved by |  |  |  |");
  lines.push("");
  return lines.join("\n");
}

export function auditToHtml(audit: Audit) {
  const report = buildReport(audit);
  const control = report.control
    .map(
      (row) =>
        `<tr><th>${esc(row.label)}</th><td>${esc(row.value)}</td></tr>`,
    )
    .join("");
  const environment = report.environment
    .map((row) => `<li><strong>${esc(row.label)}:</strong> ${esc(row.value)}</li>`)
    .join("");
  const criteria =
    report.criteria.length === 0
      ? `<p>${esc(report.unscripted)}</p>`
      : `<table>
          <thead><tr><th>#</th><th>Step</th><th>Expected</th><th>Result</th><th>Remarks</th><th>Page</th></tr></thead>
          <tbody>
            ${report.criteria
              .map(
                (item) => `<tr>
                  <td>${item.index}</td>
                  <td>${esc(item.step)}</td>
                  <td>${esc(item.expected)}</td>
                  <td class="${item.result.toLowerCase()}">${esc(item.result)}</td>
                  <td>${esc(item.remarks || "—")}</td>
                  <td class="mono">${esc(item.page || "—")}</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
        <p><strong>Totals:</strong> ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped of ${report.criteria.length}.</p>`;
  const defectIndex =
    report.findings.length === 0
      ? "<p>No defects were recorded.</p>"
      : `<table>
          <thead><tr><th>ID</th><th>Severity</th><th>Title</th><th>Category</th><th>Page</th></tr></thead>
          <tbody>
            ${report.findings
              .map(
                (finding) => `<tr>
                  <td>${esc(finding.id)}</td>
                  <td class="${finding.severity}">${esc(finding.severity)}</td>
                  <td>${esc(finding.title)}</td>
                  <td>${esc(finding.category)}</td>
                  <td class="mono">${esc(finding.page)}</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>`;
  const defectDetails = report.findings
    .map(
      (finding) => `<article class="defect">
        <h3>${esc(finding.id)} — ${esc(finding.title)}</h3>
        <p><strong>Severity:</strong> ${esc(finding.severity)} · <strong>Category:</strong> ${esc(finding.category)}</p>
        <p><strong>Page:</strong> <span class="mono">${esc(finding.page)}</span></p>
        <p>${esc(finding.description)}</p>
        ${finding.selector ? `<p><strong>Locator:</strong> <code>${esc(finding.selector)}</code></p>` : ""}
        ${finding.evidence ? `<p><strong>Actual / evidence:</strong> ${esc(finding.evidence)}</p>` : ""}
        <p><strong>Steps to reproduce</strong></p>
        <ol>${finding.reproduction.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
        <p><strong>Suggested fix:</strong> ${esc(finding.fix)}</p>
        ${finding.testCase ? `<p><strong>Regression check:</strong> ${esc(finding.testCase)}</p>` : ""}
      </article>`,
    )
    .join("");
  const pages =
    report.pages.length === 0
      ? "<p>No pages were recorded.</p>"
      : `<table>
          <thead><tr><th>Page</th><th>Title</th><th>HTTP</th><th>Load</th><th>Console</th></tr></thead>
          <tbody>
            ${report.pages
              .map(
                (page) => `<tr>
                  <td class="mono">${esc(page.url)}</td>
                  <td>${esc(page.title)}</td>
                  <td>${esc(page.status)}</td>
                  <td>${esc(page.load)}</td>
                  <td>${page.console}</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>`;
  const tests =
    report.tests.length === 0
      ? "<p>No follow-up tests were generated.</p>"
      : report.tests
          .map(
            (test) => `<article>
              <h3>${esc(test.area)}: ${esc(test.title)}</h3>
              <ol>${test.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
              <p><strong>Expected:</strong> ${esc(test.expected)}</p>
            </article>`,
          )
          .join("");
  const script = report.script
    ? `<h3>Script under test</h3><pre>${esc(report.script)}</pre>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Software Test Report — ${esc(report.title)}</title>
  <style>
    :root { color-scheme: light; }
    body { font: 12px/1.45 system-ui, sans-serif; color: #111; margin: 28px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 14px; margin: 22px 0 8px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
    h3 { font-size: 13px; margin: 16px 0 6px; }
    p, li { font-size: 12px; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; }
    th, td { border: 1px solid #ccc; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #f3f3f3; font-weight: 600; }
    .banner { color: #555; margin-bottom: 16px; }
    .verdict { font-size: 14px; font-weight: 650; margin: 0 0 8px; }
    .mono, code, pre { font-family: ui-monospace, Consolas, monospace; font-size: 11px; }
    pre { background: #f6f6f6; padding: 8px; overflow: auto; }
    .pass { color: #0a7a32; font-weight: 650; }
    .fail { color: #b42318; font-weight: 650; }
    .skipped, .pending, .running { color: #667085; }
    .critical { color: #b42318; font-weight: 650; }
    .high { color: #c4320a; font-weight: 650; }
    .medium { color: #b54708; }
    .low, .info { color: #667085; }
    .defect { page-break-inside: avoid; margin-bottom: 14px; }
    .signoff td { height: 28px; }
    @media print { body { margin: 16px; } a { color: inherit; text-decoration: none; } }
  </style>
</head>
<body>
  <p class="banner">SOFTWARE TEST REPORT · ${esc(APP_NAME)} ${esc(APP_CREDIT)}</p>
  <h1>${esc(report.title)}</h1>
  <p class="verdict">${esc(report.recommendation)}</p>
  <h2>1. Document control</h2>
  <table>${control}</table>
  <h2>2. Executive summary</h2>
  <p>${esc(report.headline)}</p>
  <p>${esc(report.inventory)}</p>
  ${report.urgent ? `<p>${esc(report.urgent)}</p>` : ""}
  ${report.next ? `<p>${esc(report.next)}</p>` : ""}
  <h2>3. Test environment</h2>
  <ul>${environment}</ul>
  ${script}
  <h2>4. Test execution results</h2>
  ${criteria}
  <h2>5. Defects</h2>
  ${defectIndex}
  ${defectDetails}
  <h2>6. Coverage</h2>
  ${pages}
  <h2>7. Tests to retain</h2>
  ${tests}
  <h2>8. Sign-off</h2>
  <table class="signoff">
    <thead><tr><th>Role</th><th>Name</th><th>Date</th><th>Signature</th></tr></thead>
    <tbody>
      <tr><td>Prepared by</td><td>${esc(APP_BYLINE)}</td><td>${esc(report.executed)}</td><td>Automated run</td></tr>
      <tr><td>Reviewed by</td><td></td><td></td><td></td></tr>
      <tr><td>Approved by</td><td></td><td></td><td></td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

function buildReport(audit: Audit) {
  const criteria = (audit.criteria ?? []).map((item, index) => ({
    index: index + 1,
    step: item.step,
    expected: item.expected,
    result: resultLabel(item.result),
    remarks: remarksFor(item),
    page: item.pageUrl ?? "",
  }));
  const passed = criteria.filter((item) => item.result === "PASS").length;
  const failed = criteria.filter((item) => item.result === "FAIL").length;
  const skipped = criteria.filter((item) => item.result === "SKIP").length;
  const findings = audit.findings.map((finding, index) => serializeFinding(finding, index));
  const counts = {
    critical: audit.findings.filter((item) => item.severity === "critical").length,
    high: audit.findings.filter((item) => item.severity === "high").length,
    medium: audit.findings.filter((item) => item.severity === "medium").length,
    low: audit.findings.filter((item) => item.severity === "low").length,
  };
  const bits = summaryBits(audit.summary);
  const host = safeHost(audit.targetUrl);
  return {
    document: "Software Test Report",
    reportId: `QA-${audit.id.slice(0, 8).toUpperCase()}`,
    title: audit.label,
    recommendation: releaseCopy(audit.releaseCall),
    status: statusLabel(audit.status),
    executed: formatReportDate(audit.createdAt),
    headline: bits.headline || defaultHeadline(audit, host, passed, criteria.length),
    inventory:
      bits.inventory ||
      `Acceptance: ${passed} passed, ${failed} failed, ${skipped} skipped. Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low.`,
    urgent: bits.urgent,
    next: bits.next,
    control: [
      { label: "Report ID", value: `QA-${audit.id.slice(0, 8).toUpperCase()}` },
      { label: "Application", value: audit.label },
      { label: "Target URL", value: audit.targetUrl },
      { label: "Date of execution", value: formatReportDate(audit.createdAt) },
      { label: "Duration", value: formatDuration(audit.durationMs) },
      { label: "Executed by", value: APP_BYLINE },
      { label: "Tool", value: `${APP_NAME} ${APP_CREDIT}` },
      { label: "Run status", value: statusLabel(audit.status) },
      { label: "Recommendation", value: releaseCopy(audit.releaseCall) },
      {
        label: "Score",
        value: criteria.length
          ? `${passed}/${criteria.length} steps passed`
          : `${audit.score ?? "—"}/100`,
      },
    ],
    environment: [
      { label: "Host", value: host },
      { label: "Browser", value: audit.headed ? "Chromium (visible)" : "Chromium" },
      { label: "Pages inspected", value: String(audit.pages.length) },
      { label: "Interactive probes", value: audit.interact ? "Yes" : "No" },
    ],
    script: audit.script ?? "",
    unscripted: "No scripted acceptance steps. This run was a page inspection.",
    criteria,
    passed,
    failed,
    skipped,
    findings,
    pages: audit.pages.map((page) => ({
      url: page.url,
      title: page.title || "Untitled",
      status: page.status == null ? "—" : String(page.status),
      load: `${page.loadMs}ms`,
      console: page.consoleErrors.length,
    })),
    tests: audit.tests.map((test) => ({
      area: test.area,
      title: test.title,
      steps: test.steps,
      expected: test.expected,
    })),
  };
}

function serializeFinding(finding: Finding, index: number) {
  return {
    id: `DEF-${String(index + 1).padStart(3, "0")}`,
    severity: finding.severity,
    category: finding.category,
    title: finding.title,
    description: finding.description,
    page: finding.pageUrl,
    selector: finding.selector ?? "",
    evidence: finding.evidence ?? "",
    reproduction: finding.reproduction,
    fix: finding.suggestedFix,
    testCase: finding.testCase,
  };
}

function remarksFor(item: AcceptanceCriterion) {
  if (item.detail) return item.detail;
  if (item.result === "pass") return "As expected";
  if (item.result === "skipped") return "Blocked by an earlier step";
  return "";
}

function resultLabel(result: CriterionResult) {
  if (result === "pass") return "PASS";
  if (result === "fail") return "FAIL";
  if (result === "skipped") return "SKIP";
  return result.toUpperCase();
}

function statusLabel(status: Audit["status"]) {
  if (status === "completed") return "Completed";
  if (status === "stopped") return "Stopped — partial results";
  if (status === "failed") return "Failed to finish";
  return status;
}

function summaryBits(summary?: string) {
  const parts = (summary ?? "").split(/\n\n/).map((part) => part.trim()).filter(Boolean);
  return {
    headline: parts[0] ?? "",
    inventory: parts[1] ?? "",
    urgent: parts[2] ?? "",
    next: parts[3] ?? "",
  };
}

function defaultHeadline(audit: Audit, host: string, passed: number, total: number) {
  if (total) return `${passed}/${total} steps passed on ${host}.`;
  return `${host} scored ${audit.score ?? "—"}/100.`;
}

function safeHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function escapeTable(value: string) {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function esc(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
