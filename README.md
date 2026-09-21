<p align="center">
  <img src="src-tauri/icons/icon.svg" width="88" alt="Probe" />
</p>

<h1 align="center">Probe</h1>

Probe is a QA bot for developers who ship web and desktop products without a QA team.

A bot cannot replace a stubborn human on a release candidate. It can inspect a web UI the way a tired QA hire would on a Friday — open the product, listen for crashes, follow links, submit empty forms, take screenshots — and it can drive Electron or webview apps the same way, or write the playbook you would have asked that hire to run on a native binary.

## What it does

**Web products.** Paste a URL (localhost is fine). Probe launches Chromium, crawls a few same-origin pages, and reports:

- Uncaught exceptions and console errors
- Failed network requests and 404 routes
- Missing names, labels, alt text, contrast, and hit targets
- Forms that accept empty input and still show success
- Desktop and mobile screenshots
- A ship / caution / block call, plus regression tests you can copy

Add a script when you need a specific path (sign-in, a table row, an upload). While the run is live, the inspection streams into the report so you can click, type, and attach files from Probe — Chromium’s own file dialog cannot appear in that preview, so Probe opens its picker and hands the file to the page.

**Desktop products.** On the desktop app, pick an `.exe` / `.app`. Probe closes a running copy so it can attach, then launches Electron apps through Playwright, and Chromium / Edge WebView2 / Tauri windows over a debug port. The app is already open — start the script with `click`, `fill`, or `see`, not `goto`. Native Win32, WPF, WinUI, or Qt without a webview cannot be driven; for those, Probe still drafts an install / windowing / keyboard / files / crash-recovery playbook from the platform and features you name.

**Organize.** Name each inspection, add a short note, favorite important runs, and drop inspections and playbooks into folders. The sidebar loads lists in pages as you scroll — you are not pulling every record at once.

**Compare.** When a run finishes, open **Compare** to see what changed vs a baseline or the run you **Run again** from: fixed, new, and unchanged findings, plus score and ship / caution / block deltas. On a good run, use **Set as baseline** (action menu) to pin it as the reference for that URL and script; the next rerun diffs against that instead of guessing from memory.

**Reports.** Export Markdown, HTML, or PDF. The full report is the ship document (control, summary, environment, steps, defects, coverage, tests to keep, sign-off). **Acceptance** is the same document without Defects and Tests to retain.

**Step library.** After a scripted run, **Save steps to library** publishes a redacted copy (passwords and file paths stripped) so other licensed Probe users can reuse it. On Web audit, **Browse library** inserts those steps into the script box — it does not start a run. Your name in Settings is the author. The library lives in your Supabase project (see below) and stays hidden until the app is activated.

## Scripts

One command per line. Quote names with spaces. Lines starting with `#` are ignored.

```
goto https://app.example.com/login
fill Email you@company.com
fill Password hunter2
click Sign in
pause
upload Attachment C:\docs\invoice.pdf
see Dashboard
remember title as page
click "Overdue 0–29"
```

| Command | Meaning |
| --- | --- |
| `goto <url>` | Open a page. `go to <name>` clicks a link or menu item instead. |
| `click <label>` | Press a button, link, tab, or row action by its visible name. |
| `fill <field> <value>` | Type into a field, or pick that option from a dropdown. |
| `upload <field> <path>` | Attach a local file. Do not click Browse — that opens a dialog the script cannot use. |
| `see <field> [is <value>]` | Check the field exists, or that its value contains the text. Use `equals` for a whole-value match. |
| `remember <field> as <name>` | Keep the field’s value; reuse it later as `{name}`. Also `url` / `title`. |
| `press <key>` | Send one key: Escape, Enter, Tab, Control+S. |
| `wait <ms \| text>` | Pause for milliseconds, or until the text is on screen. |
| `pause` | Hand over for sign-in / OTP; press Continue when done. |

An optional **Goal** can draft those steps with an API key from **Settings → AI drafting**. The inspector itself does not need a model.

## Settings

**General** — theme and the name printed on exported reports.

