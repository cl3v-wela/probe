import { access, constants, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Locator, Page } from "playwright";
import {
  describeStep,
  expectedFor,
  isPageProperty,
  isSecretField,
  placeholdersIn,
  quoteIfNeeded,
  stepTexts,
  substitute,
  type ScriptStep,
} from "./script-lang";

export type { ScriptStep } from "./script-lang";
export {
  describeStep,
  expectedFor,
  parseScript,
  redactScript,
  scriptNeedsPause,
} from "./script-lang";

export async function settleScriptView(page: Page, steps: ScriptStep[]) {
  const lastClick = [...steps]
    .reverse()
    .find((step): step is Extract<ScriptStep, { kind: "click" }> => step.kind === "click");
  if (lastClick) {
    const tab = formTabLocator(page).filter({
      hasText: new RegExp(escapeRegExp(lastClick.target), "i"),
    });
    if (
      (await tab.count().catch(() => 0)) > 0 &&
      (await tab.first().isVisible().catch(() => false))
    ) {
      await tab.first().click({ timeout: 3000 }).catch(() => undefined);
      await sleep(400);
    }
  }
  const lastField = [...steps]
    .reverse()
    .find(
      (step): step is Extract<ScriptStep, { kind: "see" | "fill" | "upload" }> =>
        step.kind === "see" || step.kind === "fill" || step.kind === "upload",
    );
  if (!lastField) return;
  const names = fieldNames(lastField.target);

  for (const locator of deskControlLocators(page, names)) {
    const visible = locator.filter({ visible: true });
    if ((await visible.count().catch(() => 0)) === 0) continue;
    await showField(visible.first());
    return;
  }
  if (lastField.kind === "see") {
    const shown = await locateByShownValue(page, names);
    if (shown) await showField(shown.filter({ visible: true }).first());
  }
}

export type StepOutcome = {
  step: string;
  expected: string;
  result: "pass" | "fail" | "skipped" | "pending" | "running";
  detail?: string;
  pageUrl?: string;
  screenshot?: string;
  screenshotAt?: string;
};

export async function runScript(
  page: Page,
  steps: ScriptStep[],
  origin: URL,
  onUpdate: (
    label: string,
    url: string,
    outcomes: StepOutcome[],
  ) => Promise<void>,
  waitForContinue: () => Promise<void>,
  onShot?: (index: number, page: Page) => Promise<string | undefined>,
): Promise<StepOutcome[]> {
  const outcomes: StepOutcome[] = steps.map((step) => ({
    step: describeStep(step),
    expected: expectedFor(step),
    result: "pending",
  }));
  let blocked = false;
  // Values kept by `remember`, alive for this run only. Secret-sourced
  // values are flagged so they never appear in the report.
  const memory = new Map<string, Remembered>();
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const label = `${index + 1}/${steps.length} ${describeStep(step)}`;
    if (blocked) {
      outcomes[index] = {
        ...outcomes[index],
        result: "skipped",
        detail: "Skipped — an earlier step failed.",
      };
      continue;
    }
    outcomes[index] = { ...outcomes[index], result: "running" };
    await onUpdate(label, page.url(), outcomes);
    try {
      const pauseNext = steps[index + 1]?.kind === "pause";
      const resolved = resolveStep(step, memory);
      const detail =
        step.kind === "remember"
          ? await rememberTarget(page, step, memory)
          : usedValues(step, memory);
      if (step.kind !== "remember") {
        await runStep(page, resolved, origin, waitForContinue, pauseNext);
      }
      const screenshot = await onShot?.(index, page);
      outcomes[index] = {
        ...outcomes[index],
        result: "pass",
        detail,
        pageUrl: page.url(),
        screenshot,
        screenshotAt: screenshot ? new Date().toISOString() : undefined,
      };
    } catch (error) {
      blocked = true;
      const screenshot = await onShot?.(index, page);
      outcomes[index] = {
        ...outcomes[index],
        result: "fail",
        detail: error instanceof Error ? error.message : String(error),
        pageUrl: page.url(),
        screenshot,
        screenshotAt: screenshot ? new Date().toISOString() : undefined,
      };
      for (let rest = index + 1; rest < steps.length; rest += 1) {
        outcomes[rest] = {
          ...outcomes[rest],
          result: "skipped",
          detail: "Skipped — an earlier step failed.",
        };
      }
    }
    await onUpdate(label, page.url(), outcomes);
    if (blocked) break;
    await sleep(250);
  }
  return outcomes;
}

type Remembered = { value: string; secret: boolean };

/** A copy of `step` with every `{name}` replaced by its remembered value. */
function resolveStep(step: ScriptStep, memory: Map<string, Remembered>): ScriptStep {
  const swap = (text: string) => substitute(text, (name) => memory.get(name)?.value);
  switch (step.kind) {
    case "goto":
    case "click":
      return { ...step, target: swap(step.target) };
    case "fill":
      return { ...step, target: swap(step.target), value: swap(step.value) };
    case "upload":
      return { ...step, target: swap(step.target), path: swap(step.path) };
    case "see":
      return {
        ...step,
        target: swap(step.target),
        value: step.value === undefined ? undefined : swap(step.value),
      };
    case "wait":
      return step.text === undefined ? step : { ...step, text: swap(step.text) };
    case "press":
      return { ...step, key: swap(step.key) };
    case "remember":
      return { ...step, target: swap(step.target) };
    case "pause":
      return step;
  }
}

/** Report line for a step that used remembered values: `{doc} = "SMS-0001"`. */
function usedValues(step: ScriptStep, memory: Map<string, Remembered>) {
  const names = [...new Set(stepTexts(step).flatMap(placeholdersIn))];
  if (names.length === 0) return undefined;
  return names
    .map((name) => {
      const kept = memory.get(name);
      const shown = !kept ? "?" : kept.secret ? "[redacted]" : `“${kept.value}”`;
      return `{${name}} = ${shown}`;
    })
    .join(" · ");
}

/** Reads the target and stores it; returns the report line. */
async function rememberTarget(
  page: Page,
  step: Extract<ScriptStep, { kind: "remember" }>,
  memory: Map<string, Remembered>,
) {
  const target = substitute(step.target, (name) => memory.get(name)?.value);
  let value: string;
  if (isPageProperty(target)) {
    value = target === "url" ? page.url() : await page.title().catch(() => "");
  } else {
    value = await readTarget(page, target);
  }
  const secret = !isPageProperty(target) && isSecretField(target);
  memory.set(step.name, { value, secret });
  const shown = secret ? "[redacted]" : value ? `“${value}”` : "(empty)";
  return `Kept ${shown} as {${step.name}}`;
}

