import type { Page } from "playwright";
import type { Audit } from "./types";

const PAGE_TIMEOUT_MS = 20_000;

export async function probeForms(page: Page, audit: Audit, href: string) {
  const submit = page
    .locator("form button[type=submit], form input[type=submit]")
    .filter({ hasNotText: /save/i })
    .first();
  if ((await submit.count()) === 0) return;

  const beforeUrl = page.url();
  try {
    await submit.click({ timeout: 3000 });
    await delay(700);
    const afterUrl = page.url();
    const bodyText = (await page.locator("body").innerText()).slice(0, 2000);
    const succeeded =
      /invoice sent|successfully sent|thank you/i.test(bodyText) ||
      /\/(sent|success|thanks|complete)\b/i.test(afterUrl);

    if (succeeded) {
      audit.findings.push({
        id: crypto.randomUUID(),
        severity: "critical",
        category: "functional",
        title: "Empty form submit is accepted",
        description:
          "Probe submitted the form with every field empty and the product treated it as a completed action. Invalid data must not produce a success state.",
        pageUrl: href,
        evidence: (succeeded ? `${afterUrl} ${bodyText}` : afterUrl).slice(0, 240),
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
    // Interaction failed silently; skip.
  }
}

export async function probeSave(page: Page, audit: Audit, href: string) {
  const save = page.locator("button", { hasText: "Save changes" }).first();
  if ((await save.count()) === 0) return;
  const beforeUrl = page.url();
  try {
    await save.click({ timeout: 3000 });
    await delay(800);
  } catch {
    // Click itself can fail if the page crashed — that is the finding.
  }
  const afterUrl = page.url();
  const body = await page.locator("body").innerText().catch(() => "");
  if (
    /cannot read properties of undefined|typeerror|application error/i.test(body) ||
    /\/crash\b/i.test(afterUrl)
  ) {
    audit.findings.push({
      id: crypto.randomUUID(),
      severity: "critical",
      category: "crash",
      title: "Save action crashes the page",
      description:
        "Activating Save took the product to an error state. Users cannot persist settings.",
      pageUrl: href,
      evidence: `${afterUrl} ${body}`.slice(0, 240),
      reproduction: [`Open ${href}`, "Activate Save changes"],
      suggestedFix:
        "Null-check the preferences object and show a recoverable error instead of throwing.",
      testCase: "Save does not throw and either persists or explains the failure.",
    });
  }
  if (page.url() !== beforeUrl) {
    await page.goto(beforeUrl, {
      waitUntil: "domcontentloaded",
      timeout: PAGE_TIMEOUT_MS,
    }).catch(() => undefined);
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
