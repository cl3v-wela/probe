"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { backend } from "@/lib/backend";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";
import {
  ProbeField,
  ProbeFieldGrid,
  ProbeFormPanel,
  ProbeFormSection,
} from "./probe-form";
import { Skeleton } from "./ui/skeleton";

export function DesktopPlanForm() {
  return (
    <Suspense fallback={<PlanFormSkeleton />}>
      <FormWithUrlError />
    </Suspense>
  );
}

function PlanFormSkeleton() {
  return (
    <div className="probe-form-panel flex flex-col gap-3">
      <Skeleton className="h-10 w-48" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-[4.5rem] w-full" />
        <Skeleton className="h-[4.5rem] w-full" />
      </div>
      <Skeleton className="h-[4.5rem] w-full" />
    </div>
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
    <ProbeFormPanel
      title="Draft a playbook"
      description="For native apps Probe cannot drive — install, windowing, keyboard shortcuts, files, and crash recovery as a manual QA checklist."
    >
      <form action="/api/plans" method="post" onSubmit={submit}>
        <ProbeFormSection
          title="Product"
          hint="Probe tailors the playbook to the platform and app type."
          actions={
            <button type="submit" disabled={busy} className="probe-btn-primary px-4">
              {busy ? "Drafting…" : "Draft playbook"}
            </button>
          }
        >
          <ProbeFieldGrid>
            <ProbeField label="App name" htmlFor="app-name">
              <input
                id="app-name"
                name="appName"
                placeholder="Ledger"
                required
                value={appName}
                onChange={(event) => setAppName(event.target.value)}
                className="probe-input"
              />
            </ProbeField>
            <ProbeField label="Platform" htmlFor="platform">
              <select
                id="platform"
                name="platform"
                value={platform}
                onChange={(event) => setPlatform(event.target.value as DesktopPlatform)}
                className="probe-input"
              >
                <option value="macos">macOS</option>
                <option value="windows">Windows</option>
                <option value="linux">Linux</option>
                <option value="electron">Electron</option>
                <option value="tauri">Tauri</option>
              </select>
            </ProbeField>
          </ProbeFieldGrid>
          <ProbeFieldGrid cols={1}>
            <ProbeField label="Kind" htmlFor="kind">
              <select
                id="kind"
                name="kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as DesktopKind)}
                className="probe-input sm:max-w-xs"
              >
                <option value="productivity">Productivity</option>
                <option value="developer">Developer tool</option>
                <option value="media">Media</option>
                <option value="utility">Utility / tray</option>
                <option value="other">Other</option>
              </select>
            </ProbeField>
          </ProbeFieldGrid>
          <ProbeField
            label="Must not break"
            htmlFor="features"
            hint="Comma-separated features the playbook should cover."
          >
            <input
              id="features"
              name="features"
              placeholder="Offline editing, CSV export, auto-update"
              value={features}
              onChange={(event) => setFeatures(event.target.value)}
              className="probe-input"
            />
          </ProbeField>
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
