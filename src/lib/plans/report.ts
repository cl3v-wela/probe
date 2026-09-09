import { APP_CREDIT, APP_NAME } from "../app";
import { fileDate, fileSlug, formatReportDate } from "../format";
import { EXPORT_META, type ExportFormat } from "../export/formats";
import { preparedBy } from "../operator";
import type { DesktopPlan } from "./types";

/** File name without extension; also used as the PDF title. */
export function planFileStem(plan: DesktopPlan) {
  return ["QA-Test-Plan", fileSlug(plan.appName), fileDate(plan.createdAt)]
    .filter(Boolean)
    .join("-");
}

export function planFileName(plan: DesktopPlan, format: ExportFormat) {
  return `${planFileStem(plan)}.${EXPORT_META[format].extension}`;
}

export function renderPlanExport(
  plan: DesktopPlan,
  format: ExportFormat,
  by?: string,
) {
  return format === "html" ? planToHtml(plan, by) : planToMarkdown(plan, by);
}

export function planToMarkdown(plan: DesktopPlan, by?: string) {
  const author = preparedBy(by);
  const lines = [
    "# Software Test Plan",
    "",
    `**${plan.appName}**`,
    "",
    "## 1. Document control",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| Plan ID | TP-${plan.id.slice(0, 8).toUpperCase()} |`,
    `| Application | ${escapeTable(plan.appName)} |`,
    `| Platform | ${plan.platform} |`,
    `| Product kind | ${plan.kind} |`,
    `| Date | ${formatReportDate(plan.createdAt)} |`,
    `| Cases | ${plan.cases.length} |`,
    `| Prepared by | ${author} |`,
    `| Tool | ${APP_NAME} ${APP_CREDIT} |`,
    "",
    "## 2. Scope",
    "",
    plan.summary || "No summary was recorded.",
    "",
    "### Features in scope",
    "",
    plan.features || "—",
    "",
    "## 3. Test cases",
    "",
  ];
  plan.cases.forEach((item, index) => {
    lines.push(`### TC-${String(index + 1).padStart(3, "0")} — ${item.title}`);
    lines.push("");
    lines.push(`- **Area:** ${item.area}`);
    lines.push(`- **Why:** ${item.why}`);
    lines.push("- **Steps:**");
    item.steps.forEach((step, stepIndex) => {
      lines.push(`  ${stepIndex + 1}. ${step}`);
    });
    lines.push(`- **Expected result:** ${item.expected}`);
    lines.push("");
  });
  lines.push("## 4. Sign-off");
  lines.push("");
  lines.push("| Role | Name | Date | Signature |");
  lines.push("| --- | --- | --- | --- |");
  lines.push(`| Prepared by | ${author} | ${formatReportDate(plan.createdAt)} | Automated draft |`);
  lines.push("| Reviewed by |  |  |  |");
  lines.push("| Approved by |  |  |  |");
  lines.push("");
  return lines.join("\n");
}

export function planToHtml(plan: DesktopPlan, by?: string) {
  const author = preparedBy(by);
  const cases = plan.cases
    .map(
      (item, index) => `<article class="case">
        <h3>TC-${String(index + 1).padStart(3, "0")} — ${esc(item.title)}</h3>
        <p><strong>Area:</strong> ${esc(item.area)}</p>
        <p><strong>Why:</strong> ${esc(item.why)}</p>
        <p><strong>Steps</strong></p>
        <ol>${item.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
        <p><strong>Expected result:</strong> ${esc(item.expected)}</p>
      </article>`,
    )
    .join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Software Test Plan — ${esc(plan.appName)}</title>
  <style>
    :root { color-scheme: light; }
    body { font: 12px/1.45 system-ui, sans-serif; color: #111; margin: 28px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    h2 { font-size: 14px; margin: 22px 0 8px; border-bottom: 1px solid #ccc; padding-bottom: 4px; }
    h3 { font-size: 13px; margin: 16px 0 6px; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; }
    th, td { border: 1px solid #ccc; padding: 5px 7px; text-align: left; vertical-align: top; }
    th { background: #f3f3f3; font-weight: 600; }
    .banner { color: #555; margin-bottom: 16px; }
    .case { page-break-inside: avoid; }
    .signoff td { height: 28px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <p class="banner">SOFTWARE TEST PLAN · ${esc(APP_NAME)} ${esc(APP_CREDIT)}</p>
  <h1>${esc(plan.appName)}</h1>
  <h2>1. Document control</h2>
  <table>
    <tr><th>Plan ID</th><td>TP-${esc(plan.id.slice(0, 8).toUpperCase())}</td></tr>
    <tr><th>Application</th><td>${esc(plan.appName)}</td></tr>
    <tr><th>Platform</th><td>${esc(plan.platform)}</td></tr>
    <tr><th>Product kind</th><td>${esc(plan.kind)}</td></tr>
    <tr><th>Date</th><td>${esc(formatReportDate(plan.createdAt))}</td></tr>
    <tr><th>Cases</th><td>${plan.cases.length}</td></tr>
    <tr><th>Prepared by</th><td>${esc(author)}</td></tr>
    <tr><th>Tool</th><td>${esc(`${APP_NAME} ${APP_CREDIT}`)}</td></tr>
  </table>
  <h2>2. Scope</h2>
  <p>${esc(plan.summary || "No summary was recorded.")}</p>
  <h3>Features in scope</h3>
  <p>${esc(plan.features || "—")}</p>
  <h2>3. Test cases</h2>
  ${cases || "<p>No cases were generated.</p>"}
  <h2>4. Sign-off</h2>
  <table class="signoff">
    <thead><tr><th>Role</th><th>Name</th><th>Date</th><th>Signature</th></tr></thead>
    <tbody>
      <tr><td>Prepared by</td><td>${esc(author)}</td><td>${esc(formatReportDate(plan.createdAt))}</td><td>Automated draft</td></tr>
      <tr><td>Reviewed by</td><td></td><td></td><td></td></tr>
      <tr><td>Approved by</td><td></td><td></td><td></td></tr>
    </tbody>
  </table>
</body>
</html>`;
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
