# Probe

Probe is a QA bot for developers who ship web and desktop products without a QA team.

A bot cannot replace a stubborn human on a release candidate. It can inspect a web UI the way a tired QA hire would on a Friday — open the product, listen for crashes, follow links, submit empty forms, take screenshots — and it can write the desktop playbook you would have asked that hire to run.

## What it does

**Web products.** Paste a URL (localhost is fine). Probe launches Chromium, crawls a few same-origin pages, and reports:

- Uncaught exceptions and console errors
- Failed network requests and 404 routes
- Missing names, labels, alt text, contrast, and hit targets
- Forms that accept empty input and still show success
- Desktop and mobile screenshots
- A ship / caution / block call, plus regression tests you can copy

**Desktop products.** Native, Electron, and Tauri apps cannot be driven from a URL. Probe drafts an install / windowing / keyboard / files / crash-recovery playbook tailored to the platform and the features you name.

**Harbor.** A sample invoicing app ships with planted defects so you can watch Probe work before you point it at your own build.

## Run it

```bash
npm install
npx playwright install chromium
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147).

Inspect Harbor from the home page, or paste any `http`/`https` URL you own. Reports are stored under `.data/` on the machine that runs Probe.

## Use it on a team of one

1. Run Probe against every UI change, starting with Harbor so you know what a failing report looks like.
2. Treat critical and high findings as a merge gate.
3. Copy the generated tests into Playwright, XCTest, or a paper checklist and keep them after you fix the defect.
4. For desktop shipping, run the generated playbook on a machine that is not your dev box.

## Limits

- It is not a taste test. Ugly-but-valid UI can still pass.
- It will not log into SSO, 2FA, or paywalled sandboxes by itself.
- It does not inject into a signed macOS or Windows binary. Use the desktop playbook for that.
- There is no LLM required. The inspector is a browser plus a deterministic analyst, so it runs without API keys.

## Stack

Next.js, Playwright, and shadcn/ui. No database.
