import { chromium, type Browser, type Page } from "playwright";
import { analyzeAudit, findingFromDom } from "./analyzer";
import { collectDomIssues } from "./dom-scan";
import { getAudit, saveAudit, screenshotPath } from "./store";
import type { Audit, Finding, PageResult } from "./types";

const PAGE_TIMEOUT_MS = 20_000;

export async function runAudit(id: string): Promise<Audit> {
  const existing = await getAudit(id);
  if (!existing) {
    throw new Error(`Audit ${id} not found`);
  }

  const started = Date.now();
  existing.status = "running";
  existing.progress = "Launching browser";
  existing.findings = [];
  existing.pages = [];
  await saveAudit(existing);

  let browser: Browser | undefined;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    const startUrl = new URL(existing.targetUrl);
    const queue = [startUrl.href];
    const visited = new Set<string>();

    while (queue.length > 0 && existing.pages.length < existing.maxPages) {
      const href = queue.shift();
      if (!href || visited.has(href)) continue;
      visited.add(href);

      existing.progress = `Inspecting ${shortPath(href)}`;
      await saveAudit(existing);

      const { result: pageResult, links } = await inspectPage(
        browser,
        existing,
        href,
        startUrl,
      );
      existing.pages.push(pageResult);

      if (pageResult.status && pageResult.status >= 400) {
        existing.findings.push(
          networkFinding({
            pageUrl: href,
            title: `Page returned HTTP ${pageResult.status}`,
            description: `${href} responded with ${pageResult.status}. Users who follow this route hit an error, not a product.`,
            severity: pageResult.status >= 500 ? "critical" : "high",
            evidence: `HTTP ${pageResult.status}`,
          }),
        );
      }

      for (const link of links) {
        if (!visited.has(link) && !queue.includes(link)) queue.push(link);
      }
      await saveAudit(existing);
    }

    existing.durationMs = Date.now() - started;
    existing.progress = "Writing report";
    const analyzed = analyzeAudit(existing);
    Object.assign(existing, analyzed);
    existing.status = "completed";
    existing.progress = "Done";
    await saveAudit(existing);
    return existing;
  } catch (error) {
    existing.status = "failed";
    existing.progress = "Failed";
    existing.error = error instanceof Error ? error.message : String(error);
    existing.durationMs = Date.now() - started;
    await saveAudit(existing);
    return existing;
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

async function inspectPage(
  browser: Browser,
  audit: Audit,
  href: string,
  origin: URL,
): Promise<{ result: PageResult; links: string[] }> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage();
  const consoleErrors: PageResult["consoleErrors"] = [];
  const pageErrors: string[] = [];
  const networkFailures: PageResult["networkFailures"] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push({ type: msg.type(), text: msg.text() });
    }
  });
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400) {
      networkFailures.push({
        url: response.url(),
        status,
        method: response.request().method(),
      });
    }
  });

  const loadStarted = Date.now();
  let status: number | null = null;
  try {
    const response = await page.goto(href, {
      waitUntil: "domcontentloaded",
      timeout: PAGE_TIMEOUT_MS,
    });
    status = response?.status() ?? null;
    await delay(700);
  } catch (error) {
    pageErrors.push(error instanceof Error ? error.message : String(error));
  }

  const loadMs = Date.now() - loadStarted;
  const title = await page.title().catch(() => "");
  const recordedPageErrors = new Set<string>();
  const recordedConsole = new Set<string>();
  const recordedNetwork = new Set<string>();

  function flushRuntime(idle: boolean) {
    for (const message of unique(pageErrors)) {
      if (recordedPageErrors.has(message)) continue;
      recordedPageErrors.add(message);
      audit.findings.push({
        id: crypto.randomUUID(),
        severity: "critical",
        category: "crash",
        title: idle
          ? "Uncaught exception on the page"
          : "Uncaught exception during an action",
        description: `The page threw: ${message}`,
        pageUrl: href,
        evidence: message,
        reproduction: idle
          ? [`Open ${href}`, "Wait for scripts to run", "Watch for a runtime exception"]
          : [`Open ${href}`, "Activate the control Probe was exercising"],
        suggestedFix:
          "Guard the failing path, show a recoverable error state, and add a test that hits this route.",
        testCase: "This URL and action do not produce a pageerror.",
      });
    }

    for (const entry of uniqueBy(consoleErrors, (item) => item.text)) {
      if (isNoise(entry.text) || recordedConsole.has(entry.text)) continue;
      recordedConsole.add(entry.text);
      audit.findings.push({
        id: crypto.randomUUID(),
        severity: "high",
        category: "crash",
        title: idle
          ? "Console error while the page is idle"
          : "Console error after an action",
        description: entry.text,
        pageUrl: href,
        evidence: entry.text,
        reproduction: [
          `Open ${href}`,
          "Open the developer console",
          idle
            ? "Confirm the error is present without any click"
            : "Repeat the action Probe performed",
        ],
        suggestedFix:
          "The product is already failing in production logs. Fix the underlying request or catch the rejection.",
        testCase: "No console.error after load and primary actions.",
      });
    }

    for (const failure of uniqueBy(
      networkFailures,
      (item) => `${item.status}:${item.url}`,
    )) {
      const key = `${itemKey(failure)}`;
      if (failure.url === href || recordedNetwork.has(key)) continue;
      recordedNetwork.add(key);
      audit.findings.push(
        networkFinding({
          pageUrl: href,
          title: `Request failed with HTTP ${failure.status}`,
          description: `${failure.method} ${failure.url} returned ${failure.status}.`,
          severity: failure.status >= 500 ? "high" : "medium",
          evidence: `${failure.method} ${failure.status} ${failure.url}`,
        }),
      );
    }
  }

  flushRuntime(true);

  try {
    const domIssues = await page.evaluate(collectDomIssues);
    for (const issue of domIssues) {
      audit.findings.push(
        findingFromDom({
          pageUrl: href,
          rule: issue.rule,
          severity: issue.severity,
          category: issue.category,
          message: issue.message,
          selector: issue.selector,
          evidence: issue.evidence,
        }),
      );
    }
  } catch {
    // DOM scan can fail on crashed pages; the crash finding is enough.
  }

  if (audit.interact) {
    await probeForms(page, audit, href);
    await probeSave(page, audit, href);
    flushRuntime(false);
  }

  const index = audit.pages.length;
  const desktopName = `desktop-${index}.png`;
  const mobileName = `mobile-${index}.png`;
  let screenshotDesktop: string | null = null;
  let screenshotMobile: string | null = null;
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({
      path: screenshotPath(audit.id, desktopName),
      fullPage: false,
    });
    screenshotDesktop = desktopName;
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(200);
    await page.screenshot({
      path: screenshotPath(audit.id, mobileName),
      fullPage: false,
    });
    screenshotMobile = mobileName;
  } catch {
    // Screenshots are evidence, not a reason to fail the audit.
  }

  const links = await collectLinks(page, origin).catch(() => [] as string[]);
  await context.close();
  return {
    result: {
      url: href,
      title,
      status,
      loadMs,
      screenshotDesktop,
      screenshotMobile,
      consoleErrors,
      pageErrors,
      networkFailures,
    },
    links,
  };
}

