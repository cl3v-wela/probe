import type {
  AcceptanceCriterion,
  Audit,
  CriterionResult,
  Finding,
} from "./types";
import { APP_CREDIT, APP_NAME } from "../app";
import { preparedBy } from "../operator";
import {
  fileDate,
  fileSlug,
  formatDuration,
  formatReportDate,
  formatShotTime,
  releaseCopy,
} from "../format";
import { EXPORT_META, type ExportFormat, type ExportScope } from "../export/formats";

/** File name without extension; also used as the PDF title. */
export function auditFileStem(audit: Audit, scope: ExportScope = "full") {
  const prefix = scope === "acceptance" ? "QA-Acceptance" : "QA-Report";
  return [prefix, fileSlug(audit.label), fileDate(audit.createdAt)]
    .filter(Boolean)
    .join("-");
}

export function auditFileName(
  audit: Audit,
  format: ExportFormat,
  scope: ExportScope = "full",
) {
  return `${auditFileStem(audit, scope)}.${EXPORT_META[format].extension}`;
}

export function screenshotFilenames(audit: Audit) {
  const names = new Set<string>();
  for (const page of audit.pages) {
    if (page.screenshotDesktop) names.add(page.screenshotDesktop);
    if (page.screenshotMobile) names.add(page.screenshotMobile);
  }
  for (const item of audit.criteria ?? []) {
    if (item.screenshot) names.add(item.screenshot);
  }
  return [...names];
}

export async function collectAuditImages(
  audit: Audit,
  read: (filename: string) => Promise<string | null>,
) {
  const images: Record<string, string> = {};
  await Promise.all(
    screenshotFilenames(audit).map(async (name) => {
      const uri = await read(name);
      if (uri) images[name] = uri;
    }),
  );
  return images;
}

export function renderAuditExport(
  audit: Audit,
  format: ExportFormat,
  images: Record<string, string> = {},
  scope: ExportScope = "full",
  by?: string,
) {
  return format === "html"
    ? auditToHtml(audit, images, scope, by)
    : auditToMarkdown(audit, scope, by);
}

export function auditToMarkdown(
  audit: Audit,
  scope: ExportScope = "full",
  by?: string,
) {
  const report = buildReport(audit, by);
  const lines: string[] = [];
  if (scope === "acceptance") {
    return acceptanceMarkdown(report);
  }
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
    lines.push("");
    lines.push("_Viewport shot for each step is in the HTML and PDF exports._");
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
  lines.push(`| Prepared by | ${report.author} | ` + report.executed + " | Automated run |");
  lines.push("| Reviewed by |  |  |  |");
  lines.push("| Approved by |  |  |  |");
  lines.push("");
  return lines.join("\n");
}