async function runStep(
  page: Page,
  step: ScriptStep,
  origin: URL,
  waitForContinue: () => Promise<void>,
  pauseNext = false,
) {
  if (step.kind === "pause") {
    await waitForContinue();
    return;
  }
  if (step.kind === "goto") {
    const url = resolveTarget(step.target, origin);
    await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 20_000 });
    return;
  }
  if (step.kind === "wait") {
    if (step.ms !== undefined) {
      await sleep(step.ms);
      return;
    }
    await page.getByText(step.text ?? "", { exact: false }).first().waitFor({
      timeout: 20_000,
    });
    return;
  }
  if (step.kind === "click") {
    await clickTarget(page, step.target);
    if (isSignInTarget(step.target)) {
      await finishSignIn(page, pauseNext);
    }
    return;
  }
  if (step.kind === "see") {
    await seeTarget(page, step.target, step.value, Boolean(step.exact));
    return;
  }
  if (step.kind === "press") {
    // Goes to whatever has focus; Escape closes an open grid row or dialog.
    await page.keyboard.press(step.key);
    await sleep(300);
    return;
  }
  if (step.kind === "remember") {
    // Handled in runScript, which owns the memory.
    return;
  }
  if (step.kind === "upload") {
    await uploadTarget(page, step.target, step.path);
    return;
  }
  await fillTarget(page, step.target, step.value);
}

/** Current value of a field, searching form tabs the way `see` does. */
async function readTarget(page: Page, target: string) {
  const desk = (await isDeskPage(page)) && !isLoginUrl(page.url());
  const names = fieldNames(target);
  const started = Date.now();
  const find = async () => {
    const locator = await locateSee(page, names, desk);
    return locator && !(await isSectionHead(locator)) ? locator : null;
  };
  while (Date.now() - started < 10_000) {
    let locator = await find();
    if (!locator && desk) {
      const tabs = formTabLocator(page);
      const count = await tabs.count().catch(() => 0);
      for (let index = 0; index < count && !locator; index += 1) {
        const tab = tabs.nth(index);
        if (!(await tab.isVisible().catch(() => false))) continue;
        await tab.click({ timeout: 3000 }).catch(() => undefined);
        await sleep(450);
        locator = await find();
      }
    }
    if (locator) {
      await showField(locator);
      return readFieldValue(locator);
    }
    await sleep(250);
  }
  throw new Error(await missingControl("remember", target, page));
}

function resolveTarget(target: string, origin: URL) {
  try {
    return new URL(target, origin);
  } catch {
    throw new Error(`Invalid address: ${target}`);
  }
}

function isSignInTarget(target: string) {
  return ["sign in", "signin", "log in", "login", "logon"].includes(
    normalizeName(target),
  );
}

function isLoginUrl(href: string) {
  try {
    return /\/login\b/i.test(new URL(href).pathname);
  } catch {
    return /\/login\b/i.test(href);
  }
}

async function finishSignIn(page: Page, pauseNext = false) {
  if (await waitOffLogin(page, 1500)) return;
  if (await hasOtpField(page)) {
    if (pauseNext) return;
    throw new Error(
      "Sign-in is waiting for OTP. Add a pause after Login and press Continue.",
    );
  }
  await submitLoginForm(page);
  if (await waitOffLogin(page, 4000)) return;
  if (await hasOtpField(page)) {
    if (pauseNext) return;
    throw new Error(
      "Sign-in is waiting for OTP. Add a pause after Login and press Continue.",
    );
  }
  if (pauseNext && isLoginUrl(page.url())) return;
  throw new Error(
    "Sign-in did not leave the login page. If there is OTP, add a pause after Login and press Continue. Otherwise check the credentials.",
  );
}

async function waitOffLogin(page: Page, timeout: number) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (!isLoginUrl(page.url())) return true;
    await sleep(200);
  }
  return false;
}

async function hasOtpField(page: Page) {
  const selectors = [
    'input[autocomplete="one-time-code"]',
    'input[name="otp" i]',
    'input[name*="otp" i]',
    'input[name*="verification" i]',
    'input[name*="2fa" i]',
    'input[id*="otp" i]',
    'input[id*="verification" i]',
    'input[data-fieldname="otp" i]',
    'input[data-fieldname*="otp" i]',
    'input[placeholder*="otp" i]',
    'input[placeholder*="verification" i]',
    'input[placeholder*="one-time" i]',
    'input[placeholder*="authenticator" i]',
  ];
  for (const selector of selectors) {
    if ((await page.locator(selector).filter({ visible: true }).count()) > 0) {
      return true;
    }
  }
  const labelled = page.getByLabel(
    /otp|one.?time|verification.?code|2fa|authenticator|security.?code/i,
  );
  return (await labelled.filter({ visible: true }).count()) > 0;
}

async function submitLoginForm(page: Page) {
  const password = page.locator('input[type="password"]').first();
  if ((await password.count()) > 0) {
    await password.press("Enter").catch(() => undefined);
    if (await waitOffLogin(page, 800)) return;
  }
  await page
    .locator("form.form-signin, form.form-login, form")
    .first()
    .evaluate((form) => {
      const node = form as HTMLFormElement;
      if (typeof node.requestSubmit === "function") node.requestSubmit();
      else node.submit();
    })
    .catch(() => undefined);
}

function looksLikeSelector(target: string) {
  return /^[.#\[]/.test(target) || /^(xpath=|text=|internal:)/.test(target);
}

async function clickTarget(page: Page, target: string) {
  if (looksLikeSelector(target)) {
    await page.locator(target).first().click({ timeout: 8000 });
    return;
  }
  if (isSignInTarget(target)) {
    const submit = await firstVisible(loginSubmitLocators(page), 8000);
    if (submit) {
      await submit.click({ timeout: 8000 });
      return;
    }
  }
  const desk = await isDeskPage(page);
  const names = clickNames(target);
  // List/card names are often not buttons. Prefer a row match before spending
  // the full timeout on toolbar links that will never contain this label.
  if (await clickListedItem(page, names, 2_000)) return;
  const found = await firstVisible(
    clickLocators(page, names, desk, isSignInTarget(target)),
    6_000,
  );
  if (found) {
    await found.click({ timeout: 8000 });
    return;
  }
  if (await clickListedItem(page, names, 10_000)) return;
  throw new Error(await missingControl("click", target, page));
}

/**
 * Table cells, cards, and list rows are not buttons. Match the visible name
 * even when the cell also shows a status or amount, then click that row.
 */
async function clickListedItem(page: Page, names: string[], timeout: number) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const name of names) {
      if (await clickTextOnce(page, name)) return true;
    }
    if (await clickNamedRow(page, names)) return true;
    await sleep(250);
  }
  return false;
}

async function clickTextOnce(page: Page, name: string) {
  const exact = new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, "i");
  const contains = new RegExp(escapeRegExp(name), "i");
  const cells = page
    .locator("td, th, [role='cell'], [role='gridcell'], [role='rowheader']")
    .filter({ hasText: exact })
    .filter({ visible: true });
  const looseCells = page
    .locator("td, th, [role='cell'], [role='gridcell'], [role='rowheader']")
    .filter({ hasText: contains })
    .filter({ visible: true });
  const hit = (await cells.count()) > 0 ? cells.first() : (await looseCells.count()) > 0 ? looseCells.first() : null;
  if (hit) {
    const row = await rowAround(hit);
    await hit.scrollIntoViewIfNeeded().catch(() => undefined);
    try {
      await hit.click({ timeout: 4000 });
      return true;
    } catch {
      if (row) {
        const action = row
          .getByRole("link")
          .or(row.getByRole("button"))
          .filter({ hasText: /^(view|open|details|show)$/i })
          .first();
        if ((await action.count()) > 0) {
          await action.click({ timeout: 4000 });
          return true;
        }
        await row.click({ timeout: 4000 });
        return true;
      }
    }
  }

  const text = page.getByText(name, { exact: true }).filter({ visible: true });
  if ((await text.count()) > 0) {
    const node = text.first();
    await node.scrollIntoViewIfNeeded().catch(() => undefined);
    await node.click({ timeout: 4000 });
    return true;
  }
  return false;
}

