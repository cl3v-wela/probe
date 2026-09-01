export function DesktopPlanForm({ error }: { error?: string }) {
  const fieldClass =
    "h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

  return (
    <form action="/api/plans" method="post" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="app-name" className="text-sm font-medium">
          App name
        </label>
        <input
          id="app-name"
          name="appName"
          placeholder="Northwind, Ledger, your installer name"
          required
          className={fieldClass}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label htmlFor="platform" className="text-sm font-medium">
            Platform
          </label>
          <select
            id="platform"
            name="platform"
            defaultValue="electron"
            className={fieldClass}
          >
            <option value="macos">macOS</option>
            <option value="windows">Windows</option>
            <option value="linux">Linux</option>
            <option value="electron">Electron</option>
            <option value="tauri">Tauri</option>
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="kind" className="text-sm font-medium">
            What it is
          </label>
          <select
            id="kind"
            name="kind"
            defaultValue="productivity"
            className={fieldClass}
          >
            <option value="productivity">Productivity / documents</option>
            <option value="developer">Developer tool</option>
            <option value="media">Media</option>
            <option value="utility">Utility / tray app</option>
            <option value="other">Other</option>
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="features" className="text-sm font-medium">
          Features that must not break
        </label>
        <textarea
          id="features"
          name="features"
          placeholder="Offline editing, CSV export, global shortcut, auto-update, tray quit"
          rows={4}
          className="min-h-24 w-full rounded-lg border border-input bg-white px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        className="inline-flex h-10 w-fit items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80"
      >
        Draft a desktop QA playbook
      </button>
    </form>
  );
}
