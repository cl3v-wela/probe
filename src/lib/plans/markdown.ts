import type { DesktopPlan } from "./types";

export function planToMarkdown(plan: DesktopPlan) {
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
