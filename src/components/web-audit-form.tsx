export function WebAuditForm({ error }: { error?: string }) {
  const fieldClass =
    "h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
  const primaryBtn =
    "inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80";
  const outlineBtn =
    "inline-flex h-10 w-full items-center justify-center rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-muted sm:w-auto";

  return (
    <div className="flex flex-col gap-4">
      <form action="/api/audits" method="post" className="flex flex-col gap-4">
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
        <button type="submit" className={primaryBtn}>
          Inspect this URL
        </button>
      </form>
      <form action="/api/audits" method="post">
        <input type="hidden" name="source" value="demo" />
        <input type="hidden" name="maxPages" value="4" />
        <input type="hidden" name="interact" value="1" />
        <button type="submit" className={outlineBtn}>
          Inspect the demo product
        </button>
      </form>
    </div>
  );
}
