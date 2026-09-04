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

Probe ships two ways from one codebase: as a local web app, and as a Tauri desktop app.

### Web

```bash
npm install
npx playwright install chromium
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147).

Inspect Harbor from the home page, or paste any `http`/`https` URL you own. Reports are stored under `.data/` on the machine that runs Probe (override with `PROBE_DATA_DIR`).

### Desktop (Tauri)

Prerequisites: the [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/) for your OS (Rust toolchain plus, on Linux, `pkg-config libdbus-1-dev libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev`), and Node.js 18+ on the machine that runs the app. The desktop build does not embed Node: the inspector is a small Node sidecar that reuses the exact same crawler code as the web version.

```bash
npm install
npm run tauri:dev     # dev window, hot reload from next dev on port 43148
npm run tauri:build   # installers under src-tauri/target/release/bundle/
```

The desktop app drives an installed Google Chrome or Microsoft Edge if it finds one, and falls back to Playwright's Chromium (`npx playwright install chromium`). Set `PROBE_BROWSER_PATH` to force a specific browser, or `PROBE_NODE` if `node` is not on the app's `PATH`. Reports live in the per-user app data directory (for example `~/.local/share/dev.probe.desktop/` on Linux).

How the two targets differ under the hood:

| | Web (`next dev` / `next start`) | Desktop (Tauri) |
| --- | --- | --- |
| UI | Next.js pages, client-rendered | Same pages, static export in a webview |
| API | `src/app/api/**/route.web.ts` | Tauri commands in `src-tauri/src/lib.rs` |
| Crawl | Playwright inside the Next server | Node sidecar (`src-tauri/crawler/`, built by `npm run crawler:build`) |
| Harbor demo | Served by Next | Embedded static export served on a loopback port by Rust |
| Storage | `.data/` | App data dir |

Pages talk to a single `ProbeBackend` interface (`src/lib/backend/`); the build target picks the implementation.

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

Next.js, Playwright, shadcn/ui, and Tauri 2 for the desktop shell. No database.