/** Cards / custom lists: smallest visible node whose text or href contains the name. */
async function clickNamedRow(page: Page, names: string[]) {
  const found = await page
    .evaluate((needles) => {
      const fold = (value: string) =>
        value
          .normalize("NFKC")
          .replace(/[“”"']/g, "")
          .replace(/[.,]/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .toLowerCase();
      const wants = needles.map(fold).filter((item) => item.length > 1);
      document
        .querySelectorAll("[data-probe-click]")
        .forEach((el) => el.removeAttribute("data-probe-click"));
      if (!wants.length) return false;
      const hasName = (text: string) => wants.some((want) => fold(text).includes(want));
      let best: HTMLElement | null = null;
      let bestLen = Infinity;
      for (const node of document.querySelectorAll<HTMLElement>("body *")) {
        const rect = node.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const label = `${node.innerText || ""} ${node.getAttribute("aria-label") || ""}`;
        if (!hasName(label) || label.length > 280) continue;
        if (label.length < bestLen) {
          best = node;
          bestLen = label.length;
        }
      }
      if (!best) {
        for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
          const href = decodeURIComponent(link.getAttribute("href") || "").replace(/\+/g, " ");
          if (!hasName(href)) continue;
          const rect = link.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          best = link;
          break;
        }
      }
      if (!best) return false;
      const host =
        best.closest<HTMLElement>(
          "a, button, [role='link'], [role='button'], [role='row'], tr, [role='listitem'], li, .list-row, .list-item",
        ) ?? best;
      host.setAttribute("data-probe-click", "1");
      return true;
    }, names)
    .catch(() => false);
  if (!found) return false;
  const row = page.locator('[data-probe-click="1"]').first();
  await row.scrollIntoViewIfNeeded().catch(() => undefined);
  await row.click({ timeout: 4000 });
  return true;
}

async function rowAround(cell: Locator) {
  for (const selector of [
    "xpath=ancestor::tr[1]",
    "xpath=ancestor::*[@role='row'][1]",
  ]) {
    const row = cell.locator(selector);
    if ((await row.count()) > 0) return row.first();
  }
  return null;
}

function loginSubmitLocators(page: Page) {
  return [
    page.locator("button.btn-login"),
    page.locator(
      "form.form-signin button[type='submit'], form.form-login button[type='submit']",
    ),
    page.locator(
      "form.form-signin input[type='submit'], form.form-login input[type='submit']",
    ),
    page.getByRole("button", { name: /^(sign in|log in|login|logon)$/i }),
    page.locator("form button[type='submit']"),
  ];
}

function clickLocators(
  page: Page,
  names: string[],
  desk: boolean,
  signIn: boolean,
) {
  const exact = names.flatMap((name) => [
    page.getByRole("button", { name, exact: true }),
    ...(signIn
      ? []
      : [
          page.getByRole("link", { name, exact: true }),
          page.getByRole("menuitem", { name, exact: true }),
          page.getByLabel(name, { exact: true }),
        ]),
    page
      .locator("button, [role='button']")
      .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, "i") }),
  ]);
  const deskOnly = desk
    ? [
        ...names.flatMap((name) => [
          page.getByRole("tab", { name, exact: true }),
          formTabLocator(page).filter({
            hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, "i"),
          }),
          page.locator(
            `button[data-label="${cssEscape(name)}" i], a[data-label="${cssEscape(name)}" i]`,
          ),
          page.locator(`[data-action="${cssEscape(toSnake(name))}" i]`),
        ]),
        ...(names.some((name) => normalizeName(name) === "save")
          ? [
              page.locator("button.primary-action, .standard-actions .btn-primary"),
              page.locator('[data-label="Save"]'),
            ]
          : []),
      ]
    : [];
  const loose = names.flatMap((name) => [
    page.getByRole("button", { name, exact: false }),
    ...(signIn
      ? []
      : [
          page.getByRole("tab", { name, exact: false }),
          formTabLocator(page).filter({
            hasText: new RegExp(escapeRegExp(name), "i"),
          }),
          page.getByRole("link", { name, exact: false }),
          page.getByRole("menuitem", { name, exact: false }),
          page.getByLabel(name, { exact: false }),
        ]),
  ]);
  return [...exact, ...deskOnly, ...loose];
}

async function seeTarget(
  page: Page,
  target: string,
  value?: string,
  exact = false,
) {
  const desk = (await isDeskPage(page)) && !isLoginUrl(page.url());
  const names = fieldNames(target);
  const started = Date.now();
  let found = false;
  let lastActual = "";
  let headingOnly = false;
  let matched: Locator | null = null;

  const check = async () => {
    const locator = await locateSee(page, names, desk, value);
    if (!locator) return "miss" as const;
    found = true;
    matched = locator;
    if (value === undefined) return "ok" as const;
    if (await isSectionHead(locator)) {
      headingOnly = true;
      return "heading" as const;
    }
    lastActual = await readFieldValue(locator);
    if (!lastActual) {
      lastActual = (await locator.innerText().catch(() => "")).replace(/\s+/g, " ").trim();
    }
    headingOnly = false;
    return valuesMatch(lastActual, value, exact) ? ("ok" as const) : ("wrong" as const);
  };

  while (Date.now() - started < 20_000) {
    let result = await check();
    if (result === "ok") {
      await showField(matched);
      return;
    }
    if ((result === "miss" || result === "heading") && desk) {
      const tabs = formTabLocator(page);
      const count = await tabs.count().catch(() => 0);
      for (let index = 0; index < count; index += 1) {
        const tab = tabs.nth(index);
        if (!(await tab.isVisible().catch(() => false))) continue;
        await tab.click({ timeout: 3000 }).catch(() => undefined);
        await sleep(450);
        result = await check();
        if (result === "ok") {
          await showField(matched);
          return;
        }
      }
    }
    await sleep(250);
  }
  // Failed: still bring the field on screen so the shot shows what was read.
  await showField(matched);
  if (!found) {
    throw new Error(await missingControl("see", target, page));
  }
  if (headingOnly) {
    throw new Error(
      `“${target}” is a heading, not a field. Use see ${quoteIfNeeded(target)} is <value> on the control name.`,
    );
  }
  if (isSecretField(target)) {
    const held = lastActual
      ? `holds a different ${lastActual.length}-character value`
      : "is empty";
    throw new Error(
      `“${target}” ${held}; the expected value has ${value?.length ?? 0} characters. Values are hidden because the field is a secret.`,
    );
  }
  throw new Error(
    exact
      ? `“${target}” is “${lastActual || "(empty)"}”, which is not exactly “${value}”.`
      : `“${target}” is “${lastActual || "(empty)"}”, not “${value}”.`,
  );
}

/**
 * Scrolls a checked field into the middle of the viewport, label included,
 * so the step screenshot shows what was read. Best effort and quick.
 */
