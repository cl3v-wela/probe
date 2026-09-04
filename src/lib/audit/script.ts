import type { Locator, Page } from "playwright";
import {
  describeStep,
  expectedFor,
  SECRET_FIELD,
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

export type StepOutcome = {
  step: string;
  expected: string;
  result: "pass" | "fail" | "skipped" | "pending" | "running";
  detail?: string;
  pageUrl?: string;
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
): Promise<StepOutcome[]> {
  const outcomes: StepOutcome[] = steps.map((step) => ({
    step: describeStep(step),
    expected: expectedFor(step),
    result: "pending",
  }));
  let blocked = false;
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
      await runStep(page, step, origin, waitForContinue);
      outcomes[index] = {
        ...outcomes[index],
        result: "pass",
        pageUrl: page.url(),
      };
    } catch (error) {
      blocked = true;
      outcomes[index] = {
        ...outcomes[index],
        result: "fail",
        detail: error instanceof Error ? error.message : String(error),
        pageUrl: page.url(),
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
    if (isSignInTarget(step.target)) {
      await assertLeftLogin(page);
    }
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

function isSignInTarget(target: string) {
  return ["sign in", "signin", "log in", "login", "logon"].includes(
    normalizeName(target),
  );
}

function isLoginUrl(href: string) {
  try {
    const url = new URL(href);
    return /\/login\b/i.test(url.pathname) || /login/i.test(url.hash);
  } catch {
    return /\/login\b/i.test(href);
  }
}

async function assertLeftLogin(page: Page) {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    if (!isLoginUrl(page.url())) return;
    await sleep(200);
  }
  throw new Error(
    "Sign-in did not leave the login page. If there is OTP, add a pause after Login and press Continue. Otherwise check the credentials.",
  );
}

function looksLikeSelector(target: string) {
  return /^[.#\[]/.test(target) || /^(xpath=|text=|internal:)/.test(target);
}

async function clickTarget(page: Page, target: string) {
  if (looksLikeSelector(target)) {
    await page.locator(target).first().click({ timeout: 8000 });
    return;
  }
  const desk = await isDeskPage(page);
  const found = await firstVisible(clickLocators(page, clickNames(target), desk), 8000);
  if (found) {
    await found.click({ timeout: 8000 });
    return;
  }
  throw new Error(await missingControl("click", target, page));
}

function clickLocators(page: Page, names: string[], desk: boolean) {
  const exact = names.flatMap((name) => [
    page.getByRole("button", { name, exact: true }),
    page.getByRole("link", { name, exact: true }),
    page.getByRole("menuitem", { name, exact: true }),
    page.getByLabel(name, { exact: true }),
    page
      .locator("button, a, [role='button']")
      .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(name)}\\s*$`, "i") }),
  ]);
  const deskOnly = desk
    ? [
        ...names.flatMap((name) => [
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
    page.getByRole("link", { name, exact: false }),
    page.getByRole("menuitem", { name, exact: false }),
    page.getByLabel(name, { exact: false }),
  ]);
  return [...exact, ...deskOnly, ...loose];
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
  const desk = await isDeskPage(page);
  const names = fieldNames(target);
  if (desk) await revealDeskTab(page, names);
  const found = await firstVisible(
    fillLocators(page, names, desk, fieldPurpose(target)),
    8000,
  );
  if (found) {
    await setFieldValue(page, found, value, desk);
    return;
  }
  throw new Error(await missingControl("fill", target, page));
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
    ? names.flatMap((name) => {
        const snake = toSnake(name);
        return [
          page.locator(
            `[data-fieldname="${cssEscape(snake)}"] input:not([type="hidden"]), [data-fieldname="${cssEscape(snake)}"] textarea`,
          ),
          page.locator(`[data-fieldname="${cssEscape(snake)}"]`),
          page.locator(`[data-fieldname="${cssEscape(snake)}"] select`),
        ];
      })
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

async function revealDeskTab(page: Page, names: string[]) {
  const words = names
    .flatMap((name) => name.split(/[\s_]+/))
    .filter((word) => word.length > 3);
  for (const word of [...new Set(words)]) {
    const tabs = [
      page.getByRole("tab", { name: new RegExp(word, "i") }),
      page
        .locator(".form-tabs .nav-link, .nav-tabs .nav-link")
        .filter({ hasText: new RegExp(word, "i") }),
    ];
    for (const tab of tabs) {
      if ((await visibleCount(tab)) > 0) {
        await tab.first().click();
        await sleep(400);
        return;
      }
    }
  }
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

async function missingControl(action: "click" | "fill", target: string, page: Page) {
  const url = page.url();
  const title = await page.title().catch(() => "");
  const visible = await page
    .evaluate(() => {
      const labels: string[] = [];
      const nodes = document.querySelectorAll(
        "a, button, [role='button'], [role='link'], [role='menuitem'], input, label, select, textarea, [data-fieldname], [data-label], .control-label, .nav-link, .primary-action, .page-actions button",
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
  const onLogin = /\/login\b/i.test(url);
  const loginField = /email|password|username|user|id number/i.test(target);
  const hint =
    action === "click"
      ? `No control named “${target}” on this page. Use the exact label, or goto /${target.replace(/\s+/g, "-").toLowerCase()}.`
      : onLogin && !loginField
        ? `Still on the login page. Finish sign-in (add pause if there is OTP), then goto the settings page before fill ${target}.`
        : `No field named “${target}” on this page. Use the label, placeholder, or name.`;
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
