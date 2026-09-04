"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";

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
    <div className="probe-chrome shrink-0 border-b border-[var(--rule)] bg-[var(--paper)]">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <form
          action="/api/audits"
          method="post"
          onSubmit={(event) => start("url", event)}
          className="flex min-w-0 flex-1 items-center gap-2"
        >
          <input type="hidden" name="source" value="url" />
          <input type="hidden" name="maxPages" value="4" />
          <input type="hidden" name="interact" value="1" />
          <label htmlFor="target-url" className="shrink-0 text-[12px] text-muted-foreground">
            URL
          </label>
          <input
            id="target-url"
            name="url"
            type="url"
            inputMode="url"
            placeholder="http://localhost:4000"
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="probe-input flex-1"
          />
          <button type="submit" className="probe-btn-primary" disabled={busy !== null}>
            {busy === "url" ? "Starting…" : "Inspect"}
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
          <button type="submit" className="probe-btn" disabled={busy !== null}>
            {busy === "demo" ? "Starting…" : "Demo"}
          </button>
        </form>
      </div>
      {error ? (
        <p className="px-3 pb-1.5 text-[12px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