async function showField(locator: Locator | null) {
  if (!locator) return;
  // Frappe animates its own scrolls (tab switch, form refresh) for a few
  // hundred ms and those frames override a one-shot scrollIntoView, so keep
  // re-scrolling until the field is seen sitting inside the viewport twice
  // in a row.
  let settled = 0;
  for (let attempt = 0; attempt < 10 && settled < 2; attempt += 1) {
    const inView = await locator
      .evaluate(
        (el) => {
          const host =
            (el as HTMLElement).closest<HTMLElement>(
              ".frappe-control, .form-group, .grid-row, tr, li",
            ) ?? (el as HTMLElement);
          const box = host.getBoundingClientRect();
          const height = window.innerHeight || document.documentElement.clientHeight;
          const visible = box.top >= 0 && box.bottom <= height && box.height > 0;
          if (!visible) {
            host.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
          }
          return visible;
        },
        undefined,
        { timeout: 1000 },
      )
      .catch(() => null);
    if (inView === null) {
      await locator.scrollIntoViewIfNeeded({ timeout: 1000 }).catch(() => undefined);
      break;
    }
    settled = inView ? settled + 1 : 0;
    await sleep(150);
  }
}

async function locateSee(
  page: Page,
  names: string[],
  desk: boolean,
  value?: string,
) {
  if (desk) {
    const controls = deskControlLocators(page, names);
    const visibleControl = await firstMatch(controls, true);
    if (visibleControl && !(await isSectionHead(visibleControl))) {
      return visibleControl;
    }
    const attachedControl = await firstMatch(controls, false);
    if (attachedControl && !(await isSectionHead(attachedControl))) {
      return attachedControl;
    }
  }
  const purpose = fieldPurpose(names[0] ?? "");
  const fields = fillLocators(page, names, desk, purpose);
  const visible = await firstMatch(fields, true);
  if (visible && !(await isSectionHead(visible))) return visible;
  const attached = await firstMatch(fields, false);
  if (attached && !(await isSectionHead(attached))) return attached;
  if (value !== undefined) {
    return locateLabeledValue(page, names, value);
  }
  const overdueLimit = parseOverdueUnderDays(names[0] ?? "");
  if (overdueLimit !== null) {
    const overdue = await locateOverdueUnderDays(page, overdueLimit);
    if (overdue) return overdue;
  }
  const landmark = await firstMatch(seeLandmarks(page, names), true);
  if (landmark) return landmark;
  const phrase = await locateVisiblePhrase(page, names[0] ?? "");
  if (phrase) return phrase;
  return locateByShownValue(page, names);
}

function deskControlLocators(page: Page, names: string[]) {
  return deskHosts(page, names).flatMap((host) => [
    host.locator("select"),
    host.locator('input:not([type="hidden"]), textarea'),
    host,
  ]);
}

const FRAPPE_CONTROL_ANCESTOR =
  'xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " frappe-control ")][1]';

