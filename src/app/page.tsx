import { AppHeader } from "@/components/app-header";
import { RecentAudits } from "@/components/recent-audits";
import { WebAuditForm } from "@/components/web-audit-form";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-10 sm:px-6 sm:py-16">
        <section className="max-w-3xl">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
            Inspection bureau
          </p>
          <h1 className="font-heading mt-3 text-4xl leading-[1.15] tracking-tight sm:text-5xl">
            You do not have QA. Probe is the inspector you run before you ship.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-[1.05rem]">
            Yes — a bot can QA your products, with a hard boundary. For web
            apps it drives a real browser, files defects, and writes regression
            tests. For desktop apps it cannot sit inside the native process
            yet, so it drafts a release playbook you can execute in an hour.
            That is enough to stop shipping blind.
          </p>
        </section>

        <section
          id="web"
          className="mt-12 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]"
        >
          <div className="rounded-xl border border-[var(--rule)] bg-card p-5 shadow-sm sm:p-7">
            <h2 className="font-heading text-2xl">Web product</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Paste a URL. Probe crawls a handful of pages, listens for
              crashes, failed requests, accessibility gaps, and forms that
              accept empty input.
            </p>
            <div className="mt-6">
              <WebAuditForm error={error} />
            </div>
          </div>
          <div className="rounded-xl border border-[var(--rule)] bg-[oklch(0.97_0.02_80)] p-5 sm:p-7">
            <h2 className="font-heading text-2xl">Desktop product</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Native, Electron, and Tauri apps need installers, windowing,
              permissions, and crash recovery — none of which a URL crawl can
              see. Probe writes the cases a missing QA hire would have run.
            </p>
            <Link
              href="/plans"
              className="mt-6 inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
            >
              Draft a desktop playbook
            </Link>
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Harbor, the demo web app, is planted with defects so you can
              watch Probe work before you point it at your own build.
            </p>
          </div>
        </section>

        <section className="mt-14 grid gap-10 lg:grid-cols-3">
          <div>
            <h3 className="font-heading text-xl">What it actually does</h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
              <li>Opens Chromium against your URL, including localhost.</li>
              <li>Records console errors, page crashes, and HTTP failures.</li>
              <li>
                Checks names, labels, contrast, hit targets, and heading order.
              </li>
              <li>Submits empty forms and flags success-without-validation.</li>
              <li>Captures desktop and mobile screenshots per page.</li>
              <li>Writes a ship / caution / block call with copy-paste tests.</li>
            </ul>
          </div>
          <div>
            <h3 className="font-heading text-xl">What it will not do</h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
              <li>It is not a taste test. Ugly-but-valid UI can still pass.</li>
              <li>
                It will not log into SSO, 2FA, or paid sandboxes unless the
                page is already authenticated.
              </li>
              <li>
                It cannot drive a signed macOS or Windows binary. Use the
                desktop playbook for that.
              </li>
              <li>
                It is not a replacement for one stubborn human on a release
                candidate — it is the inspector you can afford every commit.
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-heading text-xl">How to use it on your team of one</h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
              <li>Run Probe on every UI pull request, starting with Harbor.</li>
              <li>
                Treat critical and high findings as a merge gate. Medium can
                wait a day, not a quarter.
              </li>
              <li>
                Copy the generated tests into Playwright, XCTest, or a paper
                checklist — then re-run them after you fix the defect.
              </li>
              <li>
                Keep the last passing report. The next one is a diff against
                reality, not a vibe.
              </li>
            </ul>
          </div>
        </section>

        <section className="mt-14 border-t border-[var(--rule)] pt-8">
          <h2 className="font-heading text-2xl">Previous inspections</h2>
          <div className="mt-4">
            <RecentAudits />
          </div>
        </section>
      </main>
    </div>
  );
}