async function probeForms(page: Page, audit: Audit, href: string) {
  const formCount = await page.locator("form").count();
  if (formCount === 0) return;

  for (let i = 0; i < Math.min(formCount, 2); i += 1) {
    const beforeUrl = page.url();
    const errorsBefore = audit.findings.length;
    try {
      const submit = page
        .locator("form")
        .nth(i)
        .locator("button[type=submit], input[type=submit], button:not([type])")
        .first();
      if ((await submit.count()) === 0) continue;
      await submit.click({ timeout: 3000 });
      await delay(600);
      const afterUrl = page.url();
      const bodyText = (await page.locator("body").innerText()).slice(0, 2000);
      const succeeded =
        /sent|created|success|thank you|invoice sent/i.test(bodyText) &&
        !/required|invalid|enter|fill|error/i.test(bodyText);

      if (succeeded) {
        audit.findings.push({
          id: crypto.randomUUID(),
          severity: "critical",
          category: "functional",
          title: "Empty form submit is accepted",
          description:
            "Probe submitted the form with every field empty and the UI reported success. That is a functional defect: invalid data is treated as a completed action.",
          pageUrl: href,
          evidence: bodyText.slice(0, 240),
          reproduction: [
            `Open ${href}`,
            "Leave every field empty",
            "Activate the primary submit control",
            "Observe a success state instead of validation",
          ],
          suggestedFix:
            "Validate on the client and the server. Required fields must block submit and name the missing value. Never show success for an empty payload.",
          testCase:
            "Submitting an empty form does not create a record and shows a field-level error.",
        });
      } else if (afterUrl !== beforeUrl && !afterUrl.includes("#")) {
        audit.findings.push({
          id: crypto.randomUUID(),
          severity: "high",
          category: "functional",
          title: "Empty form navigates away",
          description: `Submitting an empty form moved the browser from ${beforeUrl} to ${afterUrl}. Confirm this is intentional and that the server rejected the payload.`,
          pageUrl: href,
          evidence: afterUrl,
          reproduction: [
            `Open ${href}`,
            "Submit the form empty",
            `Confirm navigation to ${afterUrl}`,
          ],
          suggestedFix:
            "Keep the user on the form when validation fails. If the server must answer, return 400 and re-render errors.",
          testCase: "Empty submit does not navigate to a success route.",
        });
      }

      if (page.url() !== beforeUrl) {
        await page.goto(beforeUrl, {
          waitUntil: "domcontentloaded",
          timeout: PAGE_TIMEOUT_MS,
        });
      }
    } catch {
      if (audit.findings.length === errorsBefore) {
        // Interaction failed silently; skip.
      }
    }
  }
}

