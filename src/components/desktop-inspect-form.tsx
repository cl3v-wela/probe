"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { encodeAppTarget } from "@/lib/audit/app-target";
import { IS_TAURI, backend } from "@/lib/backend";
import { AutosizeTextarea } from "./autosize-textarea";
import { StepLegend } from "./step-legend";

const SCRIPT_HINT = `click Sign in
fill Email you@company.com
upload Attachment C:\\docs\\invoice.pdf
see Dashboard
pause`;

export function DesktopInspectForm() {
  const router = useRouter();
  const [path, setPath] = useState("");
  const [args, setArgs] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [script, setScript] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function browse() {
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const picked = await open({
        multiple: false,
        directory: false,
        filters: [
          { name: "Applications", extensions: ["exe", "app"] },
          { name: "All files", extensions: ["*"] },
        ],
      });
      const next = Array.isArray(picked) ? picked[0] : picked;
      if (next) setPath(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function inspect(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const audit = await backend().startAudit({
        source: "app",
        url: encodeAppTarget(path, args),
        label: name.trim() || undefined,
        description: description.trim() || undefined,
        script: script.trim() || undefined,
        maxPages: 4,
        interact: true,
        headed: true,
      });
      window.dispatchEvent(new Event("probe-records"));
      router.push(`/audits?id=${audit.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={inspect}
      className="probe-chrome shrink-0 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="app-path" className="text-[12px] text-muted-foreground">
          App
        </label>
        <input
          id="app-path"
          name="path"
          required
          value={path}
          onChange={(event) => setPath(event.target.value)}
          placeholder={
            IS_TAURI ? "C:\\Program Files\\App\\App.exe" : "Path to the .exe or .app"
          }
          className="probe-input min-w-48 flex-1"
        />
        {IS_TAURI ? (
          <button type="button" className="probe-btn" onClick={() => void browse()}>
            Browse…
          </button>
        ) : null}
        <input
          aria-label="Name"
          placeholder="Name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="probe-input w-36"
        />
        <button type="submit" className="probe-btn-primary" disabled={busy}>
          {busy ? "Starting…" : "Inspect"}
        </button>
      </div>
      <label className="mt-1.5 flex items-center gap-2">
        <span className="shrink-0 text-[12px] text-muted-foreground">Note</span>
        <input
          maxLength={200}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What this test covers — shown in the sidebar"
          className="probe-input flex-1"
        />
      </label>
      <div className="mt-1.5 flex items-center gap-2">
        <label htmlFor="app-args" className="shrink-0 text-[12px] text-muted-foreground">
          Args
        </label>
        <input
          id="app-args"
          value={args}
          onChange={(event) => setArgs(event.target.value)}
          placeholder="optional launch arguments"
          className="probe-input flex-1"
        />
      </div>
      <label className="mt-1.5 block">
        <span className="mb-1 block text-[12px] text-muted-foreground">
          Steps — one per line.
        </span>
        <AutosizeTextarea
          minRows={4}
          value={script}
          onChange={(event) => setScript(event.target.value)}
          placeholder={SCRIPT_HINT}
          className="probe-input h-auto min-h-20 w-full py-1.5 font-mono text-[12px] leading-5"
        />
      </label>
      <p className="mt-1.5 text-[12px] text-muted-foreground">
        Electron apps, and Chromium / WebView2 / Tauri windows. Same steps as a
        web inspection; the app is already open, so start with click / fill /
        see. Native Win32 without a webview is not supported yet.
      </p>
      <StepLegend />
      {error ? (
        <p className="mt-1.5 text-[12px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