function deskHosts(page: Page, names: string[]): Locator[] {
  const snakes = [...new Set(names.map(toSnake).filter(Boolean))];
  const labels = [...new Set(names.map(normalizeName).filter(Boolean))];
  const byName = snakes.flatMap((snake) => {
    const host = `[data-fieldname="${cssEscape(snake)}"]`;
    // A closed row keeps its (hidden) control in the DOM, so take the last
    // *visible* match: the static cell when closed, the input when open.
    return [
      page.locator(`.grid-body .grid-row.editable-row ${host}`),
      page.locator(`.grid-body .grid-row ${host}`).filter({ visible: true }).last(),
      page.locator(host),
    ];
  });
  const byLabel = labels.map((label) =>
    page
      .locator(".control-label")
      .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(label)}\\s*\\*?\\s*$`, "i") })
      .locator(FRAPPE_CONTROL_ANCESTOR),
  );
  return [...byName, ...byLabel];
}

async function locateByShownValue(page: Page, names: string[]) {
  const wanted = names
    .map((name) => name.replace(/\s+/g, " ").trim().toLowerCase())
    .filter((name) => name.length > 1);
  if (wanted.length === 0) return null;
  const fieldname = await page
    .evaluate((needles) => {
      const fold = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
      const matches = (actual: string) => {
        const have = fold(actual);
        if (!have) return false;
        return needles.some(
          (want) => have === want || have.includes(want) || want.includes(have),
        );
      };
      const read = (el: Element) => {
        const host =
          ((el as HTMLElement).closest(
            "[data-fieldname], .frappe-control",
          ) as HTMLElement | null) ?? (el as HTMLElement);
        const box = host.querySelector("select");
        const input = host.querySelector(
          "input:not([type='hidden']), textarea",
        ) as HTMLInputElement | HTMLTextAreaElement | null;
        let selectText = "";
        if (box instanceof HTMLSelectElement) {
          const opt = box.selectedOptions[0];
          selectText = (opt?.text || box.value || "").replace(/\s+/g, " ").trim();
          const style = getComputedStyle(box);
          const hidden =
            !box.offsetParent ||
            style.display === "none" ||
            style.visibility === "hidden";
          if (selectText && !hidden) return selectText;
        }
        if (
          input instanceof HTMLInputElement &&
          (input.type === "checkbox" || input.type === "radio")
        ) {
          return input.checked ? "1" : "0";
        }
        const typed = (input?.value || "").replace(/\s+/g, " ").trim();
        if (typed) return typed;
        if (selectText) return selectText;
        const data = host.getAttribute("data-value");
        if (data) return data.replace(/\s+/g, " ").trim();
        const shown = host.querySelector(
          ".control-value, .like-disabled-input, .static-area",
        );
        if (shown) return (shown.textContent || "").replace(/\s+/g, " ").trim();
        return "";
      };
      const hosts = document.querySelectorAll(
        "[data-fieldname], .frappe-control, select",
      );
      for (const host of hosts) {
        if (!matches(read(host))) continue;
        const named =
          (host as HTMLElement).getAttribute("data-fieldname") ||
          (host.closest("[data-fieldname]") as HTMLElement | null)?.getAttribute(
            "data-fieldname",
          );
        if (named) return named;
      }
      return "";
    }, wanted)
    .catch(() => "");
  if (!fieldname) return null;
  return page.locator(`[data-fieldname="${cssEscape(fieldname)}"]`).first();
}

function seeLandmarks(page: Page, names: string[]) {
  return names.flatMap((name) => {
    const exact = new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, "i");
    const loose = new RegExp(escapeRegExp(name), "i");
    return [
      page.locator(".control-label, .label-area, label").filter({ hasText: exact }),
      page.locator(".section-head").filter({ hasText: loose }),
      page.getByText(name, { exact: true }),
      page.getByText(loose),
      page.locator("body").filter({ hasText: loose }),
    ];
  });
}

/** Bare `see` on a multi-word phrase: match visible copy even when Playwright splits nodes. */
async function locateVisiblePhrase(page: Page, phrase: string) {
  if (!phrase.includes(" ") || phrase.length < 4) return null;
  const found = await page
    .evaluate((needle) => {
      const fold = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
      const want = fold(needle);
      document
        .querySelectorAll("[data-probe-see]")
        .forEach((el) => el.removeAttribute("data-probe-see"));
      const words = want.split(" ").filter(Boolean);
      const loose = new RegExp(
        words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"),
        "i",
      );
      let best: Element | null = null;
      let bestLen = Infinity;
      for (const el of document.querySelectorAll("body *")) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const text = fold((el as HTMLElement).innerText || "");
        if (!text || text.length > 400) continue;
        if (text.includes(want) || loose.test(text)) {
          if (text.length < bestLen) {
            best = el;
            bestLen = text.length;
          }
        }
      }
      const body = fold(document.body.innerText || "");
      if (!best && (body.includes(want) || loose.test(body))) {
        best = document.body;
      }
      if (!best) return false;
      best.setAttribute("data-probe-see", "1");
      return true;
    }, phrase)
    .catch(() => false);
  if (!found) return null;
  return page.locator('[data-probe-see="1"]').first();
}

function parseOverdueUnderDays(target: string) {
  const match = normalizeName(target).match(/^overdue under (\d+) days?$/);
  return match ? Number(match[1]) : null;
}

/**
 * `see overdue under 30 days` passes when the page shows an overdue count within
 * the limit (e.g. "6d overdue", "Oldest overdue: 6 days"), not only the literal phrase.
 */
async function locateOverdueUnderDays(page: Page, maxDays: number) {
  const found = await page
    .evaluate((limit) => {
      const fold = (value: string) =>
        value.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
      document
        .querySelectorAll("[data-probe-see]")
        .forEach((el) => el.removeAttribute("data-probe-see"));
      const patterns = [
        /(\d+)\s*d\s*overdue/gi,
        /oldest overdue[^0-9]{0,24}(\d+)\s*days?/gi,
        /(\d+)\s*days?\s*overdue/gi,
        /overdue[^0-9]{0,24}(\d+)\s*days?/gi,
        /(\d+)\s*days?\s*(?:past\s+)?due/gi,
      ];
      const matchesLimit = (text: string) => {
        const hay = fold(text);
        if (!hay) return false;
        for (const pattern of patterns) {
          pattern.lastIndex = 0;
          for (const match of hay.matchAll(pattern)) {
            const days = Number(match[1]);
            if (days > 0 && days <= limit) return true;
          }
        }
        return false;
      };
      const bodyText = document.body.innerText || "";
      if (matchesLimit(bodyText)) {
        let best: Element | null = null;
        let bestLen = Infinity;
        for (const el of document.querySelectorAll("body *")) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          const text = (el as HTMLElement).innerText || "";
          if (!text || text.length > 320) continue;
          if (!matchesLimit(text)) continue;
          if (text.length < bestLen) {
            best = el;
            bestLen = text.length;
          }
        }
        (best ?? document.body).setAttribute("data-probe-see", "1");
        return true;
      }
      return false;
    }, maxDays)
    .catch(() => false);
  if (!found) return null;
  return page.locator('[data-probe-see="1"]').first();
}

/** Smallest visible node that contains both the label and the expected value. */
async function locateLabeledValue(page: Page, names: string[], value: string) {
  const found = await page
    .evaluate(
      ({ labels, value: expected }) => {
        const fold = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
        const wants = labels.map(fold).filter((item) => item.length > 0);
        const wantVal = fold(expected);
        if (!wants.length || !wantVal) return false;
        const nodes = document.querySelectorAll<HTMLElement>("body *");
        let best: HTMLElement | null = null;
        let bestLen = Infinity;
        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
          const text = fold(el.innerText || "");
          if (!text || text.length > 280) continue;
          if (!wants.some((want) => text.includes(want))) continue;
          if (!text.includes(wantVal)) continue;
          if (text.length < bestLen) {
            best = el;
            bestLen = text.length;
          }
        }
        document
          .querySelectorAll("[data-probe-see]")
          .forEach((el) => el.removeAttribute("data-probe-see"));
        if (!best) return false;
        best.setAttribute("data-probe-see", "1");
        return true;
      },
      { labels: names, value },
    )
    .catch(() => false);
  if (!found) return null;
  const loc = page.locator("[data-probe-see='1']").first();
  return (await loc.count()) > 0 ? loc : null;
}

async function firstMatch(locators: Locator[], visibleOnly: boolean) {
  for (const locator of locators) {
    const match = visibleOnly ? locator.filter({ visible: true }) : locator;
    if ((await match.count().catch(() => 0)) > 0) return match.first();
  }
  return null;
}

async function isSectionHead(locator: Locator) {
  return locator
    .evaluate((el) => {
      const node = el as HTMLElement;
      if (node.classList.contains("section-head")) return true;
      return Boolean(
        node.closest(".section-head") && !node.closest("[data-fieldname]"),
      );
    })
    .catch(() => false);
}

async function readFieldValue(locator: Locator) {
  return locator.evaluate((el) => {
    const host =
      ((el as HTMLElement).closest(
        "[data-fieldname], .frappe-control",
      ) as HTMLElement | null) ?? (el as HTMLElement);
    const box = host.querySelector("select");
    const input = host.querySelector(
      "input:not([type='hidden']), textarea",
    ) as HTMLInputElement | HTMLTextAreaElement | null;
    let selectText = "";
    if (box instanceof HTMLSelectElement) {
      const opt = box.selectedOptions[0];
      selectText = (opt?.text || box.value || "").replace(/\s+/g, " ").trim();
      const style = getComputedStyle(box);
      const hidden =
        !box.offsetParent ||
        style.display === "none" ||
        style.visibility === "hidden";
      if (selectText && !hidden) return selectText;
    }
    if (
      input instanceof HTMLInputElement &&
      (input.type === "checkbox" || input.type === "radio")
    ) {
      return input.checked ? "1" : "0";
    }
    const typed = (input?.value || "").replace(/\s+/g, " ").trim();
    if (typed) return typed;
    if (selectText) return selectText;
    const data = host.getAttribute("data-value");
    if (data) return data.replace(/\s+/g, " ").trim();
    const shown = host.querySelector(
      ".control-value, .like-disabled-input, .static-area",
    );
    if (shown) return (shown.textContent || "").replace(/\s+/g, " ").trim();
    if (el instanceof HTMLSelectElement) {
      return (el.selectedOptions[0]?.text || el.value || "")
        .replace(/\s+/g, " ")
        .trim();
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      return (el.value || "").replace(/\s+/g, " ").trim();
    }
    return "";
  });
}

/**
 * Loose by default: whitespace and case are ignored and a contained match
 * passes (“Clev” against “Clev Santos”). `exact` keeps the whitespace/case
 * folding but requires the whole value — used when both sides are real data.
 */
function valuesMatch(actual: string, expected: string, exact = false) {
  const have = actual.replace(/\s+/g, " ").trim().toLowerCase();
  const want = expected.replace(/\s+/g, " ").trim().toLowerCase();
  if (!want) return !have;
  if (have === want) return true;
  if (exact) return false;
  if (have.includes(want) || want.includes(have)) return true;
  const yes = ["1", "true", "yes", "on", "checked"];
  const no = ["0", "false", "no", "off", "unchecked", ""];
  if (yes.includes(want) && yes.includes(have)) return true;
  if (no.includes(want) && no.includes(have)) return true;
  return false;
}

async function uploadTarget(page: Page, target: string, filePath: string) {
  const resolved = await resolveLocalFile(filePath);
  const desk = (await isDeskPage(page)) && !isLoginUrl(page.url());
  if (await tryUpload(page, target, resolved, desk, desk ? 2500 : 8000)) return;
  if (desk) {
    const uploaded = await searchDeskTabs(page, true, async () =>
      tryUpload(page, target, resolved, true, 1200),
    );
    if (uploaded) return;
  }
  throw new Error(await missingControl("upload", target, page));
}

async function tryUpload(
  page: Page,
  target: string,
  filePath: string,
  desk: boolean,
  timeout: number,
) {
  const names = fieldNames(target);
  const input = await firstExisting(fileLocators(page, names, desk), timeout);
  if (input) {
    await attachFile(page, input, filePath);
    return true;
  }
  if (await openAttachControl(page, names, desk)) {
    const afterClick = await firstExisting(
      [
        page.locator(".modal input[type='file']"),
        page.locator("[role='dialog'] input[type='file']"),
        page.locator(".file-uploader input[type='file']"),
        ...fileLocators(page, names, desk),
        page.locator("input[type='file']"),
      ],
      4000,
    );
    if (afterClick) {
      await attachFile(page, afterClick, filePath);
      return true;
    }
  }
  return false;
}

function fileLocators(page: Page, names: string[], desk: boolean) {
  const byAttr = names.flatMap((name) => [
    page.locator(
      `input[type="file"][name="${cssEscape(name)}" i], input[type="file"][id="${cssEscape(name)}" i], input[type="file"][aria-label="${cssEscape(name)}" i]`,
    ),
    page.getByLabel(name, { exact: true }).locator("input[type='file']"),
    page
      .locator("label")
      .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*\\*?\\s*$`, "i") })
      .locator("xpath=ancestor::*[self::label or contains(@class,'form-group') or contains(@class,'frappe-control')][1]")
      .locator("input[type='file']"),
  ]);
  const deskFiles = desk
    ? deskHosts(page, names).map((host) => host.locator("input[type='file']"))
    : [];
  const loose = names.flatMap((name) => [
    page.getByLabel(name, { exact: false }).locator("input[type='file']"),
    page
      .locator(".frappe-control, .form-group")
      .filter({ hasText: new RegExp(escapeRegExp(name), "i") })
      .locator("input[type='file']"),
  ]);
  return [...byAttr, ...deskFiles, ...loose];
}

