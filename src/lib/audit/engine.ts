import { chromium, type Browser, type Page } from "playwright";
import { analyzeAudit, findingFromDom } from "./analyzer";
import { appLabel, tryParseAppTarget } from "./app-target";
import { collectDomIssues } from "./dom-scan";
import { launchDesktopApp, type DesktopSession } from "./desktop";
import { startLiveView, type LiveView } from "./live";
import { probeForms, probeSave } from "./probes";
import {
  describeStep,
  expectedFor,
  parseScript,
  runScript,
  settleScriptView,
} from "./script";
import type { StepOutcome } from "./script";
import {
  AuditStopped,
  consumeContinue,
  HEARTBEAT_MS,
  readAudit,
  readRawSteps,
  saveAudit,
  screenshotPath,
  throwIfStopped,
  touchHeartbeat,
} from "./store";
import { writeScreenshotThumbnail } from "./thumbnails";
import type { AcceptanceCriterion, Audit, Finding, PageResult } from "./types";

const PAGE_TIMEOUT_MS = 20_000;
const PAUSE_TIMEOUT_MS = 15 * 60 * 1000;

export async function runAudit(id: string): Promise<Audit> {
  const existing = await readAudit(id);
  if (!existing) {
    throw new Error(`Audit ${id} not found`);
  }

  const started = Date.now();
  const app = tryParseAppTarget(existing.targetUrl);
  existing.status = "running";
  existing.progress = app
    ? `Launching ${appLabel(app.executable)}`
    : "Launching browser";
  existing.findings = [];
  existing.pages = [];
  await saveAudit(existing);
  // Proves this process is still alive so readers can tell a paused run from
  // one whose process died. Stopped in the finally below.
  await touchHeartbeat(id);
  const heartbeat = setInterval(() => void touchHeartbeat(id), HEARTBEAT_MS);

  const rawScript = await readRawSteps(id);
  const steps = rawScript ? parseScript(rawScript) : [];
  // Scripted runs, pauses included, show up in the app's live panel, which
  // also takes input; a separate Chromium window is only opened on request.
  const headed = Boolean(existing.headed);

  let browser: Browser | undefined;
  let desktop: DesktopSession | undefined;
  let live: LiveView | null = null;
  try {
    await throwIfStopped(id);
    let page: Page;
    let startUrl: URL;
    if (app) {
      desktop = await launchDesktopApp(app);
      page = desktop.page;
      startUrl = pageOrigin(page);
    } else {
      browser = await launchBrowser(headed, steps.length > 0);
      startUrl = new URL(existing.targetUrl);
      // A fixed viewport in a headed window is emulated, and Chromium re-applies
      // that emulation on every fresh document, so the content visibly snaps
      // between the window size and 1280×800. Headed runs size the window once
      // at launch instead and let it be the viewport.
      const context = await browser.newContext({
        viewport: headed ? null : { width: 1280, height: 800 },
        ignoreHTTPSErrors: true,
      });
      page = await context.newPage();
    }
    await throwIfStopped(id);
    const runtime = attachRuntime(page);
    // Mirrors the browser into the app while the run is live; optional.
    live = await startLiveView(page).catch(() => null);
    existing.liveUrl = live?.url;

    if (!app) {
      existing.progress = `Opening ${shortPath(startUrl.href)}`;
      existing.currentUrl = startUrl.href;
      await saveAudit(existing);
      try {
        await page.goto(startUrl.href, {
          waitUntil: "domcontentloaded",
          timeout: PAGE_TIMEOUT_MS,
        });
        await delay(400);
      } catch (error) {
        runtime.pageErrors.push(
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    existing.currentUrl = page.url() || startUrl.href;
    await saveAudit(existing);

    if (steps.length > 0) {
      existing.criteria = steps.map((step, index) => ({
        id: `step-${index}`,
        step: describeStep(step),
        expected: expectedFor(step),
        result: "pending",
      }));
      await saveAudit(existing);
      const outcomes = await runScript(
        page,
        steps,
        startUrl,
        async (label, url, next) => {
          await throwIfStopped(id);
          existing.status = "running";
          existing.progress = `Step ${label}`;
          existing.currentUrl = url;
          existing.criteria = criteriaFrom(next);
          await saveAudit(existing);
        },
        () => waitForContinue(existing, page),
        async (index, shotPage) => {
          const name = `step-${index}.png`;
          try {
            await shotPage.screenshot({
              path: screenshotPath(id, name),
              fullPage: false,
            });
            void writeScreenshotThumbnail(id, name).catch(() => undefined);
            return name;
          } catch {
            return undefined;
          }
        },
      );
      existing.criteria = criteriaFrom(outcomes);
    }

    const scripted = steps.length > 0;
    if (scripted) {
      existing.progress = "Steps finished — inspecting the final page";
      await saveAudit(existing);
      await settleScriptView(page, steps);
    }
    const here = page.url() || startUrl.href;
    const queue = [here];
    if (!scripted && !queue.some((item) => sameHref(item, startUrl.href))) {
      queue.push(startUrl.href);
    }
    const visited = new Set<string>();
    const pageBudget = scripted ? 1 : existing.maxPages;

    while (queue.length > 0 && existing.pages.length < pageBudget) {
      await throwIfStopped(id);
      const href = queue.shift();
      if (!href || [...visited].some((item) => sameHref(item, href))) continue;
      visited.add(href);

      existing.status = "running";
      existing.progress = `Inspecting ${shortPath(href)}`;
      existing.currentUrl = href;
      await saveAudit(existing);

      const { result: pageResult, links } = await inspectPage(
        page,
        existing,
        href,
        startUrl,
        runtime,
        !scripted && existing.interact,
        {
          stay: scripted,
          skipMobile: scripted || Boolean(app),
          beforeShot: scripted ? () => settleScriptView(page, steps) : undefined,
        },
      );
      existing.pages.push(pageResult);

      if (pageResult.status && pageResult.status >= 400) {
        existing.findings.push(
          networkFinding({
            pageUrl: pageResult.url,
            title: `Page returned HTTP ${pageResult.status}`,
            description: `${href} responded with ${pageResult.status}. Users who follow this route hit an error, not a product.`,
            severity: pageResult.status >= 500 ? "critical" : "high",
            evidence: `HTTP ${pageResult.status}`,
          }),
        );
      }

      if (!scripted) {
        for (const link of links) {
          if (!visited.has(link) && !queue.includes(link)) queue.push(link);
        }
      }
      await saveAudit(existing);
    }

    existing.durationMs = Date.now() - started;
    existing.liveUrl = undefined;
    existing.progress = "Writing report";
    existing.findings = dedupeFindings(existing.findings);
    const analyzed = analyzeAudit(existing);
    Object.assign(existing, analyzed);
    existing.status = "completed";
    existing.progress = "Done";
    await saveAudit(existing);
    return existing;
  } catch (error) {
    existing.durationMs = Date.now() - started;
    existing.liveUrl = undefined;
    if (error instanceof AuditStopped) {
      if (existing.pages.length > 0 || existing.findings.length > 0) {
        existing.findings = dedupeFindings(existing.findings);
        Object.assign(existing, analyzeAudit(existing));
      }
      existing.status = "stopped";
      existing.progress = "Stopped";
      existing.error = undefined;
      await saveAudit(existing);
      return existing;
    }
    const last = existing.progress;
    existing.status = "failed";
    existing.progress = "Failed";
    const message = error instanceof Error ? error.message : String(error);
    existing.error =
      last && last !== "Failed" && last !== "Writing report"
        ? `${last}\n${message}`
        : message;
    await saveAudit(existing);
    return existing;
  } finally {
    clearInterval(heartbeat);
    await live?.stop().catch(() => undefined);
    await desktop?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }
}

async function waitForContinue(audit: Audit, page: Page) {
  audit.status = "waiting";
  audit.progress =
    "Waiting — finish password / OTP in the live panel or app window, then press Continue in Probe.";
  audit.currentUrl = page.url();
  await saveAudit(audit);
  const deadline = Date.now() + PAUSE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await throwIfStopped(audit.id);
    const url = page.url();
    if (url && url !== audit.currentUrl) {
      audit.currentUrl = url;
      await saveAudit(audit);
    }
    if (await consumeContinue(audit.id)) {
      audit.status = "running";
      audit.progress = "Continuing after sign-in";
      audit.currentUrl = page.url();
      await saveAudit(audit);
      return;
    }
    await delay(500);
  }
  throw new Error("Timed out waiting for Continue after sign-in / OTP.");
}

function criteriaFrom(outcomes: StepOutcome[]): AcceptanceCriterion[] {
  return outcomes.map((outcome, index) => ({
    id: `step-${index}`,
    step: outcome.step,
    expected: outcome.expected,
    result: outcome.result,
    detail: outcome.detail,
    pageUrl: outcome.pageUrl,
    screenshot: outcome.screenshot,
    screenshotAt: outcome.screenshotAt,
  }));
}

/**
 * PROBE_BROWSER picks the Chromium to drive:
 * - unset / "bundled": the Playwright-managed Chromium (web server default)
 * - "chrome" | "msedge": a system-installed browser via Playwright channels
 * - "auto": try chrome, then msedge, then the bundled Chromium (desktop app)
 * PROBE_BROWSER_PATH overrides everything with an explicit executable.
 */
async function launchBrowser(headed: boolean, watched: boolean): Promise<Browser> {
  const args = ["--no-sandbox", "--disable-dev-shm-usage"];
  if (headed) {
    // Outer window size; the toolbar and tab strip take the rest, leaving a
    // content area close to the 1280×800 headless viewport.
    args.push("--window-size=1296,890");
  }
  // Scripted runs are watched, in the window or the live panel, so pace the
  // steps enough to follow; crawls run flat out.
  const launch = { headless: !headed, args, slowMo: headed || watched ? 80 : 0 };
  const explicit = process.env.PROBE_BROWSER_PATH;
  if (explicit) {
    return chromium.launch({ ...launch, executablePath: explicit });
  }

  const mode = process.env.PROBE_BROWSER || "bundled";
  const channels =
    mode === "auto"
      ? ["chrome", "msedge", undefined]
      : mode === "bundled"
        ? [undefined]
        : [mode];

  let lastError: unknown;
  for (const channel of channels) {
    try {
      return await chromium.launch({ ...launch, channel });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(
    `No Chromium available to run the inspection (${
      lastError instanceof Error ? lastError.message.split("\n")[0] : lastError
    }). Install Google Chrome or Microsoft Edge, or run \`npx playwright install chromium\`.`,
  );
}

type Runtime = {
  consoleErrors: PageResult["consoleErrors"];
  pageErrors: string[];
  networkFailures: PageResult["networkFailures"];
};

function attachRuntime(page: Page): Runtime {
  const runtime: Runtime = {
    consoleErrors: [],
    pageErrors: [],
    networkFailures: [],
  };
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      runtime.consoleErrors.push({ type: msg.type(), text: msg.text() });
    }
  });
  page.on("pageerror", (error) => {
    runtime.pageErrors.push(error.message);
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status >= 400 && !isFrameworkNoise(response.url())) {
      runtime.networkFailures.push({
        url: response.url(),
        status,
        method: response.request().method(),
      });
    }
  });
  return runtime;
}

