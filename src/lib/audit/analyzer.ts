import type {
  AcceptanceCriterion,
  Audit,
  Finding,
  GeneratedTest,
  ReleaseCall,
  Severity,
} from "./types";

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function analyzeAudit(audit: Audit): Pick<
  Audit,
  "score" | "releaseCall" | "summary" | "tests" | "findings"
> {
  const findings = [...audit.findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  const counts = countBySeverity(findings);
  const criteria = audit.criteria ?? [];
  const score = criteria.length
    ? scoreFromCriteria(criteria)
    : scoreFrom(counts, audit.pages);
  const releaseCall = criteria.length
    ? callFromCriteria(criteria, counts)
    : callFrom(counts, score);
  const summary = writeSummary(audit, findings, counts, score, releaseCall);
  const tests = buildTests(audit, findings);
  return { score, releaseCall, summary, tests, findings };
}

function countBySeverity(findings: Finding[]) {
  return {
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
    info: findings.filter((f) => f.severity === "info").length,
  };
}

function scoreFrom(
  counts: ReturnType<typeof countBySeverity>,
  pages: Audit["pages"],
) {
  let score = 100;
  score -= counts.critical * 22;
  score -= counts.high * 10;
  score -= counts.medium * 5;
  score -= counts.low * 2;
  const slow = pages.filter((page) => page.loadMs > 4000).length;
  score -= slow * 4;
  return Math.max(0, Math.min(100, score));
}

function callFrom(
  counts: ReturnType<typeof countBySeverity>,
  score: number,
): ReleaseCall {
  if (counts.critical > 0 || counts.high >= 4) return "block";
  if (counts.high > 0 || score < 80) return "caution";
  return "ship";
}

function scoreFromCriteria(criteria: AcceptanceCriterion[]) {
  const counted = criteria.filter(
    (item) => item.result !== "pending" && item.result !== "running",
  );
  const passed = counted.filter((item) => item.result === "pass").length;
  return Math.round((passed / Math.max(counted.length, 1)) * 100);
}

function callFromCriteria(
  criteria: AcceptanceCriterion[],
  counts: ReturnType<typeof countBySeverity>,
): ReleaseCall {
  if (criteria.some((item) => item.result === "fail" || item.result === "skipped")) {
    return "block";
  }
  if (counts.critical > 0 || counts.high > 0) return "caution";
  return "ship";
}

function writeSummary(
  audit: Audit,
  findings: Finding[],
  counts: ReturnType<typeof countBySeverity>,
  score: number,
  releaseCall: ReleaseCall,
) {
  const host = safeHost(audit.targetUrl);
  const pageCount = audit.pages.length;
  const duration = audit.durationMs
    ? `${Math.round(audit.durationMs / 1000)}s`
    : "this pass";
  const top = findings[0];
  const thrown = findings.find((f) => /uncaught exception/i.test(f.title));
  const functional = findings.find((f) => f.category === "functional");

  const criteria = audit.criteria ?? [];
  const passed = criteria.filter((item) => item.result === "pass").length;
  const failedStep = criteria.find((item) => item.result === "fail");

  const headline = criteria.length
    ? failedStep
      ? `${passed}/${criteria.length} steps passed. ${host} is not ready to ship.`
      : releaseCall === "caution"
        ? `${passed}/${criteria.length} steps passed. ${host} works, with findings on the page.`
        : `${passed}/${criteria.length} steps passed. ${host} meets the script.`
    : releaseCall === "block"
      ? `${host} is not ready to ship.`
      : releaseCall === "caution"
        ? `${host} can be used, but it should not go to customers as-is.`
        : `${host} looks solid for a first release, with only polish left.`;

  const inventory = criteria.length
    ? `Acceptance: ${passed} passed, ${criteria.length - passed} missed. Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low. ${pageCount} page${pageCount === 1 ? "" : "s"} in ${duration}.`
    : `Probe crawled ${pageCount} page${pageCount === 1 ? "" : "s"} in ${duration} and scored the product ${score}/100. Findings: ${counts.critical} critical, ${counts.high} high, ${counts.medium} medium, ${counts.low} low.`;

  const urgent = failedStep
    ? `Failed step: ${failedStep.step}. ${failedStep.detail || failedStep.expected}`
    : thrown
      ? `A runtime exception is still on the page (${thrown.title}). It did not stop the steps.`
      : functional
        ? `The most important functional gap is: ${functional.title} ${functional.description}`
        : top
          ? `Finding: ${top.title}`
          : "No defects were recorded.";

  const next =
    failedStep
      ? "Fix the failed step, then run Probe again. Findings are listed separately."
      : releaseCall === "caution"
        ? "The script passed. Triage findings before a customer release."
        : "Keep this script as the acceptance gate. Re-run it on every build that touches this flow.";

  return `${headline}\n\n${inventory}\n\n${urgent}\n\n${next}`;
}

function buildTests(audit: Audit, findings: Finding[]): GeneratedTest[] {
  const tests: GeneratedTest[] = [
    {
      id: "smoke-load",
      title: "Primary URL loads without a console error",
      area: "Smoke",
      steps: [
        `Open ${audit.targetUrl}`,
        "Wait until the document is ready",
        "Open the developer console",
      ],
      expected: "HTTP 200, document title is non-empty, no console errors.",
    },
    {
      id: "smoke-nav",
      title: "Primary navigation reaches each crawled page",
      area: "Smoke",
      steps: [
        "From the landing page, follow each main navigation link",
        "Confirm the URL and heading change",
        "Use the back control to return",
      ],
      expected: "No 404s, no blank pages, no uncaught exceptions.",
    },
  ];

  const formFinding = findings.find(
    (f) => f.category === "functional" && /form|submit|invoice|empty/i.test(f.title + f.description),
  );
  if (formFinding) {
    tests.push({
      id: "form-empty",
      title: "Empty required form is rejected",
      area: "Functional",
      steps: formFinding.reproduction,
      expected:
        "Submit is blocked, an error is shown next to the empty field, and no success state appears.",
    });
  } else if (audit.interact) {
    tests.push({
      id: "form-empty",
      title: "Empty required form is rejected",
      area: "Functional",
      steps: [
        "Open a page that contains a form",
        "Leave every field empty",
        "Activate the primary submit control",
      ],
      expected: "The form does not succeed. Validation is visible and specific.",
    });
  }

  tests.push({
    id: "keyboard",
    title: "Primary actions are reachable from the keyboard",
    area: "Accessibility",
    steps: [
      "Reload the landing page",
      "Press Tab until the primary action is focused",
      "Activate it with Enter or Space",
    ],
    expected:
      "Focus is visible. Buttons and links are real controls, not clickable divs.",
  });

  tests.push({
    id: "mobile",
    title: "Mobile viewport does not clip primary actions",
    area: "Layout",
    steps: [
      "Set the viewport to 390×844",
      "Load the landing page and one inner page",
      "Confirm primary actions remain visible and tappable",
    ],
    expected: "No overlapping text, no targets smaller than 24×24px.",
  });

  for (const finding of findings.slice(0, 6)) {
    tests.push({
      id: `reg-${finding.id.slice(0, 8)}`,
      title: `Regression: ${finding.title}`,
      area: finding.category,
      steps: finding.reproduction,
      expected: `This defect is gone: ${finding.title}`,
    });
  }

  return tests;
}

function safeHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function findingFromDom(options: {
  pageUrl: string;
  rule: string;
  severity: Finding["severity"];
  category: Finding["category"];
  message: string;
  selector?: string;
  evidence?: string;
}): Finding {
  const playbook = playbookFor(options.rule);
  return {
    id: crypto.randomUUID(),
    severity: options.severity,
    category: options.category,
    title: playbook.title,
    description: options.message,
    pageUrl: options.pageUrl,
    selector: options.selector,
    evidence: options.evidence,
    reproduction: playbook.reproduction(options),
    suggestedFix: playbook.fix,
    testCase: playbook.test,
  };
}

function playbookFor(rule: string) {
  const recipes: Record<
    string,
    {
      title: string;
      fix: string;
      test: string;
      reproduction: (opts: { pageUrl: string; selector?: string }) => string[];
    }
  > = {
    "html-has-lang": {
      title: "Document language is missing",
      fix: 'Set <html lang="en"> (or the correct locale) on the root layout.',
      test: "document.documentElement.lang is a non-empty BCP 47 tag.",
      reproduction: ({ pageUrl }) => [
        `Open ${pageUrl}`,
        "Inspect the root html element",
      ],
    },
    "document-title": {
      title: "Page title is empty",
      fix: "Give every route a unique, descriptive <title> via metadata.",
      test: "document.title is unique and describes the page.",
      reproduction: ({ pageUrl }) => [`Open ${pageUrl}`, "Read the browser tab title"],
    },
    "page-has-heading-one": {
      title: "Page is missing an h1",
      fix: "Add one h1 that names the page. Do not skip to h2/h3.",
      test: "Exactly one h1 is present and visible.",
      reproduction: ({ pageUrl }) => [`Open ${pageUrl}`, "Search the DOM for h1"],
    },
    "heading-order": {
      title: "Heading levels are skipped",
      fix: "Keep heading ranks sequential (h1 then h2 then h3).",
      test: "No heading increases by more than one level.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Inspect ${selector ?? "the heading outline"}`,
      ],
    },
    "image-alt": {
      title: "Image has no alt text",
      fix: "Add alt that describes the image, or alt=\"\" if it is decorative.",
      test: "Every img has an alt attribute.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Inspect ${selector ?? "the image"}`,
      ],
    },
    "broken-image": {
      title: "Image failed to load",
      fix: "Point the src at a real asset, or hide the image when the URL 404s.",
      test: "img.naturalWidth is greater than 0 after load.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Confirm ${selector ?? "the image"} renders pixels, not a broken icon`,
      ],
    },
    "label-control": {
      title: "Form control is unlabeled",
      fix: "Associate a visible <label> via htmlFor, or provide aria-label.",
      test: "Every input exposes an accessible name.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Tab to ${selector ?? "the unlabeled field"}`,
        "Confirm a screen reader (or accessible name) announces the purpose",
      ],
    },
    "control-name": {
      title: "Control has no accessible name",
      fix: "Put visible text in the control, or aria-label if it is icon-only.",
      test: "buttons, links, and role=button expose a name.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Inspect ${selector ?? "the control"}`,
      ],
    },
    "empty-link": {
      title: "Link goes nowhere",
      fix: "Point href at a real route, or use a button if it is an action.",
      test: "No a[href] is empty or '#' without a name.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Activate ${selector ?? "the empty link"}`,
      ],
    },
    "link-noopener": {
      title: "New-tab link is missing rel=noopener",
      fix: 'Add rel="noopener noreferrer" to every target=_blank link.',
      test: "target=_blank links include noopener.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Inspect ${selector ?? "the external link"}`,
      ],
    },
    "duplicate-id": {
      title: "Duplicate DOM id",
      fix: "Make every id unique. Labels and aria-labelledby depend on it.",
      test: "document.querySelectorAll('#id').length === 1 for each id.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Search for ${selector ?? "the duplicate id"}`,
      ],
    },
    "color-contrast": {
      title: "Text contrast is too low",
      fix: "Darken the text or lighten the background to at least 4.5:1.",
      test: "Body text contrast is ≥ 4.5:1.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Read ${selector ?? "the faint text"} against its background`,
      ],
    },
    "clickable-non-semantic": {
      title: "Click target is not a real control",
      fix: "Use <button> or <a href>. Keep onClick off raw divs and spans.",
      test: "Primary actions are focusable with the keyboard.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        "Unplug the mouse and Tab through the page",
        `Confirm ${selector ?? "the clickable div"} is reachable`,
      ],
    },
    "target-size": {
      title: "Hit target is too small",
      fix: "Give the control at least 24×24px padding or a larger hit area.",
      test: "Interactive targets are ≥ 24×24px.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl} on a 390px viewport`,
        `Tap ${selector ?? "the small control"}`,
      ],
    },
    "form-required": {
      title: "Form has no required fields",
      fix: "Mark required inputs and block submit until they are valid.",
      test: "Empty submit is rejected with a field-level error.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        `Submit ${selector ?? "the form"} with every field empty`,
      ],
    },
  };

  return (
    recipes[rule] ?? {
      title: rule,
      fix: "Inspect the evidence and close the gap before the next release.",
      test: "The reported condition is no longer true.",
      reproduction: ({ pageUrl, selector }) => [
        `Open ${pageUrl}`,
        selector ? `Inspect ${selector}` : "Reproduce the condition in the report",
      ],
    }
  );
}