async function openAttachControl(page: Page, names: string[], desk: boolean) {
  const hosts = desk ? deskHosts(page, names) : [];
  const buttons = [
    ...hosts.flatMap((host) => [
      host.getByRole("button", { name: /attach|upload|choose|browse|select file/i }),
      host.locator(
        ".btn-attach, .btn-file-upload, .attached-file, [data-action='attach']",
      ),
    ]),
    ...names.flatMap((name) => [
      page.getByRole("button", {
        name: new RegExp(
          `(attach|upload|choose file|browse).{0,24}${escapeRegExp(name)}|${escapeRegExp(name)}.{0,24}(attach|upload|choose file|browse)`,
          "i",
        ),
      }),
    ]),
  ];
  for (const button of buttons) {
    const visible = button.filter({ visible: true });
    if ((await visible.count().catch(() => 0)) === 0) continue;
    await visible.first().click({ timeout: 3000 }).catch(() => undefined);
    await sleep(400);
    return true;
  }
  return false;
}

async function attachFile(page: Page, input: Locator, filePath: string) {
  await input.setInputFiles(filePath);
  await sleep(400);
  const modal = page.locator(".modal, [role='dialog']").filter({ visible: true });
  if ((await modal.count().catch(() => 0)) === 0) return;
  const confirm = modal.getByRole("button", { name: /^(upload|attach)$/i });
  if ((await confirm.count().catch(() => 0)) === 0) return;
  await confirm.first().click({ timeout: 3000 }).catch(() => undefined);
  await sleep(400);
}

async function firstExisting(locators: Locator[], timeout: number) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const locator of locators) {
      if ((await locator.count().catch(() => 0)) > 0) return locator.first();
    }
    await sleep(120);
  }
  return null;
}

async function resolveLocalFile(raw: string) {
  let value = raw.trim();
  if (!value) throw new Error("upload needs a file path.");
  if (/^https?:\/\//i.test(value)) {
    throw new Error("upload needs a file on this computer, not a URL.");
  }
  if (value.startsWith("file://")) {
    value = fileURLToPath(value);
  }
  const resolved = path.resolve(value);
  try {
    const info = await stat(resolved);
    if (!info.isFile()) throw new Error(`“${resolved}” is not a file.`);
    await access(resolved, constants.R_OK);
  } catch (error) {
    if (error instanceof Error && error.message.includes("not a file")) throw error;
    throw new Error(
      `File not found: ${resolved}. Use the full path, quoted if it has spaces (upload Attachment "C:\\docs\\invoice.pdf").`,
    );
  }
  return resolved;
}

async function fillTarget(page: Page, target: string, value: string) {
  if (looksLikeSelector(target)) {
    await setFieldValue(
      page,
      page.locator(target).first(),
      value,
      await isDeskPage(page),
    );
    return;
  }
  const desk = (await isDeskPage(page)) && !isLoginUrl(page.url());
  if (await tryFill(page, target, value, desk, desk ? 2500 : 8000)) return;
  if (desk) {
    const locators = fillLocators(page, fieldNames(target), desk, fieldPurpose(target));
    const filled = await searchDeskTabs(page, true, async () => {
      const next = await firstVisible(locators, 1200);
      if (!next) return false;
      await setFieldValue(page, next, value, true);
      return true;
    });
    if (filled) return;
  }
  // `fill Doctype Tellering v2` parses as field “Doctype Tellering”, value
  // “v2”. When no such field exists, move trailing words of the field into
  // the value and try again before giving up.
  for (const split of alternateSplits(target, value)) {
    if (await tryFill(page, split.target, split.value, desk, 1500)) return;
  }
  throw new Error(await missingControl("fill", target, page));
}

async function tryFill(
  page: Page,
  target: string,
  value: string,
  desk: boolean,
  timeout: number,
) {
  const locators = fillLocators(page, fieldNames(target), desk, fieldPurpose(target));
  const found = await firstVisible(locators, timeout);
  if (!found) return false;
  await setFieldValue(page, found, value, desk);
  return true;
}

function alternateSplits(target: string, value: string) {
  const words = target.trim().split(/\s+/);
  const splits: { target: string; value: string }[] = [];
  for (let keep = words.length - 1; keep >= 1; keep -= 1) {
    splits.push({
      target: words.slice(0, keep).join(" "),
      value: [...words.slice(keep), value].join(" ").trim(),
    });
  }
  return splits;
}

