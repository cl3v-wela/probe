"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";

const fieldClass =
  "h-10 w-full rounded-lg border border-input bg-white px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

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
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="app-name" className="text-sm font-medium">
          App name
        </label>
        <input
          id="app-name"
          name="appName"
          placeholder="Northwind, Ledger, your installer name"
          required
          value={appName}
          onChange={(event) => setAppName(event.target.value)}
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
            value={platform}
            onChange={(event) =>
              setPlatform(event.target.value as DesktopPlatform)
            }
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
            value={kind}
            onChange={(event) => setKind(event.target.value as DesktopKind)}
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
          value={features}
          onChange={(event) => setFeatures(event.target.value)}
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
        disabled={busy}
        className="inline-flex h-10 w-fit items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/80 disabled:opacity-60"
      >
        {busy ? "Drafting…" : "Draft a desktop QA playbook"}
      </button>
    </form>
  );
}
