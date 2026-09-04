import type { Locator, Page } from "playwright";
import {
  SECRET_FIELD,
  type ScriptStep,
} from "./script-lang";

export type { ScriptStep } from "./script-lang";
export {
  parseScript,
  redactScript,
  scriptNeedsPause,
} from "./script-lang";

export async function runScript(
  page: Page,
  steps: ScriptStep[],
  origin: URL,
  onStep: (label: string) => Promise<void>,
  waitForContinue: () => Promise<void>,
) {
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    const label = `${index + 1}/${steps.length} ${describeStep(step)}`;
    await onStep(label);
    await runStep(page, step, origin, waitForContinue);
    await sleep(250);
  }
}

function describeStep(step: ScriptStep) {
  if (step.kind === "pause") return "pause — finish sign-in / OTP";
  if (step.kind === "goto") return `goto ${step.target}`;
  if (step.kind === "click") return `click ${step.target}`;
  if (step.kind === "fill") {
    return SECRET_FIELD.test(step.target)
      ? `fill ${step.target} [redacted]`
      : `fill ${step.target}`;
  }
  if (step.ms !== undefined) return `wait ${step.ms}ms`;
  return `wait “${step.text}”`;
}

async function runStep(
  page: Page,
  step: ScriptStep,
  origin: URL,
  waitForContinue: () => Promise<void>,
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
    return;
  }
  await fillTarget(page, step.target, step.value);
}

function resolveTarget(target: string, origin: URL) {
  try {
    return new URL(target, origin);
  } catch {
    throw new Error(`Invalid address: ${target}`);
  }
}

function looksLikeSelector(target: string) {
  return /^[.#\[]/.test(target) || /^(xpath=|text=|internal:)/.test(target);
}

async function clickTarget(page: Page, target: string) {
  if (looksLikeSelector(target)) {
    await page.locator(target).first().click({ timeout: 8000 });
    return;
  }
  for (const name of synonyms(target, "click")) {
    const candidates = [
      page.getByRole("button", { name, exact: false }),
      page.getByRole("link", { name, exact: false }),
      page.getByLabel(name, { exact: false }),
      page.getByText(name, { exact: true }),
    ];
    for (const locator of candidates) {
      if ((await visibleCount(locator)) > 0) {
        await locator.first().click({ timeout: 8000 });
        return;
      }
    }
  }
  throw new Error(await missingControl("click", target, page));
}

async function fillTarget(page: Page, target: string, value: string) {
  if (looksLikeSelector(target)) {
    await page.locator(target).first().fill(value, { timeout: 8000 });
    return;
  }
  for (const name of synonyms(target, "fill")) {
    const candidates = [
      page.getByLabel(name, { exact: false }),
      page.getByPlaceholder(name, { exact: false }),
      page.getByRole("textbox", { name, exact: false }),
      page.locator(`input[name="${cssEscape(name)}" i]`),
      page.locator(`input[id="${cssEscape(name)}" i]`),
    ];
    for (const locator of candidates) {
      if ((await visibleCount(locator)) > 0) {
        await locator.first().fill(value, { timeout: 8000 });
        return;
      }
    }
  }
  const purpose = fieldPurpose(target);
  const fallbacks =
    purpose === "user"
      ? [
          page.locator('input[autocomplete="username"]'),
          page.locator('form.form-login input[type="text"], form.form-signin input[type="text"]'),
        ]
      : purpose === "password"
        ? [
            page.locator('input[autocomplete="current-password"]'),
            page.locator('input[type="password"]'),
          ]
        : [];
  for (const locator of fallbacks) {
    if ((await visibleCount(locator)) > 0) {
      await locator.first().fill(value, { timeout: 8000 });
      return;
    }
  }
  throw new Error(await missingControl("fill", target, page));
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
  const group = groups.find((names) => names.includes(key));
  const extras = (group ?? []).filter((name) => name !== key);
  return [target, ...extras];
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

async function missingControl(action: "click" | "fill", target: string, page: Page) {
  const url = page.url();
  const title = await page.title().catch(() => "");
  const visible = await page
    .evaluate(() => {
      const labels: string[] = [];
      const nodes = document.querySelectorAll(
        "a, button, [role='button'], [role='link'], input, label, select, textarea",
      );
      for (const node of nodes) {
        const el = node as HTMLElement;
        const text = (
          el.innerText ||
          el.getAttribute("aria-label") ||
          el.getAttribute("placeholder") ||
          el.getAttribute("name") ||
          (el as HTMLInputElement).value ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim();
        if (text && text.length < 48) labels.push(text);
      }
      return [...new Set(labels)].slice(0, 16);
    })
    .catch(() => [] as string[]);
  const seen = visible.length ? `Visible: ${visible.join(", ")}` : "Visible: (nothing labeled)";
  const hint =
    action === "click"
      ? `No control named “${target}” on this page. Use the exact label, or goto /${target.replace(/\s+/g, "-").toLowerCase()}.`
      : `No field named “${target}” on this page. Use the label, placeholder, or name.`;
  return [`Could not ${action} “${target}”.`, `On: ${url}`, title ? `Title: ${title}` : "", seen, hint]
    .filter(Boolean)
    .join("\n");
}

function cssEscape(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
