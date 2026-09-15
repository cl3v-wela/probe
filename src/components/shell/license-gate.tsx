"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { KEY_PLACEHOLDER, LICENSE_REQUIRED, maskKey, normalizeKey } from "@/lib/license";
import { useLicense } from "@/lib/license/use-license";
import { APP_NAME } from "@/lib/app";
import { ProbeMark } from "./probe-mark";

/**
 * Keeps the workspace behind a license key on gated builds. Everything below
 * the title bar is replaced until a key is activated, so the window can still
 * be moved and closed. Ungated builds render children straight away.
 */
export function LicenseGate({ children }: { children: ReactNode }) {
  const { status, activate, recheck } = useLicense();

  if (!LICENSE_REQUIRED || status.phase === "off" || status.phase === "active") {
    return <>{children}</>;
  }
  if (status.phase === "loading") {
    return <div className="flex-1" aria-busy="true" />;
  }
  if (status.phase === "locked") {
    return (
      <Panel title="Could not verify license">
        <p className="text-[13px] text-muted-foreground">{status.message}</p>
        <p className="mt-2 font-mono text-[12px] text-muted-foreground">
          {maskKey(status.license.keyHint)} · {status.license.deviceName}
        </p>
        <button
          type="button"
          className="probe-btn-primary mt-4"
          disabled={status.retrying}
          onClick={() => void recheck()}
        >
          {status.retrying ? "Checking…" : "Try again"}
        </button>
      </Panel>
    );
  }
  return <ActivateForm notice={status.message} onActivate={activate} />;
}

function ActivateForm({
  notice,
  onActivate,
}: {
  notice?: string;
  onActivate: (key: string) => Promise<string | null>;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wellFormed = normalizeKey(key) !== null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!wellFormed || busy) return;
    setBusy(true);
    setError(null);
    const failure = await onActivate(key);
    setBusy(false);
    if (failure) setError(failure);
  }

  return (
    <Panel title={`Activate ${APP_NAME}`}>
      <p className="text-[13px] text-muted-foreground">
        Enter the license key you were given. It is checked with the license
        server once, then this device stays activated.
      </p>
      {notice ? (
        <p className="mt-2 border-l-2 border-amber-500 pl-2 text-[12px] text-amber-700">{notice}</p>
      ) : null}
      <form onSubmit={submit} className="mt-4 grid gap-2">
        <label htmlFor="license-key" className="grid gap-1">
          <span className="text-[12px] text-muted-foreground">License key</span>
          <input
            id="license-key"
            className="probe-input font-mono uppercase"
            placeholder={KEY_PLACEHOLDER}
            value={key}
            autoFocus
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
        <div className="flex items-center gap-2">
          <button type="submit" className="probe-btn-primary" disabled={!wellFormed || busy}>
            {busy ? "Activating…" : "Activate"}
          </button>
          {key && !wellFormed ? (
            <span className="text-[12px] text-muted-foreground">
              Keys read {KEY_PLACEHOLDER}.
            </span>
          ) : null}
        </div>
      </form>
    </Panel>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm border border-[var(--rule)] bg-card p-5">
        <div className="flex items-center gap-2">
          <ProbeMark className="size-5" />
          <h1 className="text-[15px] font-semibold">{title}</h1>
        </div>
        <div className="mt-3">{children}</div>
      </div>
    </div>
  );
}