async function inspectPage(
  page: Page,
  audit: Audit,
  href: string,
  origin: URL,
  runtime: Runtime,
  interact: boolean,
  options: {
    stay?: boolean;
    skipMobile?: boolean;
    beforeShot?: () => Promise<void>;
  } = {},
): Promise<{ result: PageResult; links: string[] }> {
  const loadStarted = Date.now();
  let status: number | null = null;
  try {
    if (!options.stay && !sameHref(page.url(), href)) {
      const response = await page.goto(href, {
        waitUntil: "domcontentloaded",
        timeout: PAGE_TIMEOUT_MS,
      });
      status = response?.status() ?? null;
    }
    await delay(options.stay ? 300 : 900);
    await options.beforeShot?.();
  } catch (error) {
    runtime.pageErrors.push(error instanceof Error ? error.message : String(error));
  }

  const loadMs = Date.now() - loadStarted;
  const recordedUrl = page.url() || href;
  const title = await page.title().catch(() => "");
  const recordedPageErrors = new Set<string>();
  const recordedConsole = new Set<string>();
  const recordedNetwork = new Set<string>();

  function flushRuntime(idle: boolean) {
    for (const message of unique(runtime.pageErrors)) {
      if (recordedPageErrors.has(message)) continue;
      recordedPageErrors.add(message);
      audit.findings.push({
        id: crypto.randomUUID(),
        severity: "critical",
        category: "crash",
        title: "Uncaught exception on the page",
        description: `The page threw: ${message}`,
        pageUrl: recordedUrl,
        evidence: message,
        reproduction: idle
          ? [`Open ${recordedUrl}`, "Wait for scripts to run", "Watch for a runtime exception"]
          : [`Open ${recordedUrl}`, "Activate the control Probe was exercising"],
        suggestedFix:
          "Guard the failing path, show a recoverable error state, and add a test that hits this route.",
        testCase: "This URL and action do not produce a pageerror.",
      });
    }

    for (const entry of uniqueBy(runtime.consoleErrors, (item) => item.text)) {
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
        pageUrl: recordedUrl,
        evidence: entry.text,
        reproduction: [
          `Open ${recordedUrl}`,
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
      runtime.networkFailures,
      (item) => `${item.status}:${item.url}`,
    )) {
      const key = `${itemKey(failure)}`;
      if (failure.url === recordedUrl || recordedNetwork.has(key)) continue;
      recordedNetwork.add(key);
      audit.findings.push(
        networkFinding({
          pageUrl: recordedUrl,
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
          pageUrl: recordedUrl,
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

  if (interact) {
    await probeForms(page, audit, recordedUrl);
    await probeSave(page, audit, recordedUrl);
    flushRuntime(false);
  }

  runtime.pageErrors.length = 0;
  runtime.consoleErrors.length = 0;
  runtime.networkFailures.length = 0;

  const index = audit.pages.length;
  const desktopName = `desktop-${index}.png`;
  const mobileName = `mobile-${index}.png`;
  let screenshotDesktop: string | null = null;
  let screenshotMobile: string | null = null;
  try {
    await options.beforeShot?.();
    await page.screenshot({
      path: screenshotPath(audit.id, desktopName),
      fullPage: false,
    });
    screenshotDesktop = desktopName;
    void writeScreenshotThumbnail(audit.id, desktopName).catch(() => undefined);
    // Scripted runs already hold a viewport shot per step, and swapping the
    // viewport resizes the headed window, which reads as flicker. Only crawl
    // runs take the mobile shot, since that is where the layout finding matters.
    if (!options.stay && !options.skipMobile) {
      await page.setViewportSize({ width: 390, height: 844 });
      await delay(200);
      await page.screenshot({
        path: screenshotPath(audit.id, mobileName),
        fullPage: false,
      });
      screenshotMobile = mobileName;
      void writeScreenshotThumbnail(audit.id, mobileName).catch(() => undefined);
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  } catch {
    // Screenshots are evidence, not a reason to fail the audit.
  }

  const tab = await activeFormTab(page);
  const pageTitle = [title, tab].filter(Boolean).join(" · ");
  const links = await collectLinks(page, origin).catch(() => [] as string[]);
  return {
    result: {
      url: page.url() || recordedUrl,
      title: pageTitle,
      status,
      loadMs,
      screenshotDesktop,
      screenshotMobile,
      consoleErrors: [...runtime.consoleErrors],
      pageErrors: [...runtime.pageErrors],
      networkFailures: [...runtime.networkFailures],
    },
    links,
  };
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

function pageOrigin(page: Page): URL {
  try {
    return new URL(page.url());
  } catch {
    return new URL("http://desktop.local/");
  }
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

function dedupeFindings(findings: Finding[]) {
  const groups = new Map<string, Finding>();
  for (const finding of findings) {
    const page = canonicalPage(finding.pageUrl);
    const key = `${finding.title}|${finding.category}|${page}`;
    const seen = groups.get(key);
    if (!seen) {
      groups.set(key, { ...finding, pageUrl: page });
      continue;
    }
    const extra = [finding.selector, finding.evidence]
      .filter((part) => part && !seen.evidence?.includes(part))
      .join(" ");
    if (extra) {
      const lines = (seen.evidence ? `${seen.evidence}\n${extra}` : extra).split("\n");
      seen.evidence =
        lines.length > 6 ? `${lines.slice(0, 5).join("\n")}\n…` : lines.join("\n");
    }
  }
  return [...groups.values()];
}

function canonicalPage(href: string) {
  try {
    const url = new URL(href);
    url.hash = "";
    return url.href;
  } catch {
    return href;
  }
}

function sameHref(left: string, right: string) {
  try {
    const a = new URL(left);
    const b = new URL(right);
    return (
      a.origin === b.origin &&
      decodeURIComponent(a.pathname) === decodeURIComponent(b.pathname) &&
      a.search === b.search
    );
  } catch {
    return left === right;
  }
}

async function activeFormTab(page: Page) {
  return page
    .evaluate(() => {
      const tab = document.querySelector(
        ".form-tabs .nav-link.active, .form-tabs-list .nav-link.active, .form-tabs .nav-link[aria-selected='true']",
      );
      return (tab?.textContent || "").replace(/\s+/g, " ").trim();
    })
    .catch(() => "");
}

function isNoise(text: string) {
  return /Download the React DevTools|_next\/hmr|__nextjs_|WebSocket connection|Failed to load resource|Fast Refresh/i.test(
    text,
  );
}

function isFrameworkNoise(url: string) {
  return /\/_next\/|__nextjs_|\/__webpack|\/hmr/.test(url);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function itemKey(failure: { status: number; url: string }) {
  return `${failure.status}:${failure.url}`;
}
