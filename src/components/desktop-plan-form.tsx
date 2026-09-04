"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";

export function DesktopPlanForm() {
  return (
    <Suspense fallback={<Form initialError={undefined} />}>
      <FormWithUrlError />
    </Suspense>
  );
}

function FormWithUrlError() {
  const params = useSearchParams();
  return <Form initialError={params.get("error") ?? undefined} />;
}

function Form({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [appName, setAppName] = useState("");
  const [platform, setPlatform] = useState<DesktopPlatform>("electron");
  const [kind, setKind] = useState<DesktopKind>("productivity");
  const [features, setFeatures] = useState("");
  const [error, setError] = useState<string | undefined>(initialError);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const plan = await backend().createPlan({
        appName,
        platform,
        kind,
        features,
      });
      router.push(`/plans/view?id=${plan.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(false);
    }
  }

  return (
    <form
      action="/api/plans"
      method="post"
      onSubmit={submit}
      className="probe-chrome shrink-0 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="app-name" className="text-[12px] text-muted-foreground">
          Name
        </label>
        <input
          id="app-name"
          name="appName"
          placeholder="Ledger"
          required
          value={appName}
          onChange={(event) => setAppName(event.target.value)}
          className="probe-input w-44"
        />
        <label htmlFor="platform" className="text-[12px] text-muted-foreground">
          Platform
        </label>
        <select
          id="platform"
          name="platform"
          value={platform}
          onChange={(event) => setPlatform(event.target.value as DesktopPlatform)}
          className="probe-input w-32"
        >
          <option value="macos">macOS</option>
          <option value="windows">Windows</option>
          <option value="linux">Linux</option>
          <option value="electron">Electron</option>
          <option value="tauri">Tauri</option>
        </select>
        <label htmlFor="kind" className="text-[12px] text-muted-foreground">
          Kind
        </label>
        <select
          id="kind"
          name="kind"
          value={kind}
          onChange={(event) => setKind(event.target.value as DesktopKind)}
          className="probe-input w-44"
        >
          <option value="productivity">Productivity</option>
          <option value="developer">Developer tool</option>
          <option value="media">Media</option>
          <option value="utility">Utility / tray</option>
          <option value="other">Other</option>
        </select>
        <button type="submit" disabled={busy} className="probe-btn-primary ml-auto">
          {busy ? "Drafting…" : "Draft"}
        </button>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <label htmlFor="features" className="shrink-0 text-[12px] text-muted-foreground">
          Must not break
        </label>
        <input
          id="features"
          name="features"
          placeholder="Offline editing, CSV export, auto-update"
          value={features}
          onChange={(event) => setFeatures(event.target.value)}
          className="probe-input flex-1"
        />
      </div>
      {error ? (
        <p className="mt-1.5 text-[12px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