function fillLocators(
  page: Page,
  names: string[],
  desk: boolean,
  purpose: "user" | "password" | null,
) {
  const exact = names.flatMap((name) => [
    page.getByLabel(name, { exact: true }),
    page.getByPlaceholder(name, { exact: true }),
    page.getByRole("textbox", { name, exact: true }),
    page.getByRole("combobox", { name, exact: true }),
    page.locator(`input[name="${cssEscape(name)}" i], input[id="${cssEscape(name)}" i]`),
    page.locator(`select[name="${cssEscape(name)}" i], select[id="${cssEscape(name)}" i]`),
  ]);
  const deskFields = desk
    ? deskHosts(page, names).flatMap((host) => [
        host.locator('input:not([type="hidden"]), textarea'),
        host,
        host.locator("select"),
      ])
    : [];
  const aliases: Locator[] = [];
  if (purpose === "user") {
    aliases.push(
      page.locator('input[autocomplete="username"]'),
      page.locator('form.form-login input[type="text"], form.form-signin input[type="text"]'),
    );
  }
  if (purpose === "password") {
    aliases.push(
      page.locator('input[autocomplete="current-password"]'),
      page.locator('input[type="password"]'),
    );
  }
  const loose = names.flatMap((name) => [
    page.getByLabel(name, { exact: false }),
    page.getByPlaceholder(name, { exact: false }),
    page.getByRole("textbox", { name, exact: false }),
    page.getByRole("combobox", { name, exact: false }),
  ]);
  return [...exact, ...deskFields, ...aliases, ...loose];
}

async function setFieldValue(
  page: Page,
  locator: Locator,
  value: string,
  desk: boolean,
) {
  const ownTag = await locator.evaluate((el) => el.tagName.toLowerCase()).catch(() => "");
  const select = ownTag === "select" ? locator : locator.locator("select").first();
  const nestedInput = locator.locator("input:not([type='hidden']), textarea").first();
  const input = ownTag === "input" || ownTag === "textarea" ? locator : nestedInput;
  const selectCount = await select.count().catch(() => 0);
  const selectOpen =
    selectCount > 0 &&
    (await select.isVisible().catch(() => false)) &&
    (await select.isEnabled().catch(() => false));

  if (selectOpen && (await chooseNativeSelect(select, value))) {
    return;
  }

  const inputReady =
    ownTag === "input" ||
    ownTag === "textarea" ||
    (await nestedInput.count().catch(() => 0)) > 0;
  if (inputReady && (await input.isVisible().catch(() => false))) {
    await fillOpenControl(page, input, value, desk);
    return;
  }

  if (selectCount > 0 && (await setSelectByScript(select, value))) {
    return;
  }

  await locator.click({ timeout: 4000 }).catch(() => undefined);
  // A child-table cell only renders its control once clicked; the row opens
  // for editing and the input appears inside the same cell.
  const opened = await firstVisible(
    [select, locator.locator("input:not([type='hidden']), textarea")],
    1500,
  );
  if (opened) {
    const tag = await opened.evaluate((el) => el.tagName.toLowerCase()).catch(() => "");
    if (tag === "select") {
      if (await chooseNativeSelect(opened, value)) return;
    } else {
      await fillOpenControl(page, opened, value, desk);
      return;
    }
  }
  if (await pickDropdownOption(page, value, 2000, desk)) {
    return;
  }

  if (selectCount > 0) {
    throw new Error(
      `Could not choose “${value}” on this field. Use an option that exists in the list.`,
    );
  }
}

async function fillOpenControl(
  page: Page,
  input: Locator,
  value: string,
  desk: boolean,
) {
  await input.click({ timeout: 8000 });
  const locked = await input
    .evaluate((el) => {
      const node = el as HTMLInputElement;
      return Boolean(node.readOnly || node.disabled);
    })
    .catch(() => false);
  if (!locked) {
    await input.fill(value, { timeout: 3000 });
  }
  const dropdown = locked || (await isDropdownControl(input));
  if (dropdown) {
    if (await pickDropdownOption(page, value, 2500, desk)) {
      return;
    }
    if (locked) {
      throw new Error(
        `Could not choose “${value}” on this field. Use an option that exists in the list.`,
      );
    }
    return;
  }
  await pickDropdownOption(page, value, 0, desk);
}

async function chooseNativeSelect(box: Locator, value: string) {
  const timeout = 300;
  try {
    await box.selectOption({ label: value }, { timeout });
    return true;
  } catch {
    /* try value, then a scripted match */
  }
  try {
    await box.selectOption({ value }, { timeout });
    return true;
  } catch {
    /* try a fuzzy option next */
  }
  const matched = await matchSelectValue(box, value);
  if (matched == null) return false;
  try {
    await box.selectOption(matched, { timeout, force: true });
    return true;
  } catch {
    return setSelectByScript(box, value);
  }
}

async function matchSelectValue(box: Locator, value: string) {
  return box.evaluate((el, want) => {
    const select = el as HTMLSelectElement;
    const hit = [...select.options].find((option) => {
      const label = option.text.trim().toLowerCase();
      const code = option.value.trim().toLowerCase();
      if (!label && !code) return false;
      return label === want || code === want || label.includes(want);
    });
    return hit?.value ?? null;
  }, value.trim().toLowerCase());
}

async function setSelectByScript(box: Locator, value: string) {
  return box.evaluate((el, want) => {
    const select = el as HTMLSelectElement;
    const hit = [...select.options].find((option) => {
      const label = option.text.trim().toLowerCase();
      const code = option.value.trim().toLowerCase();
      if (!label && !code) return false;
      return label === want || code === want || label.includes(want);
    });
    if (!hit) return false;
    select.value = hit.value;
    select.dispatchEvent(new Event("input", { bubbles: true }));
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }, value.trim().toLowerCase());
}

async function isDropdownControl(input: Locator) {
  return input
    .evaluate((el) => {
      const host = el.closest(
        "[data-fieldtype], [data-fieldname], .frappe-control",
      ) as HTMLElement | null;
      const type = (
        host?.getAttribute("data-fieldtype") ||
        el.getAttribute("role") ||
        ""
      ).toLowerCase();
      if (["select", "link", "autocomplete", "dynamic_link"].includes(type)) {
        return true;
      }
      if (el.getAttribute("role") === "combobox") return true;
      if (el.getAttribute("aria-haspopup") === "listbox") return true;
      if (host?.querySelector("select")) return true;
      return false;
    })
    .catch(() => false);
}

function optionLocators(page: Page, value: string, desk: boolean) {
  const match = new RegExp(escapeRegExp(value), "i");
  const generic = [
    page.getByRole("option", { name: match }),
    page.locator("[role='listbox'] [role='option']").filter({ hasText: match }),
  ];
  if (!desk) return generic;
  return [
    ...generic,
    page
      .locator(".awesomplete li, .ui-menu-item, .dropdown-menu li, .link-field li")
      .filter({ hasText: match }),
  ];
}

async function pickDropdownOption(
  page: Page,
  value: string,
  timeout: number,
  desk: boolean,
) {
  const locators = optionLocators(page, value, desk);
  if (timeout <= 0) {
    for (const locator of locators) {
      if ((await visibleCount(locator)) > 0) {
        await locator.first().click({ timeout: 2000 });
        return true;
      }
    }
    return false;
  }
  const found = await firstVisible(locators, timeout);
  if (!found) return false;
  await found.click({ timeout: 3000 });
  return true;
}

async function isDeskPage(page: Page) {
  if (isLoginUrl(page.url())) return false;
  return page
    .evaluate(() => {
      const frappe = (window as unknown as { frappe?: unknown }).frappe;
      if (frappe) return true;
      return Boolean(
        document.querySelector(
          ".frappe-control, body.desk, .desk-sidebar, .page-container[data-page-container]",
        ),
      );
    })
    .catch(() => false);
}