export function auditToHtml(
  audit: Audit,
  images: Record<string, string> = {},
  scope: ExportScope = "full",
  by?: string,
) {
  const report = buildReport(audit, by);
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
        <p><strong>Totals:</strong> ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped of ${report.criteria.length}.</p>
        ${stepFigures(report.criteria, images)}`;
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
        </table>
        ${pageFigures(report.pages, images)}`;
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

  if (scope === "acceptance") {
    return acceptanceHtml(report, criteria, script, pages);
  }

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
    .timeline { list-style: none; margin: 12px 0 0; padding: 0; }
    .tl-item { display: flex; gap: 10px; }
    .tl-rail { display: flex; flex-direction: column; align-items: center; width: 12px; }
    .tl-dot { width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: #999; }
    .tl-dot.pass { background: #0a7a32; }
    .tl-dot.fail { background: #b42318; }
    .tl-item:not(:last-child) .tl-rail::after { content: ""; flex: 1; width: 1px; background: #ccc; }
    .tl-body { min-width: 0; flex: 1; margin-bottom: 14px; page-break-inside: avoid; }
    .tl-body img { display: block; width: 100%; height: auto; margin-top: 6px; border: 1px solid #ccc; background: #f6f6f6; }
    .muted { color: #667085; }
    .page-shot { page-break-inside: avoid; margin: 16px 0 20px; }
    .page-shot figcaption { margin-bottom: 8px; }
    .shot-label { color: #555; font-size: 11px; margin: 0 0 4px; }
    .shots { display: flex; gap: 10px; align-items: flex-start; }
    .shots > div { min-width: 0; }
    .shots .desktop { flex: 1 1 70%; }
    .shots .mobile { flex: 0 0 26%; }
    .shots img { display: block; width: 100%; height: auto; border: 1px solid #ccc; background: #f6f6f6; }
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
      <tr><td>Prepared by</td><td>${esc(report.author)}</td><td>${esc(report.executed)}</td><td>Automated run</td></tr>
      <tr><td>Reviewed by</td><td></td><td></td><td></td></tr>
      <tr><td>Approved by</td><td></td><td></td><td></td></tr>
    </tbody>
  </table>
</body>
</html>`;
}

function buildReport(audit: Audit, by?: string) {
  const criteria = (audit.criteria ?? []).map((item, index) => ({
    index: index + 1,
    step: item.step,
    expected: item.expected,
    result: resultLabel(item.result),
    remarks: remarksFor(item),
    page: item.pageUrl ?? "",
    screenshot: item.screenshot ?? "",
    at: item.screenshotAt ?? "",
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
    author: preparedBy(by),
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
      { label: "Executed by", value: preparedBy(by) },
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
      desktop: page.screenshotDesktop,
      mobile: page.screenshotMobile,
    })),
    tests: audit.tests.map((test) => ({
      area: test.area,
      title: test.title,
      steps: test.steps,
      expected: test.expected,
    })),
  };
}

function pageFigures(
  pages: {
    url: string;
    title: string;
    desktop: string | null;
    mobile: string | null;
  }[],
  images: Record<string, string>,
) {
  return pages
    .map((page) => {
      const desktop = page.desktop ? images[page.desktop] : "";
      const mobile = page.mobile ? images[page.mobile] : "";
      if (!desktop && !mobile) return "";
      return `<figure class="page-shot">
        <figcaption><strong>${esc(page.title)}</strong><br /><span class="mono">${esc(page.url)}</span></figcaption>
        <div class="shots">
          ${desktop ? `<div class="desktop"><p class="shot-label">Desktop</p><img src="${desktop}" alt="" /></div>` : ""}
          ${mobile ? `<div class="mobile"><p class="shot-label">Mobile</p><img src="${mobile}" alt="" /></div>` : ""}
        </div>
      </figure>`;
    })
    .join("");
}

function stepFigures(
  criteria: {
    index: number;
    step: string;
    result: string;
    screenshot: string;
    at: string;
  }[],
  images: Record<string, string>,
) {
  const items = criteria
    .map((item) => {
      const src = item.screenshot ? images[item.screenshot] : "";
      const when = item.at ? esc(formatShotTime(item.at)) : "";
      return `<li class="tl-item">
        <div class="tl-rail"><span class="tl-dot ${item.result.toLowerCase()}"></span></div>
        <div class="tl-body">
          <p><strong>${item.index}. ${esc(item.step)}</strong> · <span class="${item.result.toLowerCase()}">${esc(item.result)}</span>${when ? ` · ${when}` : ""}</p>
          ${src ? `<img src="${src}" alt="" />` : "<p class='muted'>No shot</p>"}
        </div>
      </li>`;
    })
    .join("");
  return items ? `<ol class="timeline">${items}</ol>` : "";
}

function acceptanceMarkdown(report: ReturnType<typeof buildReport>) {
  const lines: string[] = [];
  const url = report.control.find((row) => row.label === "Target URL")?.value ?? "";
  const duration = report.control.find((row) => row.label === "Duration")?.value ?? "";
  lines.push(`# Acceptance`);
  lines.push("");
  lines.push(`**${report.title}**`);
  lines.push("");
  lines.push(
    `${report.passed}/${report.criteria.length || "—"} steps passed · ${report.recommendation}`,
  );
  lines.push("");
  lines.push(`- **URL:** ${url}`);
  lines.push(`- **Run:** ${report.status}`);
  lines.push(`- **Date:** ${report.executed}`);
  if (duration) lines.push(`- **Duration:** ${duration}`);
  lines.push(`- **Prepared by:** ${report.author}`);
  if (report.script) {
    lines.push("");
    lines.push("## Script");
    lines.push("");
    lines.push("```");
    lines.push(report.script);
    lines.push("```");
  }
  lines.push("");
  lines.push("## Acceptance");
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
    lines.push("");
    lines.push("_Viewport shot for each step is in the HTML and PDF exports._");
  }
  lines.push("");
  lines.push("## Pages");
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
    lines.push("");
    lines.push("_Desktop and mobile shots are in the HTML and PDF exports._");
  }
  lines.push("");
  lines.push("## Sign-off");
  lines.push("");
  lines.push("| Role | Name | Date | Signature |");
  lines.push("| --- | --- | --- | --- |");
  lines.push(`| Prepared by | ${report.author} | ${report.executed} | Automated run |`);
  lines.push("| Reviewed by |  |  |  |");
  lines.push("| Approved by |  |  |  |");
  lines.push("");
  return lines.join("\n");
}

function acceptanceHtml(
  report: ReturnType<typeof buildReport>,
  criteria: string,
  script: string,
  pages: string,
) {
  const url = report.control.find((row) => row.label === "Target URL")?.value ?? "";
  const duration = report.control.find((row) => row.label === "Duration")?.value ?? "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Acceptance — ${esc(report.title)}</title>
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
    .timeline { list-style: none; margin: 12px 0 0; padding: 0; }
    .tl-item { display: flex; gap: 10px; }
    .tl-rail { display: flex; flex-direction: column; align-items: center; width: 12px; }
    .tl-dot { width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: #999; }
    .tl-dot.pass { background: #0a7a32; }
    .tl-dot.fail { background: #b42318; }
    .tl-item:not(:last-child) .tl-rail::after { content: ""; flex: 1; width: 1px; background: #ccc; }
    .tl-body { min-width: 0; flex: 1; margin-bottom: 14px; page-break-inside: avoid; }
    .tl-body img { display: block; width: 100%; height: auto; margin-top: 6px; border: 1px solid #ccc; background: #f6f6f6; }
    .muted { color: #667085; }
    .page-shot { page-break-inside: avoid; margin: 16px 0 20px; }
    .page-shot figcaption { margin-bottom: 8px; }
    .shot-label { color: #555; font-size: 11px; margin: 0 0 4px; }
    .shots { display: flex; gap: 10px; align-items: flex-start; }
    .shots > div { min-width: 0; }
    .shots .desktop { flex: 1 1 70%; }
    .shots .mobile { flex: 0 0 26%; }
    .shots img { display: block; width: 100%; height: auto; border: 1px solid #ccc; background: #f6f6f6; }
    .signoff td { height: 28px; }
    @media print { body { margin: 16px; } a { color: inherit; text-decoration: none; } }
  </style>
</head>
<body>
  <p class="banner">ACCEPTANCE · ${esc(APP_NAME)} ${esc(APP_CREDIT)}</p>
  <h1>${esc(report.title)}</h1>
  <p class="verdict">${report.criteria.length ? `${report.passed}/${report.criteria.length} steps passed · ${esc(report.recommendation)}` : esc(report.recommendation)}</p>
  <p>${esc(report.executed)} · ${esc(report.status)}${duration ? ` · ${esc(duration)}` : ""} · ${esc(report.author)}</p>
  <p class="mono">${esc(url)}</p>
  ${script}
  <h2>Acceptance</h2>
  ${criteria}
  <h2>Pages</h2>
  ${pages}
  <h2>Sign-off</h2>
  <table class="signoff">
    <thead><tr><th>Role</th><th>Name</th><th>Date</th><th>Signature</th></tr></thead>
    <tbody>
      <tr><td>Prepared by</td><td>${esc(report.author)}</td><td>${esc(report.executed)}</td><td>Automated run</td></tr>
      <tr><td>Reviewed by</td><td></td><td></td><td></td></tr>
      <tr><td>Approved by</td><td></td><td></td><td></td></tr>
    </tbody>
  </table>
</body>
</html>`;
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