async function collectLinks(page: Page, origin: URL) {
  const hrefs = await page.$$eval("a[href]", (anchors) =>
    anchors.map((anchor) => (anchor as HTMLAnchorElement).href),
  );
  const next: string[] = [];
  for (const raw of hrefs) {
    try {
      const url = new URL(raw);
      if (url.origin !== origin.origin) continue;
      if (!["http:", "https:"].includes(url.protocol)) continue;
      url.hash = "";
      next.push(url.href);
    } catch {
      continue;
    }
  }
  return next;
}

function networkFinding(options: {
  pageUrl: string;
  title: string;
  description: string;
  severity: Finding["severity"];
  evidence: string;
}): Finding {
  return {
    id: crypto.randomUUID(),
    severity: options.severity,
    category: "network",
    title: options.title,
    description: options.description,
    pageUrl: options.pageUrl,
    evidence: options.evidence,
    reproduction: [`Open ${options.pageUrl}`, "Watch the network panel"],
    suggestedFix:
      "Serve a real resource, or stop linking/requesting it. 404s in a primary flow are product bugs.",
    testCase: "The referenced URL returns 2xx.",
  };
}

function shortPath(href: string) {
  try {
    const url = new URL(href);
    return `${url.pathname}${url.search}` || href;
  } catch {
    return href;
  }
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function uniqueBy<T>(values: T[], key: (value: T) => string) {
  const seen = new Set<string>();
  return values.filter((value) => {
    const id = key(value);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function isNoise(text: string) {
  return /Download the React DevTools/i.test(text);
}

async function probeSave(page: Page, audit: Audit, href: string) {
  const save = page.getByRole("button", { name: /^save/i }).first();
  if ((await save.count()) === 0) return;
  const errorsBefore = audit.findings.filter((f) => f.category === "crash").length;
  try {
    await save.click({ timeout: 3000 });
    await delay(500);
  } catch {
    // Click itself can fail if the page crashed — that is the finding.
  }
  const errorsAfter = audit.findings.filter((f) => f.category === "crash").length;
  if (errorsAfter === errorsBefore) {
    const body = await page.locator("body").innerText().catch(() => "");
    if (/cannot read properties of undefined|typeerror/i.test(body)) {
      audit.findings.push({
        id: crypto.randomUUID(),
        severity: "critical",
        category: "crash",
        title: "Save action crashes the page",
        description:
          "Activating Save threw an exception that reached the UI. Users cannot persist settings.",
        pageUrl: href,
        evidence: body.slice(0, 240),
        reproduction: [`Open ${href}`, "Activate Save changes"],
        suggestedFix:
          "Null-check the preferences object and show a recoverable error instead of throwing.",
        testCase: "Save does not throw and either persists or explains the failure.",
      });
    }
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function itemKey(failure: { status: number; url: string }) {
  return `${failure.status}:${failure.url}`;
}
