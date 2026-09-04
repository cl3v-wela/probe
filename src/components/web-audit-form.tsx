"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";

const fieldClass =
  "h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const primaryBtn =
  "inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80 disabled:opacity-60";
const outlineBtn =
  "inline-flex h-10 w-full items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-muted disabled:opacity-60 sm:w-auto";

export function WebAuditForm() {
  return (
    <Suspense fallback={<Form initialError={undefined} />}>
      <FormWithUrlError />
    </Suspense>
  );
}

function FormWithUrlError() {
  // The web API still answers plain form posts with a redirect carrying
  // `?error=`, so the page works without client JS.
  const params = useSearchParams();
  return <Form initialError={params.get("error") ?? undefined} />;
}

function Form({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | undefined>(initialError);
  const [busy, setBusy] = useState<"url" | "demo" | null>(null);

  async function start(source: "url" | "demo", event: FormEvent) {
    event.preventDefault();
    setBusy(source);
    setError(undefined);
    try {
      const audit = await backend().startAudit({
        source,
        url: source === "url" ? url : undefined,
        maxPages: 4,
        interact: true,
      });
      router.push(`/audits?id=${audit.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form
        action="/api/audits"
        method="post"
        onSubmit={(event) => start("url", event)}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="source" value="url" />
        <input type="hidden" name="maxPages" value="4" />
        <input type="hidden" name="interact" value="1" />
        <div className="flex flex-col gap-2">
          <label htmlFor="target-url" className="text-sm font-medium">
            Product URL
          </label>
          <input
            id="target-url"
            name="url"
            type="url"
            inputMode="url"
            placeholder="http://localhost:4000 or https://your-app.com"
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className={fieldClass}
          />
          <p className="text-xs leading-5 text-muted-foreground">
            Probe opens a real Chromium, crawls a few same-origin pages, and
            writes a release report. It works on localhost.
          </p>
        </div>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        <button type="submit" className={primaryBtn} disabled={busy !== null}>
          {busy === "url" ? "Starting…" : "Inspect this URL"}
        </button>
      </form>
      <form
        action="/api/audits"
        method="post"
        onSubmit={(event) => start("demo", event)}
      >
        <input type="hidden" name="source" value="demo" />
        <input type="hidden" name="maxPages" value="4" />
        <input type="hidden" name="interact" value="1" />
        <button type="submit" className={outlineBtn} disabled={busy !== null}>
          {busy === "demo" ? "Starting…" : "Inspect the demo product"}
        </button>
      </form>
    </div>
  );
}
