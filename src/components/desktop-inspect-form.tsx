"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { encodeAppTarget } from "@/lib/audit/app-target";
import { IS_TAURI, backend } from "@/lib/backend";
import { AutosizeTextarea } from "./autosize-textarea";
import {
  ProbeField,
  ProbeFieldGrid,
  ProbeFormPanel,
  ProbeFormSection,
} from "./probe-form";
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
    <ProbeFormPanel
      title="Inspect an app"
      description="Drive Electron apps and Chromium / WebView2 / Tauri windows with the same script language as a web inspection. Native Win32 without a webview is not supported yet."
    >
      <form onSubmit={inspect}>
        <ProbeFormSection
          title="App"
          hint="Probe launches the executable and attaches to its UI."
          actions={
            <button type="submit" className="probe-btn-primary px-4" disabled={busy}>
              {busy ? "Starting…" : "Inspect app"}
            </button>
          }
        >
          <ProbeField label="Executable" htmlFor="app-path">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="app-path"
                name="path"
                required
                value={path}
                onChange={(event) => setPath(event.target.value)}
                placeholder={
                  IS_TAURI ? "C:\\Program Files\\App\\App.exe" : "Path to the .exe or .app"
                }
                className="probe-input probe-input-mono min-w-0 flex-1"
              />
              {IS_TAURI ? (
                <button type="button" className="probe-btn shrink-0" onClick={() => void browse()}>
                  Browse…
                </button>
              ) : null}
            </div>
          </ProbeField>
          <ProbeFieldGrid>
            <ProbeField label="Name" htmlFor="app-name">
              <input
                id="app-name"
                placeholder="Ledger desktop"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="probe-input"
              />
            </ProbeField>
            <ProbeField label="Launch args" htmlFor="app-args" hint="Optional.">
              <input
                id="app-args"
                value={args}
                onChange={(event) => setArgs(event.target.value)}
                placeholder="--profile staging"
                className="probe-input probe-input-mono"
              />
            </ProbeField>
          </ProbeFieldGrid>
          <ProbeField label="Note" htmlFor="app-description" hint="Shown in the sidebar.">
            <input
              id="app-description"
              maxLength={200}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Smoke test after the 2.4 build"
              className="probe-input"
            />
          </ProbeField>
        </ProbeFormSection>

        <ProbeFormSection
          title="Script"
          hint="Optional. The app is already open — start with click, fill, or see instead of goto."
        >
          <AutosizeTextarea
            minRows={6}
            value={script}
            onChange={(event) => setScript(event.target.value)}
            placeholder={SCRIPT_HINT}
            className="probe-script-input w-full"
          />
          <StepLegend />
        </ProbeFormSection>

        {error ? (
          <p className="text-[13px] text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </ProbeFormPanel>
  );
}