**AI drafting** — API key, base URL, and model for **Draft steps** on the web audit form only.

**Desktop** — license (release builds) and **Backup & restore** (zip of inspections, screenshots, favorites, playbooks, folders, and baselines). Restore replaces local data; license and in-app preferences stay out of the zip.

**About** — app version.

## Run it

Probe ships two ways from one codebase: as a local web app, and as a Tauri desktop app.

### Web

```bash
npm install
npx playwright install chromium
npm run dev
```

Open [http://127.0.0.1:43147](http://127.0.0.1:43147).

Paste any `http`/`https` URL you own. Reports are stored under `.data/` on the machine that runs Probe (override with `PROBE_DATA_DIR`). Backup and restore are desktop-only; the web build keeps its data on that server.

### Desktop (Tauri)

Prerequisites: the [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/) for your OS (Rust toolchain plus, on Linux, `pkg-config libdbus-1-dev libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev`), and Node.js 18+ on the machine that runs the app. The desktop build does not embed Node: the inspector is a small Node sidecar that reuses the exact same crawler code as the web version.

```bash
npm install
npm run tauri:dev     # dev window, hot reload from next dev on port 43148
npm run tauri:build   # installers under src-tauri/target/release/bundle/
```

Close any previous Probe window before `tauri:dev`. A leftover sidecar can lock `src-tauri/crawler/` on Windows.

Installers are also built on GitHub by `.github/workflows/build-installers.yml`: push a tag like `v0.1.0` for a draft release with Windows, macOS, and Linux installers, or run it by hand from the Actions tab (Windows by default) to get them as workflow artifacts. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as repository secrets so the built app has its license screen; the workflow refuses to build without them unless you tick *allow_ungated*.

The desktop app drives an installed Google Chrome or Microsoft Edge if it finds one, and falls back to Playwright's Chromium (`npx playwright install chromium`). Set `PROBE_BROWSER_PATH` to force a specific browser, or `PROBE_NODE` if `node` is not on the app's `PATH`. Reports live in the per-user app data directory (for example `~/.local/share/dev.probe.desktop/` on Linux).

Release builds ask for a license key on first launch. That gate, and the shared step library, run on a Supabase project you own — see [Supabase](#supabase).

How the two targets differ under the hood:

| | Web (`next dev` / `next start`) | Desktop (Tauri) |
| --- | --- | --- |
| UI | Next.js pages, client-rendered | Same pages, static export in a webview |
| API | `src/app/api/**/route.web.ts` | Tauri commands in `src-tauri/src/lib.rs` |
| Crawl | Playwright inside the Next server | Node sidecar (`src-tauri/crawler/`, built by `npm run crawler:build`) |
| App inspect | Not available | Electron, or Chromium / WebView2 / Tauri over CDP |
| Storage | `.data/` | App data dir |
| Backup / restore | Server disk only | Zip from **Settings → Desktop → Backup & restore** |
| Baselines | Same as inspections | **Set as baseline** per URL + script; stored in `meta/baselines.json` |

Pages talk to a single `ProbeBackend` interface (`src/lib/backend/`); the build target picks the implementation.

## Supabase

Inspections, screenshots, playbooks, and baselines stay on disk. Supabase is only the license server and the shared step library — a project you own, not a Probe-hosted cloud.

The app never reads the tables. It holds the public anon key and calls SQL functions over PostgREST (`license_activate`, `license_check`, `license_deactivate`, `recipe_browse`, `recipe_publish`, `recipe_unpublish`). RLS is on and there are no policies; `anon` can execute those RPCs and nothing else. The raw key is hashed in the function; the clear key stays in `licenses.key` so you can copy it from the dashboard.

Set it up once:

1. Create a Supabase project. **Connect** (top bar) shows the project URL and publishable key; every key is under **Project Settings → API Keys**.
2. SQL Editor: run `supabase/licenses.sql`, then `supabase/recipes.sql`. Both are safe to run again. `recipes.sql` ends with `NOTIFY pgrst, 'reload schema'` so PostgREST picks up the new RPCs; if Browse library 404s, run that notify yourself or wait about a minute.
3. Copy `.env.example` to `.env.local`. The two `NEXT_PUBLIC_*` values are baked into the desktop build. `SUPABASE_SERVICE_ROLE_KEY` is for `scripts/issue-license.mjs` only — never ship or commit it.
4. `npm run tauri:build`. Missing public keys means no license gate, which is what you want for `tauri:dev`. Installer CI needs the same two as repository secrets unless you tick *allow_ungated*.

One key activates one device by default. The activation is cached and re-checked once a day, and keeps working offline for up to 7 days. The web build is not gated.

```bash
node scripts/issue-license.mjs --note "Juan dela Cruz"                  # one key, one device, never expires
node scripts/issue-license.mjs --note "QA team" --devices 3 --expires 2027-01-31
node scripts/issue-license.mjs --list                                    # who has what, last seen
```

**Table Editor → `license_overview`** lists every key as `available`, `in use`, `expired`, or `revoked`. Issue a batch with `--count 10` and copy keys from there. To revoke, set `status = 'revoked'` on the `licenses` row; the app locks at its next check. A user frees their seat from **Settings → License → Deactivate this device**; to free it for them, delete their row in `activations`.

Recipes are scoped to a valid license. Browse is shared across licensed users; only the authoring license can unpublish its own row. Passwords and file paths are stripped before publish.

## CI / headless inspect

Probe can gate a deploy or pull request from the same crawler the desktop app uses:

```bash
npm run crawler:build   # once, or inspect runs this for you
npx playwright install chromium

npm run inspect -- \
  --url https://staging.example.com \
  --script @scripts/smoke.txt \
  --fail-on caution \
  --output probe-report.json \
  --format json
```

| Flag | Meaning |
| --- | --- |
| `--url` / `--app` | Target to inspect |
| `--script` | Inline steps, or `@path/to/script.txt` |
| `--fail-on ship\|caution\|block` | Exit **2** when the release call is at or above this level |
| `--output` | Write JSON, HTML, or Markdown report |
| `--format json\|html\|markdown` | Output format (default `json`) |
| `--timeout-ms` | Stop after N ms (exit **3**) |
| `--ci` | Headless CI mode (on by default when gating or `--output` is set) |

Exit codes: **0** pass · **1** run error · **2** gate failed · **3** timed out.

Data lands in `PROBE_DATA_DIR` (default `.data/` under the repo). Scripts with `pause` cannot finish in CI — sign in before the run or drop the pause step.

Copy `.github/workflows/probe-inspect.example.yml` for a GitHub Actions template.

## Use it on a team of one

1. Run Probe against every UI change, starting with a URL you own so you know what a failing report looks like.
2. When a staging run is good enough to ship, **Set as baseline** so the next run shows a clear diff.
3. Treat critical and high findings as a merge gate (`npm run inspect -- --fail-on caution` on CI, or the same judgment by hand in the app).
4. Copy the generated tests into Playwright, XCTest, or a paper checklist and keep them after you fix the defect.
5. For native desktop shipping, run the generated playbook on a machine that is not your dev box.
6. After a scripted run, keep the live preview open for OTP or file attach, then **Continue**.

## Limits

- It is not a taste test. Ugly-but-valid UI can still pass.
- It will not log into SSO, 2FA, or paywalled sandboxes by itself. Use `pause`, then Continue.
- It does not inject into a signed native macOS or Windows binary (no webview). Use the desktop playbook for that. Electron and webview apps can be inspected.
- There is no LLM required. The inspector is a browser plus a deterministic analyst, so it runs without API keys.

## Stack

Next.js, Playwright, shadcn/ui, and Tauri 2 for the desktop shell. Inspections and playbooks are files; sidebar lists read lightweight indexes under `meta/` (`audits-index.json`, `plans-index.json`, plus `folders.json` and `baselines.json`); a desktop backup is a zip. Licenses and the step library are a Supabase project you own, reached only through RPCs. Headless CI uses the same crawler bundle as the desktop sidecar (`npm run inspect`, built by `npm run crawler:build`).