function formTabLocator(page: Page) {
  return page.locator(
    [
      ".form-layout .form-tabs .nav-link",
      ".form-tabs-list .nav-link",
      ".form-tabs .nav-link",
      ".form-tabs .form-tab",
      ".form-page .nav-tabs .nav-link",
    ].join(", "),
  );
}

async function searchDeskTabs(
  page: Page,
  desk: boolean,
  visit: () => Promise<boolean>,
) {
  if (await visit()) return true;
  if (!desk) return false;
  const tabs = formTabLocator(page);
  const count = await tabs.count().catch(() => 0);
  for (let index = 0; index < count; index += 1) {
    const tab = tabs.nth(index);
    if (!(await tab.isVisible().catch(() => false))) continue;
    await tab.click({ timeout: 3000 }).catch(() => undefined);
    await sleep(450);
    if (await visit()) return true;
  }
  return false;
}

async function firstVisible(locators: Locator[], timeout: number) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const locator of locators) {
      const visible = locator.filter({ visible: true });
      if ((await visible.count()) > 0) return visible.first();
    }
    await sleep(200);
  }
  return null;
}

function clickNames(target: string): string[] {
  const names = new Set<string>([
    target,
    normalizeName(target),
    humanize(target),
    ...synonyms(target, "click"),
  ]);
  return [...names].filter(Boolean);
}

function fieldNames(target: string): string[] {
  const names = new Set<string>([
    target,
    normalizeName(target),
    toSnake(target),
    humanize(target),
    ...synonyms(target, "fill"),
  ]);
  return [...names].filter(Boolean);
}

function synonyms(target: string, kind: "fill" | "click"): string[] {
  const key = normalizeName(target);
  const groups =
    kind === "fill"
      ? [
          [
            "username",
            "user name",
            "user",
            "email",
            "email address",
            "id number",
            "login",
          ],
          ["password", "passwd", "passcode"],
        ]
      : [["sign in", "signin", "log in", "login", "logon"]];
  const group = groups.find((items) => items.includes(key));
  return (group ?? []).filter((name) => name !== key);
}

function toSnake(value: string) {
  return normalizeName(value).replace(/\s+/g, "_");
}

function humanize(value: string) {
  return normalizeName(value).replace(/\b\w/g, (char) => char.toUpperCase());
}

function fieldPurpose(target: string): "user" | "password" | null {
  const key = normalizeName(target);
  if (["username", "user name", "user", "email", "email address", "id number", "login"].includes(key)) {
    return "user";
  }
  if (["password", "passwd", "passcode"].includes(key)) {
    return "password";
  }
  return null;
}

function normalizeName(value: string) {
  return value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

async function visibleCount(locator: Locator) {
  return locator.filter({ visible: true }).count();
}

async function missingControl(
  action: "click" | "fill" | "see" | "remember" | "upload",
  target: string,
  page: Page,
) {
  const url = page.url();
  const title = await page.title().catch(() => "");
  // The browser side only gathers raw candidates per element (no nested
  // helpers, which some bundlers rewrite in ways Playwright cannot serialize);
  // picking and cleaning the name happens here.
  const candidates = await page
    .evaluate((wantFields) => {
      const rows: (string | null)[][] = [];
      if (wantFields) {
        // Name every input the way a script would: label, aria-label,
        // placeholder, Frappe fieldname, then name.
        const nodes = document.querySelectorAll<HTMLElement>(
          "input:not([type='hidden']):not([type='submit']):not([type='button']), textarea, select, [contenteditable='true']",
        );
        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          if (!(rect.width > 0 && rect.height > 0)) continue;
          // Older Frappe puts data-fieldname on the input itself, so the
          // label has to be looked up from the surrounding control.
          const control = el.closest<HTMLElement>(".frappe-control, .form-group");
          const named = el.closest<HTMLElement>("[data-fieldname]");
          const labelled =
            (el.id && document.querySelector<HTMLElement>(`label[for="${el.id}"]`)) ||
            el.closest<HTMLElement>("label") ||
            control?.querySelector<HTMLElement>(".control-label") ||
            null;
          rows.push([
            labelled ? labelled.innerText : null,
            el.getAttribute("aria-label"),
            el.getAttribute("placeholder"),
            named ? named.getAttribute("data-fieldname") : null,
            el.getAttribute("name"),
          ]);
        }
      } else {
        const nodes = document.querySelectorAll<HTMLElement>(
          "a, button, [role='button'], [role='link'], [role='menuitem'], [role='tab'], [data-label], .nav-link, .primary-action, .page-actions button, td, [role='cell'], [role='gridcell'], [role='row'], tr, [role='listitem'], .list-row, .list-item",
        );
        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          if (!(rect.width > 0 && rect.height > 0)) continue;
          const text = (el.innerText || "").replace(/\s+/g, " ").trim();
          rows.push([
            text.length > 80 ? text.slice(0, 80) : text,
            el.getAttribute("aria-label"),
            el.getAttribute("data-label"),
          ]);
        }
      }
      return rows;
    }, action !== "click")
    .catch(() => [] as (string | null)[][]);
  const visible = [
    ...new Set(
      candidates
        .map(
          (row) =>
            row
              .map((value) => (value || "").replace(/\s+/g, " ").trim())
              .find((value) => value && value.length > 0 && value.length < 80) ?? "",
        )
        .filter(Boolean),
    ),
  ].slice(0, 20);
  const noun = action === "click" ? "Controls here" : "Fields here";
  const seen = visible.length
    ? `${noun}: ${visible.join(", ")}`
    : `${noun}: (none with a visible name)`;
  const onLogin = /\/login\b/i.test(url);
  const loginField = /email|password|username|user|id number/i.test(target);
  const hint =
    action === "click"
      ? `No control or list row named “${target}” on this page. Quote the name if it has a comma or period (click "Chevalier School, Inc."), wait for the list to load, or goto its customer URL.`
      : onLogin && !loginField
        ? `Still on the login page. Finish sign-in (add pause if there is OTP), then goto the settings page before ${action} ${target}.`
        : action === "see" && parseOverdueUnderDays(target) !== null
          ? `No overdue count ≤ ${parseOverdueUnderDays(target)} days on this page (looked for patterns like "6d overdue", "Oldest overdue: 6 days"). Use see Oldest overdue is <n> days for an exact stat, or wait longer if the page is still loading.`
          : action === "see"
            ? `No field or visible text matching “${target}”. Quote the sentence if it has spaces (see "1 invoice overdue under 30 days"), or see <label> is <value> for a stat or table cell.`
          : action === "remember"
            ? `No field named “${target}” on this page. Use one of the names above, quoted if it has spaces (remember "Field Name" as name), or remember url / remember title.`
            : action === "upload"
              ? `No file field named “${target}” on this page. Use the field label (upload Attachment C:\\docs\\invoice.pdf). Hidden file inputs are fine; do not click Browse.`
            : `No field named “${target}” on this page. Use one of the names above, quoted if it has spaces (fill "Field Name" value). If the field sits on another form tab, click that tab first.`;
  return [`Could not ${action} “${target}”.`, `On: ${url}`, title ? `Title: ${title}` : "", seen, hint]
    .filter(Boolean)
    .join("\n");
}

function cssEscape(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
